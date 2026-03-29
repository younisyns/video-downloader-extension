/**
 * VideoGrab Pro – Content Script
 * Detects video content on web pages and reports back to the popup.
 */

(function () {
  'use strict';

  // Guard against double-injection
  if (window.__videoGrabProInjected) return;
  window.__videoGrabProInjected = true;

  // ── Platform detection ───────────────────────────────────────────────────
  const hostname = location.hostname.replace(/^www\./, '');

  function detectPlatform() {
    if (/youtube\.com|youtu\.be/.test(hostname))    return 'youtube';
    if (/vimeo\.com/.test(hostname))                return 'vimeo';
    if (/facebook\.com|fb\.watch/.test(hostname))   return 'facebook';
    if (/instagram\.com/.test(hostname))            return 'instagram';
    if (/tiktok\.com/.test(hostname))               return 'tiktok';
    if (/twitch\.tv/.test(hostname))                return 'twitch';
    if (/dailymotion\.com/.test(hostname))          return 'dailymotion';
    return 'generic';
  }

  const platform = detectPlatform();

  // ── Ad / noise filtering ─────────────────────────────────────────────────
  const AD_PATTERNS = [
    /\/ads\//i, /doubleclick\.net/i, /googlesyndication\.com/i,
    /advertisement/i, /adserver/i, /adnxs\.com/i, /moatads\.com/i,
    /scorecardresearch\.com/i, /outbrain\.com/i, /taboola\.com/i,
    /adform\.net/i, /rubiconproject\.com/i, /pubmatic\.com/i,
    /smartadserver\.com/i, /openx\.net/i,
  ];

  function isAdUrl(url) {
    return AD_PATTERNS.some(p => p.test(url));
  }

  // ── Unique ID generator ──────────────────────────────────────────────────
  let _idCounter = 0;
  function makeId(prefix) {
    return `${prefix}_${Date.now()}_${++_idCounter}`;
  }

  // ── Meta tag helpers ─────────────────────────────────────────────────────
  function getMeta(property) {
    const el = document.querySelector(
      `meta[property="${property}"], meta[name="${property}"]`
    );
    return el ? el.content : null;
  }

  function getPageTitle() {
    return (
      getMeta('og:title') ||
      document.title ||
      'Unknown Title'
    ).trim();
  }

  function getPageThumbnail() {
    return getMeta('og:image') || getMeta('twitter:image') || null;
  }

  // ── JSON-LD extraction ───────────────────────────────────────────────────
  function extractJsonLd() {
    const results = [];
    document.querySelectorAll('script[type="application/ld+json"]').forEach(script => {
      try {
        const data = JSON.parse(script.textContent);
        const items = Array.isArray(data) ? data : [data];
        items.forEach(item => {
          if (item['@type'] === 'VideoObject' && item.contentUrl) {
            results.push({
              url:       item.contentUrl,
              title:     item.name || getPageTitle(),
              thumbnail: item.thumbnailUrl || getPageThumbnail(),
              duration:  parseDuration(item.duration),
            });
          }
        });
      } catch { /* malformed JSON-LD */ }
    });
    return results;
  }

  // ISO 8601 duration (PT1H2M3S) → seconds
  function parseDuration(str) {
    if (!str) return 0;
    const m = str.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!m) return 0;
    return (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10);
  }

  // ── YouTube detection ────────────────────────────────────────────────────
  function detectYouTube() {
    const videos = [];

    // Single video page
    const videoId = new URLSearchParams(location.search).get('v') ||
      (location.pathname.match(/\/shorts\/([^/?]+)/) || [])[1] ||
      (location.pathname.match(/\/embed\/([^/?]+)/) || [])[1];

    if (videoId && !isAdUrl(location.href)) {
      let title = getPageTitle();
      let duration = 0;
      let thumbnail = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;

      // Try to get duration from ytInitialData
      try {
        if (window.ytInitialData) {
          const details = window.ytInitialData?.videoDetails ||
            window.ytInitialData?.contents?.twoColumnWatchNextResults
              ?.results?.results?.contents?.[0]
              ?.videoPrimaryInfoRenderer;
          if (details) {
            title = details.title?.simpleText || details.title?.runs?.[0]?.text || title;
          }
          const lengthSeconds = window.ytInitialData?.videoDetails?.lengthSeconds;
          if (lengthSeconds) duration = parseInt(lengthSeconds, 10);
        }
        if (window.ytInitialPlayerResponse) {
          const vd = window.ytInitialPlayerResponse.videoDetails;
          if (vd) {
            title = vd.title || title;
            duration = parseInt(vd.lengthSeconds || 0, 10);
            thumbnail = vd.thumbnail?.thumbnails?.slice(-1)[0]?.url || thumbnail;
          }
        }
      } catch { /* ytInitialData may not exist */ }

      videos.push({
        id:         makeId('yt'),
        url:        `https://www.youtube.com/watch?v=${videoId}`,
        title,
        thumbnail,
        duration,
        platform:   'youtube',
        isPlaylist: location.search.includes('list='),
        pageUrl:    location.href,
      });
    }

    // Playlist page
    if (location.pathname === '/playlist' && location.search.includes('list=')) {
      const listId = new URLSearchParams(location.search).get('list');
      if (listId) {
        videos.push({
          id:         makeId('yt-pl'),
          url:        `https://www.youtube.com/playlist?list=${listId}`,
          title:      getPageTitle(),
          thumbnail:  getPageThumbnail(),
          duration:   0,
          platform:   'youtube',
          isPlaylist: true,
          pageUrl:    location.href,
        });
      }
    }

    return videos;
  }

  // ── Vimeo detection ──────────────────────────────────────────────────────
  function detectVimeo() {
    const videos = [];

    const videoIdMatch = location.pathname.match(/\/(\d+)/);
    const videoId = videoIdMatch ? videoIdMatch[1] : null;

    let title     = getPageTitle();
    let thumbnail = getPageThumbnail();
    let duration  = 0;

    try {
      if (window.__clip_page_data__) {
        const d = window.__clip_page_data__;
        title     = d.clip?.title || title;
        thumbnail = d.clip?.thumbnail?.url || thumbnail;
        duration  = d.clip?.duration || 0;
      }
      if (window.vimeo_config) {
        const c = window.vimeo_config;
        title    = c.clip_id ? title : title;
      }
    } catch { /* no vimeo globals */ }

    const ogVideo = getMeta('og:video') || getMeta('og:video:url');
    const url     = ogVideo || (videoId ? `https://vimeo.com/${videoId}` : null);

    if (url && videoId) {
      videos.push({
        id:         makeId('vim'),
        url,
        title,
        thumbnail,
        duration,
        platform:   'vimeo',
        isPlaylist: false,
        pageUrl:    location.href,
      });
    }

    return videos;
  }

  // ── Facebook / Instagram detection ──────────────────────────────────────
  function detectFacebook() {
    const videos = [];
    const ogVideo = getMeta('og:video') || getMeta('og:video:url') || getMeta('og:video:secure_url');
    if (ogVideo && !isAdUrl(ogVideo)) {
      videos.push({
        id:        makeId('fb'),
        url:       location.href,
        title:     getPageTitle(),
        thumbnail: getPageThumbnail(),
        duration:  0,
        platform:  'facebook',
        isPlaylist:false,
        pageUrl:   location.href,
      });
    }
    // Scan script tags for videoURL patterns
    document.querySelectorAll('script:not([src])').forEach(script => {
      const matches = script.textContent.matchAll(/"(?:videoURL|sd_src|hd_src)"\s*:\s*"([^"]+)"/g);
      for (const m of matches) {
        const url = decodeURIComponent(m[1].replace(/\\/g, ''));
        if (!isAdUrl(url) && !videos.find(v => v.url === url)) {
          videos.push({
            id:         makeId('fb-s'),
            url,
            title:      getPageTitle(),
            thumbnail:  getPageThumbnail(),
            duration:   0,
            platform:   'facebook',
            isPlaylist: false,
            pageUrl:    location.href,
          });
        }
      }
    });
    return videos;
  }

  function detectInstagram() {
    const videos = [];
    const ogVideo = getMeta('og:video') || getMeta('og:video:secure_url');
    if (ogVideo && !isAdUrl(ogVideo)) {
      videos.push({
        id:         makeId('ig'),
        url:        location.href,
        title:      getPageTitle(),
        thumbnail:  getPageThumbnail(),
        duration:   0,
        platform:   'instagram',
        isPlaylist: false,
        pageUrl:    location.href,
      });
    }
    return videos;
  }

  // ── TikTok detection ─────────────────────────────────────────────────────
  function detectTikTok() {
    const videos = [];
    if (/\/video\//.test(location.pathname)) {
      videos.push({
        id:         makeId('tt'),
        url:        location.href,
        title:      getPageTitle(),
        thumbnail:  getPageThumbnail(),
        duration:   0,
        platform:   'tiktok',
        isPlaylist: false,
        pageUrl:    location.href,
      });
    }
    return videos;
  }

  // ── Twitch detection ─────────────────────────────────────────────────────
  function detectTwitch() {
    const videos = [];
    const isVod     = /\/videos\/\d+/.test(location.pathname);
    const isClip    = /\/clip\//.test(location.pathname);
    const isChannel = /^\/[^/]+$/.test(location.pathname);

    if (isVod || isClip || isChannel) {
      videos.push({
        id:         makeId('twitch'),
        url:        location.href,
        title:      getPageTitle(),
        thumbnail:  getPageThumbnail(),
        duration:   0,
        platform:   'twitch',
        isPlaylist: false,
        pageUrl:    location.href,
      });
    }
    return videos;
  }

  // ── Dailymotion detection ────────────────────────────────────────────────
  function detectDailymotion() {
    const videos = [];
    const match = location.pathname.match(/\/video\/([a-z0-9]+)/i);
    if (match) {
      videos.push({
        id:         makeId('dm'),
        url:        location.href,
        title:      getPageTitle(),
        thumbnail:  `https://www.dailymotion.com/thumbnail/video/${match[1]}`,
        duration:   0,
        platform:   'dailymotion',
        isPlaylist: false,
        pageUrl:    location.href,
      });
    }
    return videos;
  }

  // ── Generic HTML5 video detection ───────────────────────────────────────
  function detectGenericVideos() {
    const videos = [];
    const seen   = new Set();

    // HTML5 <video> elements
    document.querySelectorAll('video').forEach(videoEl => {
      const src = videoEl.src ||
        videoEl.querySelector('source')?.src ||
        videoEl.dataset.src || '';
      if (src && !isAdUrl(src) && !seen.has(src)) {
        seen.add(src);
        videos.push({
          id:         makeId('vid'),
          url:        src,
          title:      videoEl.title || videoEl.getAttribute('aria-label') || getPageTitle(),
          thumbnail:  videoEl.poster || getPageThumbnail(),
          duration:   videoEl.duration && isFinite(videoEl.duration) ? Math.round(videoEl.duration) : 0,
          platform:   'generic',
          isPlaylist: false,
          pageUrl:    location.href,
        });
      }
    });

    // og:video meta
    const ogVideo = getMeta('og:video') || getMeta('og:video:url');
    if (ogVideo && !isAdUrl(ogVideo) && !seen.has(ogVideo)) {
      seen.add(ogVideo);
      videos.push({
        id:         makeId('og'),
        url:        ogVideo,
        title:      getPageTitle(),
        thumbnail:  getPageThumbnail(),
        duration:   0,
        platform:   'generic',
        isPlaylist: false,
        pageUrl:    location.href,
      });
    }

    // JSON-LD VideoObject
    extractJsonLd().forEach(item => {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        videos.push({
          id:         makeId('jld'),
          url:        item.url,
          title:      item.title,
          thumbnail:  item.thumbnail,
          duration:   item.duration,
          platform:   'generic',
          isPlaylist: false,
          pageUrl:    location.href,
        });
      }
    });

    // Scan iframes for embedded video players
    document.querySelectorAll('iframe[src]').forEach(iframe => {
      const src = iframe.src;
      if (!src || isAdUrl(src)) return;
      const iframePlatform =
        /youtube\.com|youtu\.be/.test(src)    ? 'youtube'    :
        /vimeo\.com/.test(src)               ? 'vimeo'      :
        /dailymotion\.com/.test(src)         ? 'dailymotion':
        /facebook\.com/.test(src)            ? 'facebook'   :
        /twitch\.tv/.test(src)               ? 'twitch'     : null;

      if (iframePlatform && !seen.has(src)) {
        seen.add(src);
        videos.push({
          id:         makeId('ifr'),
          url:        src,
          title:      getPageTitle(),
          thumbnail:  getPageThumbnail(),
          duration:   0,
          platform:   iframePlatform,
          isPlaylist: false,
          pageUrl:    location.href,
        });
      }
    });

    return videos;
  }

  // ── Master detection function ────────────────────────────────────────────
  function detectAllVideos() {
    let videos = [];

    switch (platform) {
      case 'youtube':     videos = detectYouTube();     break;
      case 'vimeo':       videos = detectVimeo();       break;
      case 'facebook':    videos = detectFacebook();    break;
      case 'instagram':   videos = detectInstagram();   break;
      case 'tiktok':      videos = detectTikTok();      break;
      case 'twitch':      videos = detectTwitch();      break;
      case 'dailymotion': videos = detectDailymotion(); break;
      default:
        videos = detectGenericVideos();
    }

    // For non-generic platforms, also try generic detection as fallback
    if (platform !== 'generic' && videos.length === 0) {
      videos = detectGenericVideos();
    }

    // Deduplicate by URL
    const seen = new Set();
    return videos.filter(v => {
      if (!v.url || seen.has(v.url)) return false;
      seen.add(v.url);
      return true;
    });
  }

  // ── Message listener ─────────────────────────────────────────────────────
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'GET_VIDEOS') {
      try {
        const videos = detectAllVideos();
        sendResponse({ videos });
      } catch (e) {
        sendResponse({ videos: [], error: e.message });
      }
      return true; // keep channel open
    }
  });

})();
