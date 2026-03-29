/**
 * VideoGrab Pro – Popup Script
 * Handles UI interactions, messaging with background, and state management.
 */

const QUALITY_OPTIONS = [
  { value: 'best',  label: 'Best Quality' },
  { value: '1080p', label: '1080p HD' },
  { value: '720p',  label: '720p HD' },
  { value: '480p',  label: '480p' },
  { value: '360p',  label: '360p' },
  { value: 'audio', label: 'Audio Only (MP3)' },
];

const PLATFORM_BADGE_CLASS = {
  youtube:     'badge-youtube',
  vimeo:       'badge-vimeo',
  facebook:    'badge-facebook',
  instagram:   'badge-instagram',
  tiktok:      'badge-tiktok',
  twitch:      'badge-twitch',
  dailymotion: 'badge-dailymotion',
  generic:     'badge-generic',
};

// ── State ──────────────────────────────────────────────────────────────────
let detectedVideos  = [];
let activeDownloads = {};
let downloadHistory = [];
let cookiesContent  = null;
let nativeConnected = false;

// ── DOM Refs ───────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const els = {
  nativeStatus:   $('nativeStatus'),
  settingsBtn:    $('settingsBtn'),
  refreshBtn:     $('refreshBtn'),
  videoList:      $('videoList'),
  emptyDetected:  $('emptyDetected'),
  detectedBadge:  $('detectedBadge'),
  downloadList:   $('downloadList'),
  emptyDownloads: $('emptyDownloads'),
  downloadsBadge: $('downloadsBadge'),
  historyList:    $('historyList'),
  emptyHistory:   $('emptyHistory'),
  clearHistoryBtn:$('clearHistoryBtn'),
  cookiesFile:    $('cookiesFile'),
  cookiesStatus:  $('cookiesStatus'),
  statusText:     $('statusText'),
};

// ── Init ───────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  setupTabs();
  setupEventListeners();
  await loadHistory();
  await checkNativeConnection();
  await refreshDetectedVideos();
  await loadActiveDownloads();
  renderHistory();
});

// ── Tabs ───────────────────────────────────────────────────────────────────
function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

function switchTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tabId}`));
}

// ── Event Listeners ────────────────────────────────────────────────────────
function setupEventListeners() {
  els.settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());

  els.refreshBtn.addEventListener('click', async () => {
    els.refreshBtn.disabled = true;
    setStatus('Scanning for videos…');
    await refreshDetectedVideos();
    els.refreshBtn.disabled = false;
  });

  els.clearHistoryBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_HISTORY' });
    downloadHistory = [];
    renderHistory();
    setStatus('History cleared.');
  });

  els.cookiesFile.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    cookiesContent = text;
    await chrome.runtime.sendMessage({ type: 'UPDATE_COOKIES', payload: { cookies: text } });
    els.cookiesStatus.textContent = `✓ ${file.name}`;
    setStatus('Cookies uploaded.');
    e.target.value = '';
  });

  // Listen for messages from background (progress updates, etc.)
  chrome.runtime.onMessage.addListener(handleBackgroundMessage);
}

function handleBackgroundMessage(message) {
  if (!message || !message.type) return;

  switch (message.type) {
    case 'DOWNLOAD_PROGRESS':
      updateDownloadProgress(message.id, message.data);
      break;
    case 'DOWNLOAD_COMPLETE':
      onDownloadComplete(message.id, message.data);
      break;
    case 'DOWNLOAD_ERROR':
      onDownloadError(message.id, message.error);
      break;
    case 'NATIVE_STATUS':
      setNativeStatus(message.connected);
      break;
  }
}

// ── Native Host Connection ─────────────────────────────────────────────────
async function checkNativeConnection() {
  setNativeStatus('connecting');
  setStatus('Connecting to native host…');
  try {
    const resp = await sendToBackground({ type: 'PING' });
    setNativeStatus(resp && resp.success);
    setStatus(resp && resp.success ? 'Native host connected.' : 'Native host not found. See docs for setup.');
  } catch {
    setNativeStatus(false);
    setStatus('Native host unavailable. Downloads require installation.');
  }
}

function setNativeStatus(status) {
  const dot = els.nativeStatus.querySelector('.status-dot');
  dot.className = 'status-dot';
  if (status === true || status === 'connected') {
    dot.classList.add('connected');
    nativeConnected = true;
    els.nativeStatus.title = 'Native host connected';
  } else if (status === 'connecting') {
    dot.classList.add('connecting');
    nativeConnected = false;
    els.nativeStatus.title = 'Connecting…';
  } else {
    dot.classList.add('disconnected');
    nativeConnected = false;
    els.nativeStatus.title = 'Native host disconnected';
  }
}

// ── Video Detection ────────────────────────────────────────────────────────
async function refreshDetectedVideos() {
  detectedVideos = [];
  renderVideoList();

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tabs[0]) { setStatus('No active tab found.'); return; }

  const tab = tabs[0];
  if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
    setStatus('Cannot detect videos on this page.');
    return;
  }

  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'GET_VIDEOS' });
    if (response && Array.isArray(response.videos)) {
      detectedVideos = response.videos;
    }
  } catch {
    // Content script may not be injected yet; try scripting API
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['src/content/content-script.js'],
      });
      const response = await chrome.tabs.sendMessage(tab.id, { type: 'GET_VIDEOS' });
      if (response && Array.isArray(response.videos)) {
        detectedVideos = response.videos;
      }
    } catch { /* page may block injection */ }
  }

  renderVideoList();
  setStatus(detectedVideos.length
    ? `Found ${detectedVideos.length} video${detectedVideos.length > 1 ? 's' : ''}.`
    : 'No videos detected on this page.');
}

// ── Render Video List ──────────────────────────────────────────────────────
function renderVideoList() {
  els.detectedBadge.textContent = detectedVideos.length;

  if (detectedVideos.length === 0) {
    els.videoList.innerHTML = '';
    els.emptyDetected.classList.remove('hidden');
    return;
  }
  els.emptyDetected.classList.add('hidden');

  els.videoList.innerHTML = '';
  detectedVideos.forEach(video => {
    const card = buildVideoCard(video);
    els.videoList.appendChild(card);
  });
}

function buildVideoCard(video) {
  const card = document.createElement('div');
  card.className = 'video-card';
  card.dataset.id = video.id;

  const platform = (video.platform || 'generic').toLowerCase();
  const badgeClass = PLATFORM_BADGE_CLASS[platform] || 'badge-generic';
  const platformLabel = platform.charAt(0).toUpperCase() + platform.slice(1);

  const durationHtml = video.duration
    ? `<span class="badge badge-duration">${formatDuration(video.duration)}</span>`
    : '';
  const playlistHtml = video.isPlaylist
    ? `<span class="badge badge-playlist">Playlist</span>`
    : '';

  const thumbHtml = video.thumbnail
    ? `<img src="${escapeAttr(video.thumbnail)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">`
    : '';

  const qualityOpts = QUALITY_OPTIONS.map(q =>
    `<option value="${q.value}">${q.label}</option>`
  ).join('');

  card.innerHTML = `
    <div class="card-top">
      <div class="card-thumb">
        ${thumbHtml}
        <div class="thumb-placeholder" ${video.thumbnail ? 'style="display:none"' : ''}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
        </div>
      </div>
      <div class="card-meta">
        <div class="card-title" title="${escapeAttr(video.title || 'Unknown Title')}">${escape(video.title || 'Unknown Title')}</div>
        <div class="card-badges">
          <span class="badge ${badgeClass}">${platformLabel}</span>
          ${durationHtml}
          ${playlistHtml}
        </div>
        <div class="card-info">${video.pageUrl ? truncateUrl(video.pageUrl) : ''}</div>
      </div>
    </div>
    <div class="card-bottom">
      <select class="quality-select" data-video-id="${escapeAttr(video.id)}">
        ${qualityOpts}
      </select>
      <button class="btn-download" data-video-id="${escapeAttr(video.id)}">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        Download
      </button>
    </div>
  `;

  card.querySelector('.btn-download').addEventListener('click', () => startDownload(video, card));
  return card;
}

// ── Start Download ─────────────────────────────────────────────────────────
async function startDownload(video, card) {
  const btn = card.querySelector('.btn-download');
  const qualitySelect = card.querySelector('.quality-select');
  const quality = qualitySelect ? qualitySelect.value : 'best';

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Starting…';

  try {
    const response = await sendToBackground({
      type: 'START_DOWNLOAD',
      payload: {
        id:      video.id,
        url:     video.url,
        title:   video.title,
        quality,
        cookies: cookiesContent,
      },
    });

    if (response && response.success) {
      setStatus(`Download started: ${truncate(video.title, 40)}`);
      switchTab('downloads');
      activeDownloads[video.id] = {
        id:       video.id,
        title:    video.title,
        status:   'queued',
        progress: 0,
      };
      renderDownloads();
    } else {
      btn.disabled = false;
      btn.innerHTML = '⚠ Retry';
      setStatus(`Failed to start: ${response && response.error ? response.error : 'Unknown error'}`);
    }
  } catch (err) {
    btn.disabled = false;
    btn.innerHTML = '⚠ Retry';
    setStatus(`Error: ${err.message}`);
  }
}

// ── Active Downloads ───────────────────────────────────────────────────────
async function loadActiveDownloads() {
  try {
    const resp = await sendToBackground({ type: 'GET_DOWNLOADS' });
    if (resp && resp.downloads) {
      activeDownloads = resp.downloads;
      renderDownloads();
    }
  } catch { /* no active downloads */ }
}

function renderDownloads() {
  const entries = Object.values(activeDownloads);
  els.downloadsBadge.textContent = entries.length;

  if (entries.length === 0) {
    els.downloadList.innerHTML = '';
    els.emptyDownloads.classList.remove('hidden');
    return;
  }
  els.emptyDownloads.classList.add('hidden');

  entries.forEach(dl => {
    let item = els.downloadList.querySelector(`[data-dl-id="${dl.id}"]`);
    if (!item) {
      item = buildDownloadItem(dl);
      els.downloadList.appendChild(item);
    } else {
      updateDownloadItemEl(item, dl);
    }
  });

  // Remove items no longer active
  els.downloadList.querySelectorAll('[data-dl-id]').forEach(el => {
    if (!activeDownloads[el.dataset.dlId]) el.remove();
  });
}

function buildDownloadItem(dl) {
  const item = document.createElement('div');
  item.className = 'download-item';
  item.dataset.dlId = dl.id;
  item.innerHTML = buildDownloadItemHTML(dl);
  attachDownloadControls(item, dl.id);
  return item;
}

function buildDownloadItemHTML(dl) {
  const progress = dl.progress || 0;
  const statusClass = `status-${dl.status || 'queued'}`;
  const statusLabel = (dl.status || 'queued').charAt(0).toUpperCase() + (dl.status || 'queued').slice(1);
  const speed = dl.speed || '—';
  const eta   = dl.eta   || '—';
  const isPaused = dl.status === 'paused';

  return `
    <div class="dl-header">
      <div class="dl-title">${escape(dl.title || dl.url || 'Download')}</div>
      <span class="dl-status ${statusClass}">${statusLabel}</span>
    </div>
    <div class="progress-bar-wrap">
      <div class="progress-bar-fill" style="width:${progress}%"></div>
    </div>
    <div class="dl-stats">
      <span>${progress.toFixed(1)}%</span>
      <span>${speed}</span>
      <span>ETA: ${eta}</span>
    </div>
    <div class="dl-controls">
      <button class="btn-ctrl btn-pause-resume">${isPaused ? 'Resume' : 'Pause'}</button>
      <button class="btn-ctrl btn-cancel">Cancel</button>
    </div>
  `;
}

function updateDownloadItemEl(item, dl) {
  item.innerHTML = buildDownloadItemHTML(dl);
  attachDownloadControls(item, dl.id);
}

function attachDownloadControls(item, dlId) {
  item.querySelector('.btn-pause-resume').addEventListener('click', async () => {
    const dl = activeDownloads[dlId];
    if (!dl) return;
    const msgType = dl.status === 'paused' ? 'RESUME_DOWNLOAD' : 'PAUSE_DOWNLOAD';
    await sendToBackground({ type: msgType, payload: { downloadId: dlId } });
  });

  item.querySelector('.btn-cancel').addEventListener('click', async () => {
    await sendToBackground({ type: 'CANCEL_DOWNLOAD', payload: { downloadId: dlId } });
    delete activeDownloads[dlId];
    renderDownloads();
    setStatus('Download cancelled.');
  });
}

function updateDownloadProgress(id, data) {
  if (!activeDownloads[id]) {
    activeDownloads[id] = { id, title: id, status: 'downloading', progress: 0 };
  }
  const dl = activeDownloads[id];

  if (data.status === 'downloading') {
    const pctStr = typeof data.percent === 'string' ? data.percent.replace('%', '') : '0';
    dl.progress = parseFloat(pctStr) || 0;
    dl.speed  = data.speed || '—';
    dl.eta    = data.eta   || '—';
    dl.status = 'downloading';
  } else if (data.status === 'paused') {
    dl.status = 'paused';
  }
  renderDownloads();
}

function onDownloadComplete(id, data) {
  const dl = activeDownloads[id];
  if (dl) {
    downloadHistory.unshift({
      id,
      title:    data && data.title ? data.title : (dl.title || id),
      status:   'completed',
      completedAt: new Date().toISOString(),
    });
    delete activeDownloads[id];
    chrome.storage.local.set({ downloadHistory });
    renderDownloads();
    renderHistory();
    setStatus(`Download complete: ${truncate(dl.title || id, 40)}`);
  }
}

function onDownloadError(id, error) {
  const dl = activeDownloads[id];
  if (dl) {
    downloadHistory.unshift({
      id,
      title:    dl.title || id,
      status:   'error',
      error,
      completedAt: new Date().toISOString(),
    });
    delete activeDownloads[id];
    chrome.storage.local.set({ downloadHistory });
    renderDownloads();
    renderHistory();
    setStatus(`Download failed: ${truncate(error || 'Unknown error', 60)}`);
  }
}

// ── History ────────────────────────────────────────────────────────────────
async function loadHistory() {
  const data = await chrome.storage.local.get('downloadHistory');
  downloadHistory = Array.isArray(data.downloadHistory) ? data.downloadHistory : [];
}

function renderHistory() {
  if (downloadHistory.length === 0) {
    els.historyList.innerHTML = '';
    els.emptyHistory.classList.remove('hidden');
    return;
  }
  els.emptyHistory.classList.add('hidden');
  els.historyList.innerHTML = '';

  downloadHistory.slice(0, 50).forEach(item => {
    const el = document.createElement('div');
    el.className = `history-item${item.status === 'error' ? ' history-error' : ''}`;
    const iconPath = item.status === 'error'
      ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'
      : '<polyline points="20 6 9 17 4 12"/>';
    const date = item.completedAt ? new Date(item.completedAt).toLocaleString() : '';
    el.innerHTML = `
      <div class="history-icon">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${iconPath}</svg>
      </div>
      <div class="history-info">
        <div class="history-title" title="${escapeAttr(item.title || '')}">${escape(item.title || 'Unknown')}</div>
        <div class="history-meta">${item.status === 'error' ? `Error: ${escape(item.error || 'Unknown')}` : date}</div>
      </div>
    `;
    els.historyList.appendChild(el);
  });
}

// ── Helpers ────────────────────────────────────────────────────────────────
function sendToBackground(message) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, response => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response);
        }
      });
    } catch (e) {
      reject(e);
    }
  });
}

function setStatus(text) {
  els.statusText.textContent = text;
}

function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  return `${m}:${String(s).padStart(2,'0')}`;
}

function truncate(str, maxLen) {
  if (!str) return '';
  return str.length > maxLen ? str.slice(0, maxLen) + '…' : str;
}

function truncateUrl(url) {
  try {
    const u = new URL(url);
    return truncate(u.hostname + u.pathname, 45);
  } catch { return truncate(url, 45); }
}

function escape(str) {
  if (!str) return '';
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function escapeAttr(str) {
  if (!str) return '';
  return str.replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
