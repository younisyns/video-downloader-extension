/**
 * VideoGrab Pro – Validators
 */

import { AD_PATTERNS } from './constants.js';

const URL_SHORTENERS = [
  'bit.ly', 't.co', 'tinyurl.com', 'goo.gl', 'ow.ly',
  'buff.ly', 'dlvr.it', 'ift.tt', 'j.mp', 'youtu.be',
];

const VIDEO_EXTENSIONS = [
  '.mp4', '.mkv', '.webm', '.avi', '.mov', '.m4v',
  '.flv', '.wmv', '.mpg', '.mpeg', '.ts', '.m3u8',
];

const VIDEO_HOSTNAMES = [
  'youtube.com', 'youtu.be', 'vimeo.com', 'dailymotion.com',
  'facebook.com', 'fb.watch', 'instagram.com', 'tiktok.com',
  'twitch.tv', 'reddit.com', 'twitter.com', 'x.com',
  'bilibili.com', 'nico.ms', 'nicovideo.jp',
];

/**
 * Returns true if the URL looks like a real, downloadable video URL.
 * @param {string} url
 * @returns {boolean}
 */
export function isValidVideoUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol)) return false;
    const lower = u.pathname.toLowerCase();
    const hasVideoExt = VIDEO_EXTENSIONS.some(ext => lower.endsWith(ext));
    const isKnownHost = VIDEO_HOSTNAMES.some(h => u.hostname.endsWith(h));
    return hasVideoExt || isKnownHost;
  } catch {
    return false;
  }
}

/**
 * Returns true if the URL matches an ad / tracking pattern.
 * @param {string} url
 * @returns {boolean}
 */
export function isAdUrl(url) {
  if (!url) return false;
  return AD_PATTERNS.some(p => url.includes(p));
}

/**
 * Returns true if the URL is a known link-shortener.
 * @param {string} url
 * @returns {boolean}
 */
export function isShortLink(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return URL_SHORTENERS.some(s => u.hostname === s || u.hostname.endsWith(`.${s}`));
  } catch {
    return false;
  }
}

/**
 * Strips/replaces characters that are unsafe in filenames.
 * @param {string} name
 * @returns {string}
 */
export function sanitizeFilename(name) {
  if (!name) return 'video';
  return name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 200) || 'video';
}

/**
 * Returns true if quality is one of the accepted values.
 * @param {string} quality
 * @returns {boolean}
 */
export function validateQuality(quality) {
  const valid = ['best', 'worst', '1080p', '720p', '480p', '360p', 'audio'];
  return valid.includes(quality);
}
