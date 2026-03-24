import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

function createFakeStore() {
  const state = {
    tasks: [],
    events: [],
    notifications: [],
    candidates: [],
  };

  return {
    _state: state,
    async getDashboardData() {
      return {
        tasks: state.tasks,
        events: state.events,
        notifications: state.notifications,
        candidates: state.candidates,
      };
    },
    async getEventCounts() {
      return {
        total: state.events.length,
        urgent: state.events.filter((e) => e.importance === 'urgent').length,
      };
    },
    async listTasks() {
      return state.tasks;
    },
    async getTask(taskId) {
      return state.tasks.find((task) => task.id === taskId) || null;
    },
    async createTask(taskInput) {
      const task = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastRunAt: null,
        lastRunStatus: 'idle',
        enabled: true,
        ...taskInput,
      };
      state.tasks.push(task);
      return task;
    },
    async updateTask(taskId, patch) {
      const task = state.tasks.find((item) => item.id === taskId);
      Object.assign(task, patch);
      return task;
    },
    async deleteTask(taskId) {
      const index = state.tasks.findIndex((item) => item.id === taskId);

      if (index === -1) {
        return null;
      }

      const [deletedTask] = state.tasks.splice(index, 1);
      state.events = state.events.filter((event) => event.taskId !== taskId);
      state.notifications = state.notifications.filter((notification) => notification.taskId !== taskId);
      state.candidates = state.candidates.filter((candidate) => candidate.taskId !== taskId);
      return deletedTask;
    },
    async deleteNotification(notificationId) {
      const index = state.notifications.findIndex((item) => item.id === notificationId);
      if (index === -1) return null;
      const [deleted] = state.notifications.splice(index, 1);
      return deleted;
    },
    async queryEvents({ source, importance, keyword, timeRange, sort = 'discovered', page = 1, pageSize = 20 } = {}) {
      let filtered = [...state.events];
      if (source) filtered = filtered.filter((e) => e.source === source);
      if (importance) filtered = filtered.filter((e) => e.importance === importance);
      if (keyword) filtered = filtered.filter((e) => e.taskId === keyword);
      if (timeRange && timeRange !== 'all') {
        const map = { '1h': 1, '6h': 6, '24h': 24, '7d': 168 };
        const hours = map[timeRange];
        if (hours) {
          const cutoff = new Date(Date.now() - hours * 3600000).toISOString();
          filtered = filtered.filter((e) => e.detectedAt >= cutoff);
        }
      }
      const importanceOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
      if (sort === 'discovered') {
        filtered.sort((a, b) => (b.detectedAt || '').localeCompare(a.detectedAt || ''));
      } else if (sort === 'newest') {
        filtered.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
      } else if (sort === 'relevance') {
        filtered.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));
      } else if (sort === 'hot') {
        filtered.sort((a, b) => {
          const scoreA = (a.likeCount || 0) * 3 + (a.retweetCount || 0) * 5 + (a.viewCount || 0) * 0.01 + (a.commentCount || 0) * 2;
          const scoreB = (b.likeCount || 0) * 3 + (b.retweetCount || 0) * 5 + (b.viewCount || 0) * 0.01 + (b.commentCount || 0) * 2;
          return scoreB - scoreA;
        });
      } else if (sort === 'importance') {
        filtered.sort((a, b) => {
          const ia = importanceOrder[a.importance] ?? 2;
          const ib = importanceOrder[b.importance] ?? 2;
          if (ia !== ib) return ia - ib;
          return (b.relevanceScore || 0) - (a.relevanceScore || 0);
        });
      }
      const total = filtered.length;
      const skip = (page - 1) * pageSize;
      return { events: filtered.slice(skip, skip + pageSize), total, page, pageSize };
    },
  };
}

describe('createApp', () => {
  let store;
  let monitorService;
  let app;

  beforeEach(() => {
    store = createFakeStore();
    monitorService = {
      runTask: vi.fn(async () => ({
        task: { id: 'task-1' },
        events: [],
        notifications: [],
        runSummary: { hotspotCount: 0 },
      })),
    };
    app = createApp({
      store,
      monitorService,
      sseHub: { addClient() {}, broadcast() {} },
      collectors: { async collect() { return []; } },
      aiService: { async evaluateCandidate() { return { relevant: false, confidence: 0.1, relevanceScore: 10, importance: 'low', authenticity: 'unclear' }; } },
    });
  });

  it('creates a task with multiple sources', async () => {
    const response = await request(app)
      .post('/api/tasks')
      .send({
        name: 'AI monitor',
        type: 'keyword',
        query: 'OpenAI model updates',
        description: 'official updates only',
        intervalMinutes: 20,
        webhookUrl: '',
        sources: ['google-news-rss', 'twitterapi.io'],
      });

    expect(response.status).toBe(201);
    expect(response.body.name).toBe('AI monitor');
    expect(response.body.sources).toEqual(['google-news-rss', 'twitterapi.io']);
  });

  it('accepts the official AI newsroom source', async () => {
    const response = await request(app)
      .post('/api/tasks')
      .send({
        name: 'Official AI source monitor',
        type: 'discovery',
        query: 'OpenAI model update',
        description: 'official sources only',
        intervalMinutes: 20,
        webhookUrl: '',
        sources: ['official-ai-news', 'twitterapi.io'],
      });

    expect(response.status).toBe(201);
    expect(response.body.sources).toEqual(['official-ai-news', 'twitterapi.io']);
  });

  it('rejects task creation with a single source', async () => {
    const response = await request(app)
      .post('/api/tasks')
      .send({
        name: 'AI monitor',
        type: 'keyword',
        query: 'OpenAI model updates',
        description: '',
        intervalMinutes: 20,
        webhookUrl: '',
        sources: ['twitterapi.io'],
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Invalid request payload.');
  });

  it('runs a task manually', async () => {
    const task = await store.createTask({
      name: 'Macro monitor',
      type: 'discovery',
      query: 'Fed rate cut',
      description: '',
      intervalMinutes: 30,
      webhookUrl: '',
      sources: ['google-news-rss', 'duckduckgo-search'],
      enabled: true,
    });

    const response = await request(app).post(`/api/tasks/${task.id}/run`).send({});

    expect(response.status).toBe(202);
    expect(response.body).toEqual({ accepted: true, taskId: task.id, taskName: task.name });
    expect(monitorService.runTask).toHaveBeenCalledWith(task.id, { manual: true });
  });

  it('deletes a task', async () => {
    const task = await store.createTask({
      name: 'Delete me',
      type: 'keyword',
      query: 'OpenAI release',
      description: '',
      intervalMinutes: 20,
      webhookUrl: '',
      sources: ['official-ai-news', 'twitterapi.io'],
      enabled: true,
    });

    const response = await request(app).delete(`/api/tasks/${task.id}`).send();

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    await expect(store.getTask(task.id)).resolves.toBeNull();
  });

  it('searches with a query and returns 202 accepted', async () => {
    const response = await request(app)
      .post('/api/search')
      .send({ query: 'OpenAI GPT release' });

    expect(response.status).toBe(202);
    expect(response.body.searchId).toBeDefined();
    expect(response.body.status).toBe('started');
  });

  it('rejects search with empty query', async () => {
    const response = await request(app)
      .post('/api/search')
      .send({ query: '' });

    expect(response.status).toBe(400);
  });
});

// ─── Event sorting tests ────────────────────────────────────────────

function seedEvents(store) {
  const base = {
    taskId: 'task-1',
    fingerprint: '',
    type: 'keyword',
    source: 'bing',
    sourceUrl: '',
    sourceAuthor: '',
    confidence: 0.9,
    authenticity: 'confirmed',
    actionLevel: null,
    reason: '',
    tags: '[]',
  };

  const events = [
    {
      ...base,
      id: 'e1',
      fingerprint: 'fp1',
      title: 'Old low-heat urgent',
      summary: '',
      importance: 'urgent',
      relevanceScore: 40,
      detectedAt: '2026-03-20T10:00:00.000Z',
      publishedAt: '2026-03-19T08:00:00.000Z',
      likeCount: 5,
      retweetCount: 1,
      viewCount: 100,
      commentCount: 2,
    },
    {
      ...base,
      id: 'e2',
      fingerprint: 'fp2',
      title: 'Newest high relevance',
      summary: '',
      importance: 'medium',
      relevanceScore: 95,
      detectedAt: '2026-03-24T12:00:00.000Z',
      publishedAt: '2026-03-24T11:00:00.000Z',
      likeCount: 10,
      retweetCount: 2,
      viewCount: 500,
      commentCount: 3,
    },
    {
      ...base,
      id: 'e3',
      fingerprint: 'fp3',
      title: 'High importance mid-date',
      summary: '',
      importance: 'high',
      relevanceScore: 70,
      detectedAt: '2026-03-22T14:00:00.000Z',
      publishedAt: '2026-03-22T10:00:00.000Z',
      likeCount: 200,
      retweetCount: 80,
      viewCount: 50000,
      commentCount: 40,
    },
    {
      ...base,
      id: 'e4',
      fingerprint: 'fp4',
      title: 'Low importance high relevance',
      summary: '',
      importance: 'low',
      relevanceScore: 99,
      detectedAt: '2026-03-23T09:00:00.000Z',
      publishedAt: '2026-03-23T07:00:00.000Z',
      likeCount: 0,
      retweetCount: 0,
      viewCount: 10,
      commentCount: 0,
    },
    {
      ...base,
      id: 'e5',
      fingerprint: 'fp5',
      title: 'Medium importance low relevance',
      summary: '',
      importance: 'medium',
      relevanceScore: 20,
      detectedAt: '2026-03-21T16:00:00.000Z',
      publishedAt: '2026-03-21T15:00:00.000Z',
      likeCount: 50,
      retweetCount: 10,
      viewCount: 8000,
      commentCount: 15,
    },
  ];

  // Push directly into the store's internal state
  for (const ev of events) {
    store._state.events.push(ev);
  }

  return events;
}

describe('GET /api/events — sorting', () => {
  let store;
  let app;

  beforeEach(() => {
    store = createFakeStore();
    app = createApp({
      store,
      monitorService: { runTask: vi.fn() },
      sseHub: { addClient() {}, broadcast() {} },
      collectors: null,
      aiService: null,
    });
    seedEvents(store);
  });

  it('sort=discovered orders by detectedAt descending', async () => {
    const res = await request(app).get('/api/events?sort=discovered');
    expect(res.status).toBe(200);
    const ids = res.body.events.map((e) => e.id);
    // e2 (Mar24) > e4 (Mar23) > e3 (Mar22) > e5 (Mar21) > e1 (Mar20)
    expect(ids).toEqual(['e2', 'e4', 'e3', 'e5', 'e1']);
  });

  it('sort=newest orders by publishedAt descending', async () => {
    const res = await request(app).get('/api/events?sort=newest');
    expect(res.status).toBe(200);
    const ids = res.body.events.map((e) => e.id);
    // e2 (Mar24 11:00) > e4 (Mar23 07:00) > e3 (Mar22 10:00) > e5 (Mar21 15:00) > e1 (Mar19 08:00)
    expect(ids).toEqual(['e2', 'e4', 'e3', 'e5', 'e1']);
  });

  it('sort=relevance orders by relevanceScore descending', async () => {
    const res = await request(app).get('/api/events?sort=relevance');
    expect(res.status).toBe(200);
    const ids = res.body.events.map((e) => e.id);
    // e4 (99) > e2 (95) > e3 (70) > e1 (40) > e5 (20)
    expect(ids).toEqual(['e4', 'e2', 'e3', 'e1', 'e5']);
  });

  it('sort=hot orders by computed hot score descending', async () => {
    const res = await request(app).get('/api/events?sort=hot');
    expect(res.status).toBe(200);
    const ids = res.body.events.map((e) => e.id);
    // hot scores:
    //   e3: 200*3 + 80*5 + 50000*0.01 + 40*2 = 600+400+500+80 = 1580
    //   e5: 50*3 + 10*5 + 8000*0.01 + 15*2 = 150+50+80+30 = 310
    //   e2: 10*3 + 2*5 + 500*0.01 + 3*2 = 30+10+5+6 = 51
    //   e1: 5*3 + 1*5 + 100*0.01 + 2*2 = 15+5+1+4 = 25
    //   e4: 0+0+0.1+0 = 0.1
    expect(ids).toEqual(['e3', 'e5', 'e2', 'e1', 'e4']);
  });

  it('sort=importance orders by importance tier then relevanceScore descending', async () => {
    const res = await request(app).get('/api/events?sort=importance');
    expect(res.status).toBe(200);
    const ids = res.body.events.map((e) => e.id);
    // urgent(0): e1(40)
    // high(1):   e3(70)
    // medium(2): e2(95) > e5(20)  — same importance, higher relevance first
    // low(3):    e4(99)
    expect(ids).toEqual(['e1', 'e3', 'e2', 'e5', 'e4']);
  });

  it('defaults to sort=discovered when no sort param', async () => {
    const res = await request(app).get('/api/events');
    expect(res.status).toBe(200);
    const ids = res.body.events.map((e) => e.id);
    expect(ids).toEqual(['e2', 'e4', 'e3', 'e5', 'e1']);
  });

  it('pagination works with sorting', async () => {
    const res = await request(app).get('/api/events?sort=relevance&page=1&pageSize=2');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(2);
    expect(res.body.events.map((e) => e.id)).toEqual(['e4', 'e2']);
    expect(res.body.total).toBe(5);

    const res2 = await request(app).get('/api/events?sort=relevance&page=2&pageSize=2');
    expect(res2.body.events.map((e) => e.id)).toEqual(['e3', 'e1']);
  });
});

// ─── Search sorting tests ───────────────────────────────────────────

describe('POST /api/search — async with SSE', () => {
  let app;
  let broadcastCalls;

  function makeCandidate(id, overrides = {}) {
    return {
      id,
      title: `Result ${id}`,
      summary: '',
      contentSnippet: '',
      url: `https://example.com/${id}`,
      source: overrides.source || 'bing',
      author: '',
      publishedAt: overrides.publishedAt || '2026-03-20T00:00:00.000Z',
      detectedAt: '2026-03-24T00:00:00.000Z',
      likeCount: overrides.likeCount || 0,
      retweetCount: overrides.retweetCount || 0,
      viewCount: overrides.viewCount || 0,
      commentCount: overrides.commentCount || 0,
    };
  }

  const searchCandidates = [
    makeCandidate('s1', { publishedAt: '2026-03-18T00:00:00.000Z', likeCount: 100, retweetCount: 20, viewCount: 10000, commentCount: 10 }),
    makeCandidate('s2', { publishedAt: '2026-03-24T00:00:00.000Z', likeCount: 0, retweetCount: 0, viewCount: 0, commentCount: 0 }),
    makeCandidate('s3', { publishedAt: '2026-03-21T00:00:00.000Z', likeCount: 50, retweetCount: 5, viewCount: 2000, commentCount: 8 }),
  ];

  const evaluations = {
    s1: { relevant: true, confidence: 0.9, relevanceScore: 80, importance: 'low', authenticity: 'confirmed' },
    s2: { relevant: true, confidence: 0.7, relevanceScore: 60, importance: 'urgent', authenticity: 'likely' },
    s3: { relevant: false, confidence: 0.3, relevanceScore: 30, importance: 'high', authenticity: 'unclear' },
  };

  beforeEach(() => {
    broadcastCalls = [];
    const fakeCollectors = {
      async collect() {
        return searchCandidates.map((c) => ({ ...c }));
      },
    };
    const fakeAiService = {
      async evaluateCandidate(_task, candidate) {
        return evaluations[candidate.id];
      },
    };
    app = createApp({
      store: createFakeStore(),
      monitorService: { runTask: vi.fn() },
      sseHub: { addClient() {}, broadcast(event, data) { broadcastCalls.push({ event, data }); } },
      collectors: fakeCollectors,
      aiService: fakeAiService,
    });
  });

  it('returns 202 immediately with searchId', async () => {
    const res = await request(app).post('/api/search').send({ query: 'test' });
    expect(res.status).toBe(202);
    expect(res.body.searchId).toBeDefined();
    expect(res.body.status).toBe('started');
  });

  it('broadcasts search-progress and search-result events via SSE', async () => {
    const res = await request(app).post('/api/search').send({ query: 'test' });
    const { searchId } = res.body;

    // Wait for async processing to complete
    await new Promise((r) => setTimeout(r, 200));

    const progressEvents = broadcastCalls.filter((c) => c.event === 'search-progress' && c.data.searchId === searchId);
    const resultEvents = broadcastCalls.filter((c) => c.event === 'search-result' && c.data.searchId === searchId);
    const completeEvents = broadcastCalls.filter((c) => c.event === 'search-complete' && c.data.searchId === searchId);

    expect(progressEvents.length).toBe(3); // 3 candidates evaluated
    expect(resultEvents.length).toBe(3); // 3 result items
    expect(completeEvents.length).toBe(1);
    expect(completeEvents[0].data.status).toBe('success');
    expect(completeEvents[0].data.total).toBe(3);

    // Last progress event should show all evaluated
    const lastProgress = progressEvents[progressEvents.length - 1].data;
    expect(lastProgress.evaluatedCount).toBe(3);
    expect(lastProgress.candidateCount).toBe(3);
    expect(lastProgress.hotspotCount).toBe(2); // s1 and s2 are relevant
  });
});
