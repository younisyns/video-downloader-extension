/**
 * VideoGrab Pro – Native Messaging Utilities
 * Handles connection to the native host and message passing.
 */

import { NATIVE_HOST_NAME, MESSAGE_TYPES } from '../utils/constants.js';
import { Logger } from '../utils/logger.js';

const log = new Logger('Messaging');

let _port = null;
let _pendingCallbacks = new Map();
let _messageIdCounter = 0;
let _reconnectTimer   = null;
let _onProgressCb     = null;

/**
 * Register a callback that receives progress/status pushes from the native host.
 * @param {function} cb
 */
export function setProgressCallback(cb) {
  _onProgressCb = cb;
}

/**
 * Connect (or re-connect) to the native messaging host.
 * @returns {boolean} Whether connection succeeded.
 */
export function connectNativeHost() {
  if (_port) {
    try { _port.disconnect(); } catch { /* already disconnected */ }
    _port = null;
  }

  try {
    _port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    log.info('Connected to native host.');

    _port.onMessage.addListener(_handleIncoming);
    _port.onDisconnect.addListener(() => {
      const err = chrome.runtime.lastError;
      log.warn('Native host disconnected.', err ? err.message : '');
      _port = null;
      _rejectAllPending('Native host disconnected');
      _scheduleReconnect();
    });
    return true;
  } catch (e) {
    log.error('Could not connect to native host:', e.message);
    _port = null;
    return false;
  }
}

/** True if currently connected. */
export function isConnected() {
  return _port !== null;
}

/**
 * Send a message to the native host and await a response.
 * @param {string} type  - MESSAGE_TYPES constant
 * @param {object} payload
 * @param {number} [timeoutMs=30000]
 * @returns {Promise<object>}
 */
export function sendNativeMessage(type, payload = {}, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    if (!_port) {
      const connected = connectNativeHost();
      if (!connected) {
        return reject(new Error('Native host not available'));
      }
    }

    const id = String(++_messageIdCounter);
    const timer = setTimeout(() => {
      _pendingCallbacks.delete(id);
      reject(new Error(`Native message timeout (type=${type})`));
    }, timeoutMs);

    _pendingCallbacks.set(id, { resolve, reject, timer });

    try {
      _port.postMessage({ type, id, payload });
    } catch (e) {
      clearTimeout(timer);
      _pendingCallbacks.delete(id);
      reject(e);
    }
  });
}

/**
 * Post a message to the native host without waiting for a response.
 * Used for fire-and-forget commands like PAUSE/CANCEL.
 * @param {string} type
 * @param {object} payload
 */
export function postNativeMessage(type, payload = {}) {
  if (!_port) {
    connectNativeHost();
    if (!_port) { log.warn('Cannot post: no native connection'); return; }
  }
  const id = String(++_messageIdCounter);
  try {
    _port.postMessage({ type, id, payload });
  } catch (e) {
    log.error('postNativeMessage failed:', e.message);
  }
}

// ── Internal helpers ─────────────────────────────────────────────────────

function _handleIncoming(msg) {
  if (!msg || !msg.type) return;

  // Push notifications (progress, errors, etc.) – not keyed by id
  const pushTypes = [
    MESSAGE_TYPES.PROGRESS,
    MESSAGE_TYPES.DOWNLOAD_COMPLETE,
    MESSAGE_TYPES.DOWNLOAD_ERROR,
    MESSAGE_TYPES.ERROR,
  ];

  if (pushTypes.includes(msg.type)) {
    if (_onProgressCb) _onProgressCb(msg);
    return;
  }

  // Responses to pending requests
  const entry = msg.id ? _pendingCallbacks.get(msg.id) : null;
  if (entry) {
    clearTimeout(entry.timer);
    _pendingCallbacks.delete(msg.id);
    if (msg.success === false) {
      entry.reject(new Error(msg.error || 'Unknown native error'));
    } else {
      entry.resolve(msg);
    }
  }
}

function _rejectAllPending(reason) {
  for (const [id, entry] of _pendingCallbacks) {
    clearTimeout(entry.timer);
    entry.reject(new Error(reason));
  }
  _pendingCallbacks.clear();
}

function _scheduleReconnect(delayMs = 5000) {
  if (_reconnectTimer) return;
  _reconnectTimer = setTimeout(() => {
    _reconnectTimer = null;
    log.info('Attempting native host reconnect…');
    connectNativeHost();
  }, delayMs);
}
