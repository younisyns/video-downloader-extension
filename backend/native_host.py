#!/usr/bin/env python3
"""
VideoGrab Pro – Native Messaging Host
Communicates with the Chrome extension via stdin/stdout using the
Chrome Native Messaging protocol (4-byte little-endian length prefix).
"""

import sys
import json
import struct
import threading
import os
import logging

# Configure file-based logging so we don't pollute stdout
_log_path = os.path.join(os.path.expanduser('~'), '.videograb_pro.log')
logging.basicConfig(
    filename=_log_path,
    level=logging.DEBUG,
    format='%(asctime)s [%(levelname)s] %(message)s',
)
log = logging.getLogger('native_host')

try:
    from downloader import VideoDownloader
except ImportError as e:
    log.error('Failed to import downloader: %s', e)
    VideoDownloader = None  # will report error when download attempted


# ── Native Messaging I/O ─────────────────────────────────────────────────────

def read_message():
    """Read one native message from stdin. Returns parsed dict or raises EOFError."""
    raw_length = sys.stdin.buffer.read(4)
    if len(raw_length) == 0:
        raise EOFError('stdin closed')
    message_length = struct.unpack('@I', raw_length)[0]
    if message_length == 0:
        return {}
    raw_message = sys.stdin.buffer.read(message_length)
    return json.loads(raw_message.decode('utf-8'))


def send_message(message):
    """Write one native message to stdout."""
    try:
        encoded = json.dumps(message).encode('utf-8')
        sys.stdout.buffer.write(struct.pack('@I', len(encoded)))
        sys.stdout.buffer.write(encoded)
        sys.stdout.buffer.flush()
    except Exception as e:
        log.error('send_message failed: %s', e)


# ── Native Host ──────────────────────────────────────────────────────────────

class NativeHost:
    def __init__(self):
        self._lock = threading.Lock()
        if VideoDownloader is not None:
            self.downloader = VideoDownloader(progress_callback=self._on_progress)
        else:
            self.downloader = None

    # ── Progress callback (called from download thread) ──────────────────────

    def _on_progress(self, download_id, progress_data):
        send_message({
            'type': 'PROGRESS',
            'id':   download_id,
            'data': progress_data,
        })

    # ── Message dispatch ─────────────────────────────────────────────────────

    def handle_message(self, message):
        msg_type = message.get('type', '')
        msg_id   = message.get('id', '')
        payload  = message.get('payload', {})

        log.debug('Received: type=%s id=%s', msg_type, msg_id)

        if msg_type == 'PING':
            send_message({'type': 'PONG', 'id': msg_id, 'success': True})

        elif msg_type == 'START_DOWNLOAD':
            if self.downloader is None:
                send_message({
                    'type': 'DOWNLOAD_ERROR', 'id': msg_id,
                    'success': False,
                    'error': 'yt-dlp not installed. Run: pip install yt-dlp',
                })
                return
            t = threading.Thread(
                target=self._start_download, args=(msg_id, payload), daemon=True
            )
            t.start()

        elif msg_type == 'PAUSE_DOWNLOAD':
            if self.downloader:
                self.downloader.pause(payload.get('downloadId', msg_id))

        elif msg_type == 'RESUME_DOWNLOAD':
            if self.downloader:
                self.downloader.resume(payload.get('downloadId', msg_id))

        elif msg_type == 'CANCEL_DOWNLOAD':
            if self.downloader:
                self.downloader.cancel(payload.get('downloadId', msg_id))

        elif msg_type == 'GET_INFO':
            if self.downloader is None:
                send_message({
                    'type': 'INFO_ERROR', 'id': msg_id,
                    'success': False,
                    'error': 'yt-dlp not installed',
                })
                return
            t = threading.Thread(
                target=self._get_info, args=(msg_id, payload), daemon=True
            )
            t.start()

        elif msg_type == 'UPDATE_COOKIES':
            # Store updated cookies path for future downloads (handled per-request in downloader)
            log.info('Cookies updated for msg_id=%s', msg_id)

        else:
            log.warning('Unknown message type: %s', msg_type)
            send_message({
                'type': 'ERROR', 'id': msg_id,
                'success': False,
                'error': f'Unknown message type: {msg_type}',
            })

    # ── Download thread ──────────────────────────────────────────────────────

    def _start_download(self, msg_id, payload):
        try:
            result = self.downloader.download(
                url=payload['url'],
                quality=payload.get('quality', 'best'),
                output_dir=payload.get('outputDir') or os.path.expanduser('~/Downloads'),
                cookies=payload.get('cookies'),
                download_id=msg_id,
            )
            send_message({
                'type':    'DOWNLOAD_COMPLETE',
                'id':      msg_id,
                'success': True,
                'data':    result,
            })
            log.info('Download complete: %s', msg_id)
        except Exception as e:
            log.error('Download error (%s): %s', msg_id, e, exc_info=True)
            send_message({
                'type':    'DOWNLOAD_ERROR',
                'id':      msg_id,
                'success': False,
                'error':   str(e),
            })

    # ── Info thread ──────────────────────────────────────────────────────────

    def _get_info(self, msg_id, payload):
        try:
            info = self.downloader.get_info(
                url=payload['url'],
                cookies=payload.get('cookies'),
            )
            send_message({
                'type':    'INFO_RESULT',
                'id':      msg_id,
                'success': True,
                'data':    info,
            })
        except Exception as e:
            log.error('get_info error (%s): %s', msg_id, e)
            send_message({
                'type':    'INFO_ERROR',
                'id':      msg_id,
                'success': False,
                'error':   str(e),
            })

    # ── Main loop ────────────────────────────────────────────────────────────

    def run(self):
        log.info('VideoGrab Pro native host started (PID %d)', os.getpid())
        while True:
            try:
                message = read_message()
                if message:
                    self.handle_message(message)
            except EOFError:
                log.info('stdin closed, exiting.')
                break
            except Exception as e:
                log.error('Unhandled error in main loop: %s', e, exc_info=True)
                try:
                    send_message({'type': 'ERROR', 'error': str(e)})
                except Exception:
                    pass


if __name__ == '__main__':
    host = NativeHost()
    host.run()
