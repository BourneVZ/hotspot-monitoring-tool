function normalizeText(value) {
  return value.toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function dedupeCandidates(candidates) {
  const seen = new Set();
  const output = [];

  for (const candidate of candidates) {
    const key = candidate.url || normalizeText(candidate.title);

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    output.push(candidate);
  }

  return output;
}

function isFresh(existingEvents, fingerprint, sourceUrl) {
  return !existingEvents.some((event) =>
    event.fingerprint === fingerprint || (sourceUrl && event.sourceUrl === sourceUrl),
  );
}

function isWithinFreshnessWindow(candidate, freshnessDays) {
  if (!freshnessDays || freshnessDays <= 0) {
    return true;
  }

  const publishedAt = candidate.publishedAt;
  if (!publishedAt) {
    return true; // keep candidates without a date — let AI decide
  }

  const publishedDate = new Date(publishedAt);
  if (Number.isNaN(publishedDate.getTime())) {
    return true; // unparseable date — keep it
  }

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - freshnessDays);
  return publishedDate >= cutoff;
}

export class MonitorService {
  constructor({ config, store, collectors, aiService, notificationService }) {
    this.config = config;
    this.store = store;
    this.collectors = collectors;
    this.aiService = aiService;
    this.notificationService = notificationService;
  }

  async runTask(taskId, options = {}) {
    const task = typeof taskId === 'string' ? await this.store.getTask(taskId) : taskId;

    if (!task) {
      throw new Error('Task not found.');
    }

    const startedAt = new Date().toISOString();
    let candidates = [];
    let newEvents = [];
    let notifications = [];

    try {
      const rawCandidates = await this.collectors.collect(task);
      // Stage 1: Basic filtering — dedup + freshness (wide net, before AI)
      candidates = dedupeCandidates(rawCandidates).filter((c) =>
        isWithinFreshnessWindow(c, this.config.freshnessDays),
      );
      const existingEvents = await this.store.getEventsForTask(task.id);

      for (const candidate of candidates) {
        const evaluation = await this.aiService.evaluateCandidate(task, candidate);
        candidate.evaluation = evaluation;

        if (!evaluation.relevant || evaluation.confidence < this.config.minAiConfidence) {
          continue;
        }

        const fingerprint = normalizeText(evaluation.headline || candidate.title).slice(0, 220);

        if (!isFresh(existingEvents, fingerprint, candidate.url)) {
          continue;
        }

        const event = {
          id: crypto.randomUUID(),
          taskId: task.id,
          fingerprint,
          type: task.type,
          title: evaluation.headline || candidate.title,
          summary: evaluation.summary || candidate.summary,
          source: candidate.source,
          sourceUrl: candidate.url,
          sourceAuthor: candidate.author,
          confidence: evaluation.confidence,
          relevanceScore: evaluation.relevanceScore || 0,
          importance: evaluation.importance || 'medium',
          authenticity: evaluation.authenticity,
          actionLevel: evaluation.actionLevel || null,
          reason: evaluation.reason,
          tags: evaluation.tags,
          publishedAt: candidate.publishedAt,
          detectedAt: new Date().toISOString(),
          likeCount: candidate.likeCount || 0,
          retweetCount: candidate.retweetCount || 0,
          viewCount: candidate.viewCount || 0,
          commentCount: candidate.commentCount || 0,
        };

        existingEvents.push(event);
        newEvents.push(event);
      }

      for (const event of newEvents) {
        const eventNotifications = await this.notificationService.sendHotspot(task, event);
        notifications.push(...eventNotifications);
      }

      const runSummary = {
        manual: Boolean(options.manual),
        sources: task.sources,
        candidateCount: candidates.length,
        hotspotCount: newEvents.length,
        aiEnabled: this.aiService.isEnabled(),
      };

      const completedAt = new Date().toISOString();
      await this.store.appendRunData({
        taskId: task.id,
        candidates,
        events: newEvents,
        notifications,
        runSummary,
        status: 'success',
        errorMessage: null,
        completedAt,
      });

      this.notificationService.broadcastRun({
        taskId: task.id,
        taskName: task.name,
        status: 'success',
        runSummary,
        completedAt,
      });

      return {
        task,
        candidates,
        events: newEvents,
        notifications,
        runSummary,
      };
    } catch (error) {
      const completedAt = new Date().toISOString();
      const runSummary = {
        manual: Boolean(options.manual),
        sources: task.sources,
        candidateCount: candidates.length,
        hotspotCount: newEvents.length,
        aiEnabled: this.aiService.isEnabled(),
      };

      await this.store.appendRunData({
        taskId: task.id,
        candidates,
        events: newEvents,
        notifications,
        runSummary,
        status: 'failed',
        errorMessage: error instanceof Error ? error.message : String(error),
        completedAt,
      });

      this.notificationService.broadcastRun({
        taskId: task.id,
        taskName: task.name,
        status: 'failed',
        errorMessage: error instanceof Error ? error.message : String(error),
        completedAt,
      });

      throw error;
    }
  }
}
