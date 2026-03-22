export class NotificationService {
  constructor({ config, sseHub, fetchImpl = fetch }) {
    this.config = config;
    this.sseHub = sseHub;
    this.fetchImpl = fetchImpl;
  }

  async sendHotspot(task, event) {
    const createdAt = new Date().toISOString();
    const notifications = [
      {
        id: crypto.randomUUID(),
        taskId: task.id,
        type: 'browser-stream',
        status: 'delivered',
        target: 'sse://dashboard',
        createdAt,
        payload: {
          eventId: event.id,
          taskName: task.name,
          title: event.title,
          source: event.source,
          confidence: event.confidence,
          actionLevel: event.actionLevel || null,
        },
      },
    ];

    this.sseHub.broadcast('hotspot', { taskId: task.id, taskName: task.name, event });

    if (task.webhookUrl) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.config.webhookTimeoutMs);

        const response = await this.fetchImpl(task.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'hotspot.detected',
            task,
            event,
            sentAt: createdAt,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeout);

        notifications.push({
          id: crypto.randomUUID(),
          taskId: task.id,
          type: 'webhook',
          status: response.ok ? 'delivered' : 'failed',
          target: task.webhookUrl,
          createdAt,
          payload: {
            statusCode: response.status,
            eventId: event.id,
            eventTitle: event.title,
          },
        });
      } catch (error) {
        notifications.push({
          id: crypto.randomUUID(),
          taskId: task.id,
          type: 'webhook',
          status: 'failed',
          target: task.webhookUrl,
          createdAt,
          payload: {
            reason: error instanceof Error ? error.message : String(error),
            eventId: event.id,
            eventTitle: event.title,
          },
        });
      }
    }

    return notifications;
  }

  broadcastRun(payload) {
    this.sseHub.broadcast('task-run', payload);
  }
}
