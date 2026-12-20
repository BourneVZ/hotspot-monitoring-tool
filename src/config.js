import path from 'node:path';

export function normalizeUniApiBaseUrl(input) {
  const fallback = 'https://api.uniapi.io/v1';

  if (!input) {
    return fallback;
  }

  try {
    const url = new URL(input);
    const pathname = url.pathname.replace(/\/+$/, '');

    if (!pathname || pathname === '/') {
      url.pathname = '/v1';
      return url.toString().replace(/\/$/, '');
    }

    if (!pathname.endsWith('/v1')) {
      url.pathname = `${pathname}/v1`;
    }

    return url.toString().replace(/\/$/, '');
  } catch {
    return input.replace(/\/+$/, '').endsWith('/v1') ? input.replace(/\/+$/, '') : `${input.replace(/\/+$/, '')}/v1`;
  }
}

export function loadConfig() {
  return {
    port: Number(process.env.PORT || 3000),
    dataFile: process.env.DATA_FILE || path.join(process.cwd(), 'data', 'app.json'),
    uniApiKey: process.env.UNIAPI_API_KEY || '',
    uniApiBaseUrl: normalizeUniApiBaseUrl(process.env.UNIAPI_BASE_URL || 'https://api.uniapi.io'),
    uniApiModel: process.env.UNIAPI_MODEL || 'deepseek-v3.2',
    twitterApiKey: process.env.TWITTERAPI_IO_API_KEY || '',
    blipbirdKey: process.env.HOTPULSE_BLIPBIRD_KEY?.trim() || '',
    braveApiKey: process.env.BRAVE_API_KEY || '',
    webhookTimeoutMs: Number(process.env.WEBHOOK_TIMEOUT_MS || 8000),
    requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 12000),
    maxCandidatesPerSource: Number(process.env.MAX_CANDIDATES_PER_SOURCE || 5),
    minAiConfidence: Number(process.env.MIN_AI_CONFIDENCE || 0.65),
    defaultIntervalMinutes: Number(process.env.DEFAULT_INTERVAL_MINUTES || 20),
    scheduleTick: process.env.SCHEDULE_TICK || '* * * * *',
    freshnessDays: Number(process.env.FRESHNESS_DAYS || 7),
    userAgent:
      process.env.MONITOR_USER_AGENT ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0 Safari/537.36 HotspotMonitoringTool/1.0',
  };
}
