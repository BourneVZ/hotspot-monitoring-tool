import cron from 'node-cron';

function isDue(task, now) {
  if (!task.enabled) {
    return false;
  }

  if (!task.lastRunAt) {
    return true;
  }

  const minutesSinceLastRun = (now.getTime() - new Date(task.lastRunAt).getTime()) / 60000;
  return minutesSinceLastRun >= task.intervalMinutes;
}

export class Scheduler {
  constructor({ config, store, monitorService }) {
    this.config = config;
    this.store = store;
    this.monitorService = monitorService;
    this.runningTaskIds = new Set();
    this.job = null;
  }

  start() {
    this.job = cron.schedule(this.config.scheduleTick, async () => {
      const tasks = await this.store.listTasks();
      const now = new Date();

      for (const task of tasks) {
        if (!isDue(task, now) || this.runningTaskIds.has(task.id)) {
          continue;
        }

        this.runningTaskIds.add(task.id);

        this.monitorService
          .runTask(task)
          .catch(() => {})
          .finally(() => {
            this.runningTaskIds.delete(task.id);
          });
      }
    });
  }

  stop() {
    this.job?.stop();
  }
}
