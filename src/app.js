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
      response.json({
        ...dashboard,
        stats: {
          activeTasks: dashboard.tasks.filter((task) => task.enabled).length,
          totalTasks: dashboard.tasks.length,
          totalEvents: dashboard.events.length,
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
        return (b.evaluation?.confidence || 0) - (a.evaluation?.confidence || 0);
      });

      response.json({ query: payload.query, results: candidates });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/events', async (_request, response, next) => {
    try {
      const dashboard = await store.getDashboardData();
      response.json(dashboard.events);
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
