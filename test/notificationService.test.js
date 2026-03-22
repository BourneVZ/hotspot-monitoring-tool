import { describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../src/services/notificationService.js';

describe('NotificationService', () => {
  it('stores hotspot identifiers in notification payloads', async () => {
    const sseHub = { broadcast: vi.fn() };
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }));
    const service = new NotificationService({
      config: { webhookTimeoutMs: 1000 },
      sseHub,
      fetchImpl,
    });

    const task = {
      id: 'task-1',
      name: 'AI 热点任务',
      webhookUrl: 'https://example.com/webhook',
    };
    const event = {
      id: 'event-1',
      title: 'OpenAI 发布新模型',
      source: 'google-news-rss',
      confidence: 0.91,
      actionLevel: 'priority_followup',
    };

    const notifications = await service.sendHotspot(task, event);

    expect(notifications[0].payload.eventId).toBe('event-1');
    expect(notifications[0].payload.taskName).toBe('AI 热点任务');
    expect(notifications[1].payload.eventId).toBe('event-1');
    expect(sseHub.broadcast).toHaveBeenCalledWith('hotspot', { taskId: 'task-1', taskName: 'AI 热点任务', event });
  });
});