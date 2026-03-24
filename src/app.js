import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';

const validSources = ['google-news-rss', 'duckduckgo-search', 'twitterapi.io', 'official-ai-news', 'brave-search', 'hackernews', 'reddit', 'bilibili', 'baidu', 'bing', 'weixin', 'sogou', 'eastmoney', '36kr', 'github-trending', 'v2ex', 'wallstreetcn', 'juejin', 'gitee', 'oschina', 'producthunt'];

// Sources that perform actual query-based search (exclude official-ai-news which scrapes
// fixed AI company pages, and twitterapi.io which injects vendor-specific terms)
const searchSources = ['google-news-rss', 'duckduckgo-search', 'brave-search', 'hackernews', 'reddit', 'bilibili', 'baidu', 'bing', 'weixin', 'sogou', 'eastmoney', '36kr', 'github-trending', 'v2ex', 'wallstreetcn', 'juejin', 'gitee', 'oschina', 'producthunt'];

const searchSchema = z.object({
  query: z.string().min(1).max(200),
  sources: z.array(z.enum(validSources)).min(1).optional(),
  sort: z.enum(['relevance', 'newest', 'hot', 'importance', 'discovered']).optional(),
  filterSource: z.string().optional(),
  filterImportance: z.enum(['urgent', 'high', 'medium', 'low']).optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});

const taskSchema = z.object({
  name: z.string().min(2).max(80),
  type: z.enum(['keyword', 'discovery']),
  query: z.string().min(2).max(200),
  description: z.string().max(400).optional().default(''),
  intervalMinutes: z.number().int().min(5).max(1440),
  webhookUrl: z.union([z.string().url(), z.literal('')]).optional().default(''),
  enabled: z.boolean().optional().default(true),
  sources: z.array(z.enum(validSources)).min(2),
});

export function createApp({ store, monitorService, sseHub, collectors, aiService, queryExpansionService }) {
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(process.cwd(), 'public')));

  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/dashboard', async (_request, response, next) => {
    try {
      const dashboard = await store.getDashboardData();
      const eventCounts = await store.getEventCounts();
      response.json({
        ...dashboard,
        stats: {
          activeTasks: dashboard.tasks.filter((task) => task.enabled).length,
          totalTasks: dashboard.tasks.length,
          totalEvents: eventCounts.total,
          urgentEvents: eventCounts.urgent,
          deliveredNotifications: dashboard.notifications.filter((item) => item.status === 'delivered').length,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/tasks', async (_request, response, next) => {
    try {
      response.json(await store.listTasks());
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/tasks', async (request, response, next) => {
    try {
      const payload = taskSchema.parse({
        ...request.body,
        intervalMinutes: Number(request.body.intervalMinutes),
      });
      const task = await store.createTask(payload);
      response.status(201).json(task);
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/tasks/:taskId', async (request, response, next) => {
    try {
      const currentTask = await store.getTask(request.params.taskId);

      if (!currentTask) {
        response.status(404).json({ error: 'Task not found.' });
        return;
      }

      const merged = taskSchema.partial().parse({
        ...request.body,
        intervalMinutes:
          request.body.intervalMinutes === undefined
            ? undefined
            : Number(request.body.intervalMinutes),
      });
      const task = await store.updateTask(request.params.taskId, merged);
      response.json(task);
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/tasks/:taskId', async (request, response, next) => {
    try {
      const deletedTask = await store.deleteTask(request.params.taskId);

      if (!deletedTask) {
        response.status(404).json({ error: 'Task not found.' });
        return;
      }

      response.json({ ok: true, deletedTask });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/tasks/:taskId/run', async (request, response, next) => {
    try {
      const task = await store.getTask(request.params.taskId);
      if (!task) {
        response.status(404).json({ error: 'Task not found.' });
        return;
      }
      // Fire-and-forget: execute in background, results arrive via SSE
      monitorService.runTask(request.params.taskId, { manual: true }).catch((err) => {
        console.error(`[app] Background task run failed for ${task.id}: ${err.message}`);
      });
      response.status(202).json({ accepted: true, taskId: task.id, taskName: task.name });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/search', async (request, response, next) => {
    try {
      const payload = searchSchema.parse(request.body);
      const searchId = crypto.randomUUID();
      response.status(202).json({ searchId, status: 'started' });

      // Fire-and-forget async search with SSE progress
      (async () => {
        // Expand query for better search coverage
        let expandedQuery = payload.query;
        let expandedVariants = [];
        if (queryExpansionService) {
          expandedVariants = await queryExpansionService.expand(payload.query);
          expandedQuery = queryExpansionService.buildSearchQuery(expandedVariants);
        }

        const pseudoTask = {
          query: payload.query,
          expandedQuery,
          expandedVariants,
          type: 'search',
          description: '',
          sources: payload.sources || searchSources,
        };
        const candidates = collectors ? await collectors.collect(pseudoTask) : [];
        const candidateCount = candidates.length;
        let evaluatedCount = 0;
        let hotspotCount = 0;

        if (aiService && candidates.length) {
          const AI_CONCURRENCY = 5;
          const queue = candidates.slice();

          await Promise.all(
            Array.from({ length: Math.min(AI_CONCURRENCY, queue.length) }, async () => {
              while (queue.length > 0) {
                const candidate = queue.shift();
                try {
                  candidate.evaluation = await aiService.evaluateCandidate(pseudoTask, candidate);
                } catch {
                  candidate.evaluation = null;
                }
                evaluatedCount++;
                if (candidate.evaluation?.relevant) hotspotCount++;

                sseHub.broadcast('search-progress', { searchId, evaluatedCount, candidateCount, hotspotCount });
                sseHub.broadcast('search-result', { searchId, item: candidate });
              }
            }),
          );
        } else {
          for (const candidate of candidates) {
            sseHub.broadcast('search-result', { searchId, item: candidate });
          }
        }

        sseHub.broadcast('search-complete', { searchId, status: 'success', total: candidates.length });
      })().catch((error) => {
        sseHub.broadcast('search-complete', { searchId, status: 'failed', error: error.message });
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/events', async (request, response, next) => {
    try {
      const { source, importance, keyword, timeRange, sort, page, pageSize } = request.query;
      const result = await store.queryEvents({
        source: source || undefined,
        importance: importance || undefined,
        keyword: keyword || undefined,
        timeRange: timeRange || undefined,
        sort: sort || 'discovered',
        page: page ? Number(page) : 1,
        pageSize: pageSize ? Math.min(Number(pageSize), 100) : 20,
      });
      response.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/notifications', async (_request, response, next) => {
    try {
      const dashboard = await store.getDashboardData();
      response.json(dashboard.notifications);
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/notifications/:notificationId', async (request, response, next) => {
    try {
      const deleted = await store.deleteNotification(request.params.notificationId);
      if (!deleted) {
        response.status(404).json({ error: 'Notification not found.' });
        return;
      }
      response.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/notifications', async (_request, response, next) => {
    try {
      const count = await store.deleteAllNotifications();
      response.json({ ok: true, deleted: count });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/stream', (request, response) => {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    sseHub.addClient(response);
    request.on('close', () => response.end());
  });

  app.use((error, _request, response, _next) => {
    if (error instanceof z.ZodError) {
      response.status(400).json({ error: 'Invalid request payload.', details: error.flatten() });
      return;
    }

    response.status(500).json({
      error: error instanceof Error ? error.message : 'Unexpected server error.',
    });
  });

  return app;
}
