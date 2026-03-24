import { PrismaClient } from '@prisma/client';

function jsonParse(value, fallback) {
  if (!value) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function serializeTask(task) {
  return {
    ...task,
    sources: jsonParse(task.sources, []),
    lastRunSummary: jsonParse(task.lastRunSummary, null),
  };
}

function serializeEvent(event) {
  return {
    ...event,
    tags: jsonParse(event.tags, []),
  };
}

function serializeCandidate(candidate) {
  return {
    ...candidate,
    evaluation: jsonParse(candidate.evaluation, null),
  };
}

function serializeNotification(notification) {
  return {
    ...notification,
    payload: jsonParse(notification.payload, {}),
  };
}

export class PrismaStore {
  constructor() {
    this.prisma = new PrismaClient();
  }

  async init() {
    await this.prisma.$connect();
  }

  async disconnect() {
    await this.prisma.$disconnect();
  }

  // ─── Dashboard ───────────────────────────────────────────────
  async getDashboardData() {
    const [tasks, events, candidates, notifications] = await Promise.all([
      this.prisma.task.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.event.findMany({ orderBy: { detectedAt: 'desc' }, take: 50 }),
      this.prisma.candidate.findMany({ orderBy: { detectedAt: 'desc' }, take: 50 }),
      this.prisma.notification.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    ]);

    return {
      tasks: tasks.map(serializeTask),
      events: events.map(serializeEvent),
      candidates: candidates.map(serializeCandidate),
      notifications: notifications.map(serializeNotification),
    };
  }

  async getEventCounts() {
    const [total, urgent] = await Promise.all([
      this.prisma.event.count(),
      this.prisma.event.count({ where: { importance: 'urgent' } }),
    ]);
    return { total, urgent };
  }

  async deleteNotification(notificationId) {
    const existing = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!existing) return null;
    await this.prisma.notification.delete({ where: { id: notificationId } });
    return serializeNotification(existing);
  }

  async deleteAllNotifications() {
    const { count } = await this.prisma.notification.deleteMany({});
    return count;
  }

  // ─── Tasks ───────────────────────────────────────────────────
  async listTasks() {
    const tasks = await this.prisma.task.findMany({ orderBy: { createdAt: 'desc' } });
    return tasks.map(serializeTask);
  }

  async getTask(taskId) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    return task ? serializeTask(task) : null;
  }

  async createTask(taskInput) {
    const now = new Date().toISOString();
    const task = await this.prisma.task.create({
      data: {
        name: taskInput.name,
        type: taskInput.type,
        query: taskInput.query,
        description: taskInput.description || '',
        intervalMinutes: taskInput.intervalMinutes,
        webhookUrl: taskInput.webhookUrl || '',
        enabled: taskInput.enabled !== false,
        sources: JSON.stringify(taskInput.sources),
        createdAt: now,
        updatedAt: now,
      },
    });
    return serializeTask(task);
  }

  async updateTask(taskId, patch) {
    const existing = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!existing) return null;

    const data = { updatedAt: new Date().toISOString() };
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.type !== undefined) data.type = patch.type;
    if (patch.query !== undefined) data.query = patch.query;
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.intervalMinutes !== undefined) data.intervalMinutes = patch.intervalMinutes;
    if (patch.webhookUrl !== undefined) data.webhookUrl = patch.webhookUrl;
    if (patch.enabled !== undefined) data.enabled = patch.enabled;
    if (patch.sources !== undefined) data.sources = JSON.stringify(patch.sources);

    const task = await this.prisma.task.update({ where: { id: taskId }, data });
    return serializeTask(task);
  }

  async deleteTask(taskId) {
    const existing = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!existing) return null;

    await this.prisma.task.delete({ where: { id: taskId } });
    return serializeTask(existing);
  }

  // ─── Events ──────────────────────────────────────────────────
  async getEventsForTask(taskId) {
    const events = await this.prisma.event.findMany({ where: { taskId } });
    return events.map(serializeEvent);
  }

  /**
   * Query events with filter / sort / pagination.
   * @param {object} params
   * @param {string} [params.source]
   * @param {string} [params.importance]
   * @param {string} [params.keyword] - taskId that represents a keyword
   * @param {string} [params.timeRange] - 1h|6h|24h|7d|all
   * @param {string} [params.sort] - hot|relevance|newest|discovered|importance
   * @param {number} [params.page]
   * @param {number} [params.pageSize]
   */
  async queryEvents({ source, importance, keyword, timeRange, sort = 'discovered', page = 1, pageSize = 20 } = {}) {
    const where = {};

    if (source) where.source = source;
    if (importance) where.importance = importance;
    if (keyword) where.taskId = keyword;

    if (timeRange && timeRange !== 'all') {
      const now = new Date();
      const map = { '1h': 1, '6h': 6, '24h': 24, '7d': 168 };
      const hours = map[timeRange];
      if (hours) {
        const cutoff = new Date(now.getTime() - hours * 3600000).toISOString();
        where.detectedAt = { gte: cutoff };
      }
    }

    const importanceOrder = { urgent: 0, high: 1, medium: 2, low: 3 };

    // For hot score and importance sorting we do in-memory since SQLite has no computed column
    const needsCustomSort = sort === 'hot' || sort === 'importance';

    let orderBy;
    if (sort === 'relevance') orderBy = { relevanceScore: 'desc' };
    else if (sort === 'newest') orderBy = { publishedAt: 'desc' };
    else if (sort === 'discovered') orderBy = { detectedAt: 'desc' };
    else orderBy = { detectedAt: 'desc' }; // default / hot / importance fetch all then sort

    const totalCount = await this.prisma.event.count({ where });

    if (needsCustomSort) {
      // Fetch all matching, sort in JS, then paginate
      const allEvents = await this.prisma.event.findMany({ where });
      if (sort === 'hot') {
        allEvents.sort((a, b) => {
          const scoreA = (a.likeCount || 0) * 3 + (a.retweetCount || 0) * 5 + (a.viewCount || 0) * 0.01 + (a.commentCount || 0) * 2;
          const scoreB = (b.likeCount || 0) * 3 + (b.retweetCount || 0) * 5 + (b.viewCount || 0) * 0.01 + (b.commentCount || 0) * 2;
          return scoreB - scoreA;
        });
      } else {
        allEvents.sort((a, b) => {
          const ia = importanceOrder[a.importance] ?? 2;
          const ib = importanceOrder[b.importance] ?? 2;
          if (ia !== ib) return ia - ib;
          return (b.relevanceScore || 0) - (a.relevanceScore || 0);
        });
      }
      const skip = (page - 1) * pageSize;
      const events = allEvents.slice(skip, skip + pageSize);
      return { events: events.map(serializeEvent), total: totalCount, page, pageSize };
    }

    const events = await this.prisma.event.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return { events: events.map(serializeEvent), total: totalCount, page, pageSize };
  }

  // ─── Run Data ────────────────────────────────────────────────
  async appendRunData({ taskId, candidates, events, notifications, runSummary, status, errorMessage, completedAt }) {
    await this.prisma.$transaction(async (tx) => {
      // Update task state
      await tx.task.update({
        where: { id: taskId },
        data: {
          lastRunAt: completedAt,
          lastRunStatus: status,
          lastRunSummary: JSON.stringify(runSummary),
          lastErrorMessage: errorMessage || null,
          updatedAt: new Date().toISOString(),
        },
      });

      // Bulk insert candidates
      if (candidates.length) {
        await tx.candidate.createMany({
          data: candidates.map((c) => ({
            id: c.id || crypto.randomUUID(),
            taskId,
            title: c.title || '',
            summary: c.summary || null,
            contentSnippet: c.contentSnippet || null,
            url: c.url || null,
            source: c.source || '',
            author: c.author || null,
            publishedAt: c.publishedAt || null,
            detectedAt: c.detectedAt || new Date().toISOString(),
            likeCount: c.likeCount || 0,
            retweetCount: c.retweetCount || 0,
            viewCount: c.viewCount || 0,
            commentCount: c.commentCount || 0,
            followerCount: c.followerCount || 0,
            isVerified: c.isVerified || false,
            evaluation: c.evaluation ? JSON.stringify(c.evaluation) : null,
            relevanceScore: c.evaluation?.relevanceScore || 0,
            importance: c.evaluation?.importance || 'medium',
          })),
        });
      }

      // Bulk insert events
      if (events.length) {
        await tx.event.createMany({
          data: events.map((e) => ({
            id: e.id,
            taskId: e.taskId,
            fingerprint: e.fingerprint,
            type: e.type,
            title: e.title,
            summary: e.summary || null,
            source: e.source,
            sourceUrl: e.sourceUrl || null,
            sourceAuthor: e.sourceAuthor || null,
            confidence: e.confidence,
            relevanceScore: e.relevanceScore || 0,
            importance: e.importance || 'medium',
            authenticity: e.authenticity,
            actionLevel: e.actionLevel || null,
            reason: e.reason || null,
            tags: JSON.stringify(e.tags || []),
            contentSnippet: e.contentSnippet || null,
            publishedAt: e.publishedAt || null,
            detectedAt: e.detectedAt,
            likeCount: e.likeCount || 0,
            retweetCount: e.retweetCount || 0,
            viewCount: e.viewCount || 0,
            commentCount: e.commentCount || 0,
          })),
        });
      }

      // Bulk insert notifications
      if (notifications.length) {
        await tx.notification.createMany({
          data: notifications.map((n) => ({
            id: n.id,
            taskId: n.taskId,
            type: n.type,
            status: n.status,
            target: n.target,
            payload: JSON.stringify(n.payload || {}),
            createdAt: n.createdAt,
          })),
        });
      }

      // Prune old records (keep latest N)
      const candidateCount = await tx.candidate.count();
      if (candidateCount > 400) {
        const cutoff = await tx.candidate.findMany({
          orderBy: { detectedAt: 'desc' },
          skip: 400,
          take: 1,
          select: { detectedAt: true },
        });
        if (cutoff.length) {
          await tx.candidate.deleteMany({ where: { detectedAt: { lt: cutoff[0].detectedAt } } });
        }
      }

      const eventCount = await tx.event.count();
      if (eventCount > 300) {
        const cutoff = await tx.event.findMany({
          orderBy: { detectedAt: 'desc' },
          skip: 300,
          take: 1,
          select: { detectedAt: true },
        });
        if (cutoff.length) {
          await tx.event.deleteMany({ where: { detectedAt: { lt: cutoff[0].detectedAt } } });
        }
      }

      const notifCount = await tx.notification.count();
      if (notifCount > 300) {
        const cutoff = await tx.notification.findMany({
          orderBy: { createdAt: 'desc' },
          skip: 300,
          take: 1,
          select: { createdAt: true },
        });
        if (cutoff.length) {
          await tx.notification.deleteMany({ where: { createdAt: { lt: cutoff[0].createdAt } } });
        }
      }
    });
  }
}
