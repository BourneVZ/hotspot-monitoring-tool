import express from 'express';
import path from 'node:path';
import { z } from 'zod';

const validSources = ['google-news-rss', 'duckduckgo-search', 'twitterapi.io', 'official-ai-news', 'brave-search', 'hackernews', 'reddit', 'bilibili', 'baidu', 'bing', 'weixin', 'sogou', 'eastmoney', '36kr', 'github-trending', 'v2ex', 'wallstreetcn'];

// Sources that perform actual query-based search (exclude official-ai-news which scrapes
// fixed AI company pages, and twitterapi.io which injects vendor-specific terms)
const searchSources = ['google-news-rss', 'duckduckgo-search', 'brave-search', 'hackernews', 'reddit', 'bilibili', 'baidu', 'bing', 'weixin', 'sogou', 'eastmoney', '36kr', 'github-trending', 'v2ex', 'wallstreetcn'];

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

export function createApp({ store, monitorService, sseHub, collectors, aiService }) {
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
      const result = await monitorService.runTask(request.params.taskId, { manual: true });
      response.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/search', async (request, response, next) => {
    try {
      const payload = searchSchema.parse(request.body);
      const pseudoTask = {
        query: payload.query,
        type: 'search',
        description: '',
        sources: payload.sources || searchSources,
      };
      const candidates = collectors ? await collectors.collect(pseudoTask) : [];

      if (aiService) {
        await Promise.all(
          candidates.map(async (candidate) => {
            try {
              candidate.evaluation = await aiService.evaluateCandidate(pseudoTask, candidate);
            } catch {
              candidate.evaluation = null;
            }
          }),
        );
      }

      // Sort: AI-evaluated relevant first, then by confidence descending
      candidates.sort((a, b) => {
        const aRel = a.evaluation?.relevant ? 1 : 0;
        const bRel = b.evaluation?.relevant ? 1 : 0;
        if (aRel !== bRel) return bRel - aRel;
        return (b.evaluation?.relevanceScore || 0) - (a.evaluation?.relevanceScore || 0);
      });

      // Apply sort parameter if provided
      const sortParam = request.body.sort || 'relevance';
      if (sortParam === 'newest') {
        candidates.sort((a, b) => {
          const da = a.publishedAt || '';
          const db = b.publishedAt || '';
          return db.localeCompare(da);
        });
      } else if (sortParam === 'hot') {
        candidates.sort((a, b) => {
          const scoreA = (a.likeCount || 0) * 3 + (a.retweetCount || 0) * 5 + (a.viewCount || 0) * 0.01 + (a.commentCount || 0) * 2;
          const scoreB = (b.likeCount || 0) * 3 + (b.retweetCount || 0) * 5 + (b.viewCount || 0) * 0.01 + (b.commentCount || 0) * 2;
          return scoreB - scoreA;
        });
      } else if (sortParam === 'importance') {
        const impOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
        candidates.sort((a, b) => {
          const ia = impOrder[a.evaluation?.importance] ?? 2;
          const ib = impOrder[b.evaluation?.importance] ?? 2;
          if (ia !== ib) return ia - ib;
          return (b.evaluation?.relevanceScore || 0) - (a.evaluation?.relevanceScore || 0);
        });
      }

      // Apply filter parameters
      let filtered = candidates;
      const filterSource = request.body.filterSource;
      const filterImportance = request.body.filterImportance;
      if (filterSource) {
        filtered = filtered.filter((c) => c.source === filterSource);
      }
      if (filterImportance) {
        filtered = filtered.filter((c) => (c.evaluation?.importance || 'medium') === filterImportance);
      }

      // Pagination
      const page = Number(request.body.page) || 1;
      const pageSize = Math.min(Number(request.body.pageSize) || 20, 100);
      const total = filtered.length;
      const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

      response.json({ query: payload.query, results: paginated, total, page, pageSize });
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
