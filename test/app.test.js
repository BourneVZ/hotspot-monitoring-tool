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
    async getDashboardData() {
      return {
        tasks: state.tasks,
        events: state.events,
        notifications: state.notifications,
        candidates: state.candidates,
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
      sseHub: { addClient() {} },
      collectors: { async collect() { return []; } },
      aiService: { async evaluateCandidate() { return { relevant: false, confidence: 0.1, authenticity: 'unclear' }; } },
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

    expect(response.status).toBe(200);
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

  it('searches with a query and returns results', async () => {
    const response = await request(app)
      .post('/api/search')
      .send({ query: 'OpenAI GPT release' });

    expect(response.status).toBe(200);
    expect(response.body.query).toBe('OpenAI GPT release');
    expect(Array.isArray(response.body.results)).toBe(true);
  });

  it('rejects search with empty query', async () => {
    const response = await request(app)
      .post('/api/search')
      .send({ query: '' });

    expect(response.status).toBe(400);
  });
});
