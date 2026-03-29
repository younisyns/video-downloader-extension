# VideoGrab Pro – Development Guide

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│  Chrome Browser                                          │
│                                                          │
│  ┌─────────────┐   messages   ┌─────────────────────┐  │
│  │  popup.js   │◄────────────►│  background.js      │  │
│  │  (UI)       │              │  (service worker)   │  │
│  └─────────────┘              └────────┬────────────┘  │
│                                         │ Native Msg    │
│  ┌─────────────────────────────┐        │               │
│  │  content-script.js          │        │               │
│  │  (video detection)          │        │               │
│  └─────────────────────────────┘        │               │
└──────────────────────────────────────── │ ──────────────┘
                                          │ stdin/stdout
                               ┌──────────▼──────────────┐
                               │  native_host.py          │
                               │  + downloader.py (yt-dlp)│
                               └─────────────────────────┘
```

### Components

| File | Role |
|---|---|
| `manifest.json` | Extension manifest (Manifest V3) |
| `src/popup/` | User-facing popup UI (HTML/CSS/JS) |
| `src/content/content-script.js` | Injected into every page; detects videos |
| `src/background/background.js` | Service worker; orchestrates downloads & messaging |
| `src/background/messaging.js` | Native messaging transport layer |
| `src/utils/` | Shared constants, validators, logger |
| `backend/native_host.py` | Python process receiving Chrome native messages |
| `backend/downloader.py` | yt-dlp wrapper with progress hooks |

---

## How Native Messaging Works

Chrome [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
allows the extension to communicate with a local Python process:

1. The background service worker calls `chrome.runtime.connectNative('com.videograb.native_host')`.
2. Chrome looks up `com.videograb.native_host.json` in the platform's `NativeMessagingHosts/` directory.
3. Chrome spawns `native_host.py` as a subprocess.
4. Messages are exchanged over **stdin/stdout** using a 4-byte little-endian length prefix followed by UTF-8 JSON.
5. The native host runs **until the extension disconnects** or it receives EOF.

### Message Format

**Extension → Native Host:**
```json
{ "type": "START_DOWNLOAD", "id": "dl_1234", "payload": { "url": "…", "quality": "720p" } }
```

**Native Host → Extension (response):**
```json
{ "type": "DOWNLOAD_COMPLETE", "id": "dl_1234", "success": true, "data": { "title": "…" } }
```

**Native Host → Extension (push/progress):**
```json
{ "type": "PROGRESS", "id": "dl_1234", "data": { "status": "downloading", "percent": "42.3%", "speed": "2.5 MiB/s", "eta": "1:23" } }
```

---

## Adding New Platform Support

1. **Open `src/content/content-script.js`**
2. Add a branch to `detectPlatform()`:
   ```js
   if (/newsite\.com/.test(hostname)) return 'newsite';
   ```
3. Implement a `detectNewsite()` function following the pattern of `detectYouTube()` etc.  
   Each returned object must conform to:
   ```js
   {
     id:         string,   // unique id (use makeId())
     url:        string,   // downloadable URL or page URL
     title:      string,
     thumbnail:  string|null,
     duration:   number,   // seconds, 0 if unknown
     platform:   string,   // e.g. 'newsite'
     isPlaylist: boolean,
     pageUrl:    string,
   }
   ```
4. Add the platform to the `switch` in `detectAllVideos()`.
5. Add a badge colour in `popup.css`:
   ```css
   .badge-newsite { background: rgba(…); color: …; }
   ```
6. Add to `PLATFORM_BADGE_CLASS` in `popup.js`.

---

## Testing with a Mock Native Host

For development without needing yt-dlp installed, you can use a simple echo server:

```python
#!/usr/bin/env python3
"""mock_host.py – echoes PONG for PING, simulates download progress."""
import sys, json, struct, time, threading

def read_msg():
    raw = sys.stdin.buffer.read(4)
    if not raw: raise EOFError
    return json.loads(sys.stdin.buffer.read(struct.unpack('@I', raw)[0]))

def send(msg):
    b = json.dumps(msg).encode()
    sys.stdout.buffer.write(struct.pack('@I', len(b)) + b)
    sys.stdout.buffer.flush()

def fake_download(msg_id):
    for pct in range(0, 101, 10):
        time.sleep(0.3)
        send({'type': 'PROGRESS', 'id': msg_id,
              'data': {'status': 'downloading', 'percent': f'{pct}%',
                       'speed': '3 MiB/s', 'eta': f'{10-pct//10}s'}})
    send({'type': 'DOWNLOAD_COMPLETE', 'id': msg_id,
          'success': True, 'data': {'title': 'Mock Video', 'ext': 'mp4'}})

while True:
    try:
        m = read_msg()
        if m['type'] == 'PING':
            send({'type': 'PONG', 'id': m['id'], 'success': True})
        elif m['type'] == 'START_DOWNLOAD':
            threading.Thread(target=fake_download, args=(m['id'],), daemon=True).start()
    except EOFError:
        break
```

Point the native host manifest `path` at `mock_host.py` during development.

---

## Debugging Tips

- **Background service worker logs:** `chrome://extensions` → VideoGrab Pro → **Service worker** (Inspect)
- **Content script logs:** Open DevTools on the page → Console (filter by `VideoGrab`)
- **Popup logs:** Right-click the popup → Inspect
- **Native host logs:** `cat ~/.videograb_pro.log`
- **Message tracing:** All messages are logged via the `Logger` class at DEBUG level

### Reloading during development

After editing background or content scripts, click the **↻ refresh** icon on `chrome://extensions`.  
The popup and options page reload automatically when you open them.
