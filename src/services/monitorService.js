import { createLogger } from './logger.js';

const log = createLogger('monitor');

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
  constructor({ config, store, collectors, aiService, notificationService, queryExpansionService }) {
    this.config = config;
    this.store = store;
    this.collectors = collectors;
    this.aiService = aiService;
    this.notificationService = notificationService;
    this.queryExpansionService = queryExpansionService;
  }

  async runTask(taskId, options = {}) {
    const task = typeof taskId === 'string' ? await this.store.getTask(taskId) : taskId;

    if (!task) {
      throw new Error('Task not found.');
    }

    log.info(`Task started: "${task.name}" [${task.id}]`, { query: task.query, sources: task.sources, manual: Boolean(options.manual) });

    const startedAt = new Date().toISOString();
    let candidates = [];
    let newEvents = [];
    let notifications = [];

    try {
      // Query expansion: enrich the task with expanded variants
      if (this.queryExpansionService) {
        const variants = await this.queryExpansionService.expand(task.query);
        task.expandedVariants = variants;
        task.expandedQuery = this.queryExpansionService.buildSearchQuery(variants);
        log.info(`Query expanded: "${task.query}" → ${variants.length} variants`);
      }

      const collectStart = Date.now();
      const rawCandidates = await this.collectors.collect(task);
      log.info(`Sources collected ${rawCandidates.length} raw candidates in ${Date.now() - collectStart}ms`);

      // Stage 1: Basic filtering — dedup + freshness (wide net, before AI)
      candidates = dedupeCandidates(rawCandidates).filter((c) =>
        isWithinFreshnessWindow(c, this.config.freshnessDays),
      );
      log.info(`After dedup + freshness filter: ${candidates.length} candidates`);
      const existingEvents = await this.store.getEventsForTask(task.id);

      // Broadcast scan progress: collection done, AI evaluation starting
      this.notificationService.sseHub.broadcast('task-progress', {
        taskId: task.id,
        taskName: task.name,
        phase: 'evaluating',
        candidateCount: candidates.length,
        evaluatedCount: 0,
        hotspotCount: 0,
      });

      // Stage 2: Parallel AI evaluation with concurrency limit
      const AI_CONCURRENCY = 5;
      let evaluatedCount = 0;

      const evaluateOne = async (candidate) => {
        const evalStart = Date.now();
        try {
          const evaluation = await this.aiService.evaluateCandidate(task, candidate);
          candidate.evaluation = evaluation;
          log.debug(`AI eval [${++evaluatedCount}/${candidates.length}] ${(Date.now() - evalStart)}ms "${candidate.title?.slice(0, 60)}" → relevant=${evaluation.relevant}, confidence=${evaluation.confidence}`);
        } catch (error) {
          evaluatedCount++;
          log.warn(`AI eval failed for "${candidate.title?.slice(0, 60)}": ${error.message}`);
          candidate.evaluation = { relevant: false, confidence: 0, relevanceScore: 0 };
        }

        // Broadcast progress after every evaluation
        this.notificationService.sseHub.broadcast('task-progress', {
          taskId: task.id,
          taskName: task.name,
          phase: 'evaluating',
          candidateCount: candidates.length,
          evaluatedCount,
          hotspotCount: newEvents.length,
        });

        // If candidate passed AI check, create event immediately
        const evaluation = candidate.evaluation;
        if (!evaluation.relevant || evaluation.confidence < this.config.minAiConfidence) {
          return;
        }

        const fingerprint = normalizeText(evaluation.headline || candidate.title).slice(0, 220);
        if (!isFresh(existingEvents, fingerprint, candidate.url)) {
          return;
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
          contentSnippet: candidate.contentSnippet || null,
          publishedAt: candidate.publishedAt,
          detectedAt: new Date().toISOString(),
          likeCount: candidate.likeCount || 0,
          retweetCount: candidate.retweetCount || 0,
          viewCount: candidate.viewCount || 0,
          commentCount: candidate.commentCount || 0,
        };

        existingEvents.push(event);
        newEvents.push(event);
        log.info(`Hotspot found: "${event.title}" (confidence=${event.confidence}, source=${event.source})`);

        // Send notification immediately so frontend gets real-time updates
        try {
          const eventNotifications = await this.notificationService.sendHotspot(task, event);
          notifications.push(...eventNotifications);
        } catch (notifError) {
          log.warn(`Notification failed for event "${event.title}": ${notifError.message}`);
        }
      };

      // Run with concurrency limit
      const queue = [...candidates];
      const workers = Array.from({ length: Math.min(AI_CONCURRENCY, queue.length) }, async () => {
        while (queue.length > 0) {
          const candidate = queue.shift();
          await evaluateOne(candidate);
        }
      });
      await Promise.all(workers);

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

      log.info(`Task completed: "${task.name}" — ${newEvents.length} hotspots from ${candidates.length} candidates in ${Date.now() - new Date(startedAt).getTime()}ms`);

      return {
        task,
        candidates,
        events: newEvents,
        notifications,
        runSummary,
      };
    } catch (error) {
      log.error(`Task failed: "${task.name}" — ${error.message}`, { stack: error.stack });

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
