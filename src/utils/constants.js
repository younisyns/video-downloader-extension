/**
 * VideoGrab Pro – Shared Constants
 */

export const NATIVE_HOST_NAME = 'com.videograb.native_host';

export const MAX_CONCURRENT_DOWNLOADS = 3;

export const PLATFORMS = {
  YOUTUBE:     'youtube',
  VIMEO:       'vimeo',
  FACEBOOK:    'facebook',
  INSTAGRAM:   'instagram',
  TIKTOK:      'tiktok',
  TWITCH:      'twitch',
  DAILYMOTION: 'dailymotion',
  GENERIC:     'generic',
};

export const QUALITY_OPTIONS = [
  { value: 'best',  label: 'Best Quality' },
  { value: '1080p', label: '1080p HD' },
  { value: '720p',  label: '720p HD' },
  { value: '480p',  label: '480p' },
  { value: '360p',  label: '360p' },
  { value: 'audio', label: 'Audio Only (MP3)' },
];

export const MESSAGE_TYPES = {
  START_DOWNLOAD:    'START_DOWNLOAD',
  PAUSE_DOWNLOAD:    'PAUSE_DOWNLOAD',
  RESUME_DOWNLOAD:   'RESUME_DOWNLOAD',
  CANCEL_DOWNLOAD:   'CANCEL_DOWNLOAD',
  GET_DOWNLOADS:     'GET_DOWNLOADS',
  CLEAR_HISTORY:     'CLEAR_HISTORY',
  UPDATE_COOKIES:    'UPDATE_COOKIES',
  PING:              'PING',
  PONG:              'PONG',
  PROGRESS:          'PROGRESS',
  DOWNLOAD_COMPLETE: 'DOWNLOAD_COMPLETE',
  DOWNLOAD_ERROR:    'DOWNLOAD_ERROR',
  ERROR:             'ERROR',
  INFO_RESULT:       'INFO_RESULT',
  INFO_ERROR:        'INFO_ERROR',
};

export const AD_PATTERNS = [
  '/ads/',
  'doubleclick.net',
  'googlesyndication.com',
  'advertisement',
  'adserver',
  'adnxs.com',
  'moatads.com',
  'scorecardresearch.com',
  'outbrain.com',
  'taboola.com',
  'adform.net',
  'rubiconproject.com',
  'pubmatic.com',
  'smartadserver.com',
  'openx.net',
];

export const DEFAULT_SETTINGS = {
  downloadDirectory:    null, // null means ~/Downloads
  maxConcurrentDl:      3,
  defaultQuality:       'best',
  showFloatingButton:   false,
  theme:                'dark',
};
