/**
 * VideoGrab Pro – Background Service Worker
 * Orchestrates download queue, native host communication, and popup messaging.
 */

import { MESSAGE_TYPES, MAX_CONCURRENT_DOWNLOADS } from '../utils/constants.js';
import { Logger } from '../utils/logger.js';
import {
  connectNativeHost,
  isConnected,
  sendNativeMessage,
  postNativeMessage,
  setProgressCallback,
} from './messaging.js';

const log = new Logger('Background');

// ── Download state ───────────────────────────────────────────────────────
/** @type {Map<string, DownloadState>} */
const downloads = new Map();

/** @type {Array<QueueItem>} */
const queue = [];

let activeConcurrent = 0;

// ── Init ─────────────────────────────────────────────────────────────────
(async function init() {
  log.info('Service worker started.');
  setProgressCallback(onNativePush);
  connectNativeHost();

  // Restore settings
  const data = await chrome.storage.local.get(['cookiesContent', 'settings']);
  if (data.settings) applySettings(data.settings);
})();

// ── Message router ───────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then(result => sendResponse(result))
    .catch(err   => sendResponse({ success: false, error: err.message }));
  return true; // keep channel open
});

async function handleMessage(message) {
  if (!message || !message.type) return { success: false, error: 'No message type' };

  switch (message.type) {
    case 'PING':
      return await pingNativeHost();

    case MESSAGE_TYPES.START_DOWNLOAD:
      return await enqueueDownload(message.payload);

    case MESSAGE_TYPES.PAUSE_DOWNLOAD:
      return pauseDownload(message.payload.downloadId);

    case MESSAGE_TYPES.RESUME_DOWNLOAD:
      return resumeDownload(message.payload.downloadId);

    case MESSAGE_TYPES.CANCEL_DOWNLOAD:
      return cancelDownload(message.payload.downloadId);

    case MESSAGE_TYPES.GET_DOWNLOADS:
      return { success: true, downloads: Object.fromEntries(downloads) };

    case MESSAGE_TYPES.CLEAR_HISTORY:
      await chrome.storage.local.remove('downloadHistory');
      return { success: true };

    case MESSAGE_TYPES.UPDATE_COOKIES:
      await chrome.storage.local.set({ cookiesContent: message.payload.cookies });
      if (isConnected()) {
        postNativeMessage(MESSAGE_TYPES.UPDATE_COOKIES, { cookies: message.payload.cookies });
      }
      return { success: true };

    default:
      log.warn('Unknown message type:', message.type);
      return { success: false, error: `Unknown type: ${message.type}` };
  }
}

// ── Ping ─────────────────────────────────────────────────────────────────
async function pingNativeHost() {
  try {
    if (!isConnected()) connectNativeHost();
    const resp = await sendNativeMessage('PING', {}, 5000);
    return { success: resp && resp.type === 'PONG' };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ── Download queue ───────────────────────────────────────────────────────
async function enqueueDownload(payload) {
  const { id, url, title, quality, cookies } = payload;

  if (downloads.has(id)) {
    return { success: false, error: 'Download already in progress' };
  }

  const storedData = await chrome.storage.local.get(['cookiesContent', 'settings']);
  const cookiesToUse = cookies || storedData.cookiesContent || null;
  const settings = storedData.settings || {};
  const outputDir = settings.downloadDirectory || null;

  const state = {
    id,
    url,
    title: title || url,
    quality:    quality || 'best',
    status:     'queued',
    progress:   0,
    speed:      '—',
    eta:        '—',
    outputPath: null,
    cookies:    cookiesToUse,
    outputDir,
  };
  downloads.set(id, state);
  broadcastToPopup({ type: 'DOWNLOAD_PROGRESS', id, data: { status: 'queued', percent: '0%' } });

  queue.push({ id, url, quality: quality || 'best', cookies: cookiesToUse, outputDir });
  processQueue();

  return { success: true, downloadId: id };
}

function processQueue() {
  const maxConcurrent = MAX_CONCURRENT_DOWNLOADS;

  while (queue.length > 0 && activeConcurrent < maxConcurrent) {
    const item = queue.shift();
    activeConcurrent++;
    startNativeDownload(item);
  }
}

async function startNativeDownload(item) {
  const { id, url, quality, cookies, outputDir } = item;
  const state = downloads.get(id);
  if (!state) { activeConcurrent--; processQueue(); return; }

  state.status = 'downloading';

  if (!isConnected()) {
    const ok = connectNativeHost();
    if (!ok) {
      state.status = 'error';
      const err = 'Native host not connected. Please run install.sh first.';
      await finalizeDownload(id, false, null, err);
      activeConcurrent--;
      processQueue();
      return;
    }
  }

  try {
    const resp = await sendNativeMessage(
      MESSAGE_TYPES.START_DOWNLOAD,
      { url, quality, outputDir, cookies },
      0  // no timeout – download can take a long time; progress comes via push
    );

    if (resp && resp.type === MESSAGE_TYPES.DOWNLOAD_COMPLETE) {
      await finalizeDownload(id, true, resp.data, null);
    } else {
      await finalizeDownload(id, false, null, (resp && resp.error) || 'Unknown error');
    }
  } catch (e) {
    await finalizeDownload(id, false, null, e.message);
  }

  activeConcurrent--;
  processQueue();
}

async function finalizeDownload(id, success, data, error) {
  const state = downloads.get(id);
  if (!state) return;

  const histEntry = {
    id,
    title:       (data && data.title) || state.title,
    status:      success ? 'completed' : 'error',
    error:       error || null,
    completedAt: new Date().toISOString(),
  };

  const stored = await chrome.storage.local.get('downloadHistory');
  const history = Array.isArray(stored.downloadHistory) ? stored.downloadHistory : [];
  history.unshift(histEntry);
  await chrome.storage.local.set({ downloadHistory: history.slice(0, 200) });

  downloads.delete(id);

  if (success) {
    broadcastToPopup({ type: MESSAGE_TYPES.DOWNLOAD_COMPLETE, id, data });
  } else {
    broadcastToPopup({ type: MESSAGE_TYPES.DOWNLOAD_ERROR, id, error });
  }
}

// ── Pause / Resume / Cancel ──────────────────────────────────────────────
function pauseDownload(downloadId) {
  const state = downloads.get(downloadId);
  if (!state) return { success: false, error: 'Download not found' };
  state.status = 'paused';
  postNativeMessage(MESSAGE_TYPES.PAUSE_DOWNLOAD, { downloadId });
  broadcastToPopup({ type: 'DOWNLOAD_PROGRESS', id: downloadId, data: { status: 'paused', percent: `${state.progress}%` } });
  return { success: true };
}

function resumeDownload(downloadId) {
  const state = downloads.get(downloadId);
  if (!state) return { success: false, error: 'Download not found' };
  state.status = 'downloading';
  postNativeMessage(MESSAGE_TYPES.RESUME_DOWNLOAD, { downloadId });
  broadcastToPopup({ type: 'DOWNLOAD_PROGRESS', id: downloadId, data: { status: 'downloading', percent: `${state.progress}%` } });
  return { success: true };
}

function cancelDownload(downloadId) {
  downloads.delete(downloadId);
  postNativeMessage(MESSAGE_TYPES.CANCEL_DOWNLOAD, { downloadId });
  // Remove from queue if still pending
  const idx = queue.findIndex(q => q.id === downloadId);
  if (idx !== -1) queue.splice(idx, 1);
  return { success: true };
}

// ── Native host push handler ─────────────────────────────────────────────
function onNativePush(msg) {
  if (!msg) return;

  switch (msg.type) {
    case MESSAGE_TYPES.PROGRESS: {
      const state = downloads.get(msg.id);
      if (state && msg.data) {
        const pctStr = typeof msg.data.percent === 'string' ? msg.data.percent.replace('%','') : '0';
        state.progress = parseFloat(pctStr) || 0;
        state.speed    = msg.data.speed || '—';
        state.eta      = msg.data.eta   || '—';
        state.status   = msg.data.status === 'finished' ? 'finishing' : 'downloading';
      }
      broadcastToPopup({ type: 'DOWNLOAD_PROGRESS', id: msg.id, data: msg.data });
      break;
    }
    case MESSAGE_TYPES.DOWNLOAD_COMPLETE:
      finalizeDownload(msg.id, true, msg.data, null);
      break;
    case MESSAGE_TYPES.DOWNLOAD_ERROR:
      finalizeDownload(msg.id, false, null, msg.error);
      break;
  }
}

// ── Popup broadcast ──────────────────────────────────────────────────────
function broadcastToPopup(message) {
  chrome.runtime.sendMessage(message).catch(() => {
    // Popup may be closed – ignore
  });
}

// ── Settings ─────────────────────────────────────────────────────────────
function applySettings(settings) {
  // Future: apply max concurrent, theme, etc.
  log.info('Settings applied:', JSON.stringify(settings));
}
