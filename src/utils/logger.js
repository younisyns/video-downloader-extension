/**
 * VideoGrab Pro – Logger
 */

const LEVELS = { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3 };
const MAX_LOG_BUFFER = 500;

/** In-memory ring buffer for recent log entries. */
const _buffer = [];

function _store(level, prefix, args) {
  _buffer.push({
    level,
    prefix,
    message: args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '),
    ts: new Date().toISOString(),
  });
  if (_buffer.length > MAX_LOG_BUFFER) _buffer.shift();
}

export class Logger {
  /**
   * @param {string} module  Sub-module name shown in brackets, e.g. 'Background'
   * @param {keyof LEVELS} [minLevel='DEBUG']
   */
  constructor(module, minLevel = 'DEBUG') {
    this._prefix   = `[VideoGrab Pro · ${module}]`;
    this._minLevel = LEVELS[minLevel] ?? 0;
  }

  debug(...args) {
    if (this._minLevel > LEVELS.DEBUG) return;
    _store('DEBUG', this._prefix, args);
    console.debug(this._prefix, ...args);
  }

  info(...args) {
    if (this._minLevel > LEVELS.INFO) return;
    _store('INFO', this._prefix, args);
    console.info(this._prefix, ...args);
  }

  warn(...args) {
    if (this._minLevel > LEVELS.WARN) return;
    _store('WARN', this._prefix, args);
    console.warn(this._prefix, ...args);
  }

  error(...args) {
    if (this._minLevel > LEVELS.ERROR) return;
    _store('ERROR', this._prefix, args);
    console.error(this._prefix, ...args);
  }
}

/**
 * Returns a copy of the recent log buffer (newest last).
 * @returns {Array<{level:string, prefix:string, message:string, ts:string}>}
 */
export function getRecentLogs() {
  return [..._buffer];
}

/**
 * Clear the in-memory log buffer.
 */
export function clearLogs() {
  _buffer.length = 0;
}
