/**
 * VideoGrab Pro – Options Page Script
 */

const DEFAULT_SETTINGS = {
  downloadDirectory:  '',
  maxConcurrentDl:    3,
  defaultQuality:     'best',
  showFloatingButton: false,
  theme:              'dark',
};

// ── DOM refs ────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const els = {
  downloadDir:     $('downloadDir'),
  maxConcurrent:   $('maxConcurrent'),
  defaultQuality:  $('defaultQuality'),
  showFloatingBtn: $('showFloatingBtn'),
  cookieDropZone:  $('cookieDropZone'),
  cookiesInput:    $('cookiesInput'),
  cookieInfo:      $('cookieInfo'),
  cookieDropLabel: $('cookieDropLabel'),
  clearCookiesBtn: $('clearCookiesBtn'),
  nativeStatusDot: $('nativeStatusDot'),
  nativeStatusText:$('nativeStatusText'),
  checkNativeBtn:  $('checkNativeBtn'),
  reinstallHint:   $('reinstallHint'),
  installInstructions: $('installInstructions'),
  logOutput:       $('logOutput'),
  copyLogsBtn:     $('copyLogsBtn'),
  clearLogsBtn:    $('clearLogsBtn'),
  saveBtn:         $('saveBtn'),
  resetBtn:        $('resetBtn'),
  saveMsg:         $('saveMsg'),
};

// ── Init ────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  setupEventListeners();
  await checkNativeHost();
  loadLogs();
});

// ── Load / Save settings ────────────────────────────────────────────────────
async function loadSettings() {
  const data = await chrome.storage.local.get(['settings', 'cookiesContent']);
  const s = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };

  els.downloadDir.value    = s.downloadDirectory || '';
  els.maxConcurrent.value  = String(s.maxConcurrentDl);
  els.defaultQuality.value = s.defaultQuality;
  els.showFloatingBtn.checked = Boolean(s.showFloatingButton);

  document.querySelectorAll('input[name="theme"]').forEach(r => {
    r.checked = r.value === s.theme;
  });

  if (data.cookiesContent) {
    els.cookieInfo.textContent = '✓ Cookies loaded';
  }
}

async function saveSettings() {
  const theme = document.querySelector('input[name="theme"]:checked')?.value || 'dark';

  const settings = {
    downloadDirectory:  els.downloadDir.value.trim() || null,
    maxConcurrentDl:    parseInt(els.maxConcurrent.value, 10) || 3,
    defaultQuality:     els.defaultQuality.value,
    showFloatingButton: els.showFloatingBtn.checked,
    theme,
  };

  await chrome.storage.local.set({ settings });
  // Notify background
  await chrome.runtime.sendMessage({ type: 'APPLY_SETTINGS', payload: { settings } }).catch(() => {});
  showSaveMsg();
}

function showSaveMsg() {
  els.saveMsg.classList.remove('hidden');
  setTimeout(() => els.saveMsg.classList.add('hidden'), 2000);
}

// ── Event Listeners ─────────────────────────────────────────────────────────
function setupEventListeners() {
  els.saveBtn.addEventListener('click', saveSettings);

  els.resetBtn.addEventListener('click', async () => {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
    await loadSettings();
    showSaveMsg();
  });

  // Cookies upload
  els.cookieDropZone.addEventListener('click', e => {
    if (e.target.tagName !== 'LABEL') els.cookiesInput.click();
  });
  els.cookiesInput.addEventListener('change', e => {
    const f = e.target.files[0];
    if (f) readAndStoreCookies(f);
    e.target.value = '';
  });

  // Drag-and-drop cookies
  els.cookieDropZone.addEventListener('dragover', e => {
    e.preventDefault();
    els.cookieDropZone.classList.add('drag-over');
  });
  els.cookieDropZone.addEventListener('dragleave', () => els.cookieDropZone.classList.remove('drag-over'));
  els.cookieDropZone.addEventListener('drop', e => {
    e.preventDefault();
    els.cookieDropZone.classList.remove('drag-over');
    const f = e.dataTransfer.files[0];
    if (f) readAndStoreCookies(f);
  });

  els.clearCookiesBtn.addEventListener('click', async () => {
    await chrome.storage.local.remove('cookiesContent');
    await chrome.runtime.sendMessage({ type: 'UPDATE_COOKIES', payload: { cookies: null } }).catch(() => {});
    els.cookieInfo.textContent = '';
    els.cookieDropLabel.innerHTML = 'Drop cookies.txt here or <label class="link-btn" for="cookiesInput">browse</label>';
  });

  els.checkNativeBtn.addEventListener('click', checkNativeHost);

  els.reinstallHint.addEventListener('click', () => {
    els.installInstructions.classList.toggle('hidden');
  });

  els.copyLogsBtn.addEventListener('click', () => {
    const text = els.logOutput.textContent;
    navigator.clipboard.writeText(text).catch(() => {});
  });

  els.clearLogsBtn.addEventListener('click', () => {
    els.logOutput.textContent = '';
    chrome.storage.local.remove('debugLogs').catch(() => {});
  });
}

async function readAndStoreCookies(file) {
  const text = await file.text();
  await chrome.storage.local.set({ cookiesContent: text });
  await chrome.runtime.sendMessage({ type: 'UPDATE_COOKIES', payload: { cookies: text } }).catch(() => {});
  els.cookieInfo.textContent = `✓ ${file.name} loaded`;
}

// ── Native host check ───────────────────────────────────────────────────────
async function checkNativeHost() {
  setNativeStatus('connecting', 'Checking connection…');
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'PING' });
    if (resp && resp.success) {
      setNativeStatus('connected', 'Native host is connected and ready.');
    } else {
      setNativeStatus('disconnected', 'Native host not found. Run install.sh to set it up.');
    }
  } catch {
    setNativeStatus('disconnected', 'Native host not available.');
  }
}

function setNativeStatus(state, text) {
  els.nativeStatusDot.className = `status-dot ${state}`;
  els.nativeStatusText.textContent = text;
}

// ── Debug logs ──────────────────────────────────────────────────────────────
function loadLogs() {
  chrome.storage.local.get('debugLogs', data => {
    const logs = Array.isArray(data.debugLogs) ? data.debugLogs : [];
    els.logOutput.textContent = logs.length
      ? logs.map(l => `[${l.ts}] ${l.level} ${l.prefix}: ${l.message}`).join('\n')
      : 'No debug logs.';
  });
}
