import { promises as fs } from 'node:fs';
import path from 'node:path';

function createDefaultState() {
  return {
    tasks: [],
    candidates: [],
    events: [],
    notifications: [],
    meta: {
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

export class FileStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.queue = Promise.resolve();
  }

  async readFileState() {
    const raw = await fs.readFile(this.filePath, 'utf8');
    return JSON.parse(raw);
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });

    try {
      await fs.access(this.filePath);
    } catch {
      await fs.writeFile(this.filePath, JSON.stringify(createDefaultState(), null, 2));
    }
  }

  async readState() {
    await this.queue;
    return this.readFileState();
  }

  async mutate(mutator) {
    const operation = this.queue.then(async () => {
      const state = await this.readFileState();
      const result = await mutator(state);
      state.meta.updatedAt = new Date().toISOString();
      await fs.writeFile(this.filePath, JSON.stringify(state, null, 2));
      return result;
    });

    this.queue = operation.catch(() => {});
    return operation;
  }

  async getDashboardData() {
    const state = await this.readState();

    return {
      tasks: [...state.tasks].sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
      events: [...state.events]
        .sort((left, right) => right.detectedAt.localeCompare(left.detectedAt))
        .slice(0, 50),
      notifications: [...state.notifications]
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, 50),
      candidates: [...state.candidates]
        .sort((left, right) => right.detectedAt.localeCompare(left.detectedAt))
        .slice(0, 50),
    };
  }

  async listTasks() {
    const state = await this.readState();
    return [...state.tasks].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async getTask(taskId) {
    const state = await this.readState();
    return state.tasks.find((task) => task.id === taskId) || null;
  }

  async createTask(taskInput) {
    return this.mutate((state) => {
      const task = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastRunAt: null,
        lastRunStatus: 'idle',
        lastRunSummary: null,
        ...taskInput,
      };

      state.tasks.push(task);
      return task;
    });
  }

  async updateTask(taskId, patch) {
    return this.mutate((state) => {
      const task = state.tasks.find((item) => item.id === taskId);

      if (!task) {
        return null;
      }

      Object.assign(task, patch, { updatedAt: new Date().toISOString() });
      return task;
    });
  }

  async deleteTask(taskId) {
    return this.mutate((state) => {
      const taskIndex = state.tasks.findIndex((item) => item.id === taskId);

      if (taskIndex === -1) {
        return null;
      }

      const [deletedTask] = state.tasks.splice(taskIndex, 1);
      state.events = state.events.filter((event) => event.taskId !== taskId);
      state.notifications = state.notifications.filter((notification) => notification.taskId !== taskId);
      state.candidates = state.candidates.filter((candidate) => candidate.taskId !== taskId);
      return deletedTask;
    });
  }

  async getEventsForTask(taskId) {
    const state = await this.readState();
    return state.events.filter((event) => event.taskId === taskId);
  }

  async appendRunData({ taskId, candidates, events, notifications, runSummary, status, errorMessage, completedAt }) {
    return this.mutate((state) => {
      const task = state.tasks.find((item) => item.id === taskId);

      if (task) {
        task.lastRunAt = completedAt;
        task.lastRunStatus = status;
        task.lastRunSummary = runSummary;
        task.lastErrorMessage = errorMessage || null;
        task.updatedAt = new Date().toISOString();
      }

      state.candidates.push(...candidates);
      state.events.push(...events);
      state.notifications.push(...notifications);

      state.candidates = state.candidates.slice(-400);
      state.events = state.events.slice(-300);
      state.notifications = state.notifications.slice(-300);

      return task;
    });
  }
}
