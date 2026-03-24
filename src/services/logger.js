const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const currentLevel = LEVELS[process.env.LOG_LEVEL?.toLowerCase()] ?? LEVELS.info;

function ts() {
  return new Date().toISOString();
}

function fmt(level, tag, message, meta) {
  const base = `[${ts()}] ${level.toUpperCase().padEnd(5)} [${tag}] ${message}`;
  if (meta !== undefined) {
    const serialized = typeof meta === 'string' ? meta : JSON.stringify(meta, null, 0);
    return `${base} ${serialized}`;
  }
  return base;
}

export function createLogger(tag) {
  return {
    debug(message, meta) {
      if (currentLevel <= LEVELS.debug) console.debug(fmt('debug', tag, message, meta));
    },
    info(message, meta) {
      if (currentLevel <= LEVELS.info) console.log(fmt('info', tag, message, meta));
    },
    warn(message, meta) {
      if (currentLevel <= LEVELS.warn) console.warn(fmt('warn', tag, message, meta));
    },
    error(message, meta) {
      if (currentLevel <= LEVELS.error) console.error(fmt('error', tag, message, meta));
    },
  };
}
