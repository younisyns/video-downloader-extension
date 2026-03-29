"""
VideoGrab Pro – Video Downloader
Uses yt-dlp to download videos with progress reporting.
"""

import os
import tempfile
import threading
import logging

log = logging.getLogger('downloader')

try:
    import yt_dlp
    YT_DLP_AVAILABLE = True
except ImportError:
    YT_DLP_AVAILABLE = False
    log.error('yt-dlp is not installed. Run: pip install yt-dlp')


# Quality format strings for yt-dlp
FORMAT_MAP = {
    'best':   'bestvideo+bestaudio/best',
    'worst':  'worstvideo+worstaudio/worst',
    '1080p':  'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080]',
    '720p':   'bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=720]+bestaudio/best[height<=720]',
    '480p':   'bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=480]+bestaudio/best[height<=480]',
    '360p':   'bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=360]+bestaudio/best[height<=360]',
    'audio':  'bestaudio/best',
}


class VideoDownloader:
    def __init__(self, progress_callback=None):
        """
        :param progress_callback: callable(download_id: str, progress_data: dict)
        """
        self._progress_callback = progress_callback
        self._cancelled:  set = set()
        self._paused:     set = set()
        self._lock = threading.Lock()
        self._cookie_files: list = []   # tmp files to clean up

    # ── Public API ───────────────────────────────────────────────────────────

    def download(self, url: str, quality: str = 'best', output_dir: str = None,
                 cookies: str = None, download_id: str = None) -> dict:
        """
        Download a video.

        Returns a dict with title, ext, duration, thumbnail, filesize.
        Raises on error.
        """
        if not YT_DLP_AVAILABLE:
            raise RuntimeError('yt-dlp is not installed. Run: pip install yt-dlp')

        download_id = download_id or 'dl'
        output_dir  = output_dir or os.path.expanduser('~/Downloads')
        os.makedirs(output_dir, exist_ok=True)

        opts = self._build_opts(quality, output_dir, cookies, download_id)

        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
            if info is None:
                raise RuntimeError('yt-dlp returned no information for this URL')

        self._cleanup_cookies()

        return {
            'title':     info.get('title', ''),
            'ext':       info.get('ext', ''),
            'duration':  info.get('duration', 0),
            'thumbnail': info.get('thumbnail', ''),
            'filesize':  info.get('filesize') or info.get('filesize_approx', 0),
        }

    def get_info(self, url: str, cookies: str = None) -> dict:
        """
        Fetch video metadata without downloading.
        Returns dict with title, thumbnail, duration, uploader, formats, is_playlist.
        """
        if not YT_DLP_AVAILABLE:
            raise RuntimeError('yt-dlp is not installed')

        opts = {
            'quiet':        True,
            'no_warnings':  True,
            'skip_download': True,
        }
        if cookies:
            cookie_file = self._write_cookie_file(cookies)
            opts['cookiefile'] = cookie_file

        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)

        self._cleanup_cookies()

        if info is None:
            raise RuntimeError('No information returned for URL')

        formats = []
        for f in info.get('formats', []):
            if f.get('height'):
                formats.append({
                    'format_id': f.get('format_id', ''),
                    'height':    f['height'],
                    'ext':       f.get('ext', ''),
                    'filesize':  f.get('filesize') or f.get('filesize_approx', 0),
                    'vcodec':    f.get('vcodec', ''),
                    'acodec':    f.get('acodec', ''),
                })

        return {
            'title':       info.get('title', ''),
            'thumbnail':   info.get('thumbnail', ''),
            'duration':    info.get('duration', 0),
            'uploader':    info.get('uploader', ''),
            'webpage_url': info.get('webpage_url', url),
            'formats':     formats,
            'is_playlist': info.get('_type') == 'playlist',
        }

    def pause(self, download_id: str):
        with self._lock:
            self._paused.add(download_id)
        log.info('Paused: %s', download_id)

    def resume(self, download_id: str):
        with self._lock:
            self._paused.discard(download_id)
        log.info('Resumed: %s', download_id)

    def cancel(self, download_id: str):
        with self._lock:
            self._cancelled.add(download_id)
        log.info('Cancelled: %s', download_id)

    # ── Internal helpers ─────────────────────────────────────────────────────

    def _progress_hook(self, download_id: str, d: dict):
        """Called by yt-dlp on each progress update."""
        # Honour cancel request
        with self._lock:
            if download_id in self._cancelled:
                raise yt_dlp.utils.DownloadCancelled('Cancelled by user')

        status = d.get('status', '')
        if status == 'downloading':
            total = d.get('total_bytes') or d.get('total_bytes_estimate', 0)
            downloaded = d.get('downloaded_bytes', 0)
            pct = (downloaded / total * 100) if total else 0.0

            progress_data = {
                'status':     'downloading',
                'percent':    f'{pct:.1f}%',
                'speed':      d.get('_speed_str', 'N/A').strip(),
                'eta':        d.get('_eta_str', 'N/A').strip(),
                'downloaded': downloaded,
                'total':      total,
            }
        elif status == 'finished':
            progress_data = {
                'status':   'finished',
                'filename': d.get('filename', ''),
            }
        else:
            return

        if self._progress_callback:
            try:
                self._progress_callback(download_id, progress_data)
            except Exception as e:
                log.error('Progress callback error: %s', e)

    def _build_opts(self, quality: str, output_dir: str, cookies: str,
                    download_id: str) -> dict:
        fmt = FORMAT_MAP.get(quality, FORMAT_MAP['best'])

        opts = {
            'format':    fmt,
            'outtmpl':   os.path.join(output_dir, '%(title)s.%(ext)s'),
            'progress_hooks': [lambda d, did=download_id: self._progress_hook(did, d)],
            'noplaylist': True,
            'quiet':      True,
            'no_warnings': True,
            'ignoreerrors': False,
            'merge_output_format': 'mp4',
        }

        if quality == 'audio':
            opts['postprocessors'] = [{
                'key': 'FFmpegExtractAudio',
                'preferredcodec': 'mp3',
                'preferredquality': '192',
            }]
            del opts['merge_output_format']

        if cookies:
            cookie_file = self._write_cookie_file(cookies)
            opts['cookiefile'] = cookie_file

        return opts

    def _write_cookie_file(self, cookies: str) -> str:
        """Write cookies string to a temporary file and track it for cleanup."""
        tmp = tempfile.NamedTemporaryFile(
            mode='w', suffix='.txt', delete=False, encoding='utf-8'
        )
        tmp.write(cookies)
        tmp.flush()
        tmp.close()
        self._cookie_files.append(tmp.name)
        return tmp.name

    def _cleanup_cookies(self):
        """Delete temporary cookie files."""
        for path in self._cookie_files:
            try:
                os.unlink(path)
            except OSError:
                pass
        self._cookie_files.clear()
