# VideoGrab Pro – Native Messaging API Reference

All communication between the Chrome extension and the native host uses the
[Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
protocol: a 4-byte unsigned little-endian integer giving the JSON payload length,
followed by the UTF-8-encoded JSON.

---

## Message Envelope

### Request (Extension → Native Host)
```json
{
  "type":    "<MESSAGE_TYPE>",
  "id":      "<unique-string-id>",
  "payload": { }
}
```

### Response (Native Host → Extension)
```json
{
  "type":    "<RESPONSE_TYPE>",
  "id":      "<same-id-as-request>",
  "success": true,
  "data":    { },
  "error":   null
}
```

Responses on failure:
```json
{ "type": "…", "id": "…", "success": false, "error": "Human-readable error message" }
```

### Push notifications (Native Host → Extension, unsolicited)
```json
{ "type": "PROGRESS", "id": "<download-id>", "data": { … } }
```

---

## Message Types

### PING / PONG

Used to verify the native host is running and responsive.

**Request:**
```json
{ "type": "PING", "id": "ping-1", "payload": {} }
```

**Response:**
```json
{ "type": "PONG", "id": "ping-1", "success": true }
```

---

### START_DOWNLOAD

Begin downloading a video. The native host spawns a thread and sends
`PROGRESS` pushes during the download, then a final `DOWNLOAD_COMPLETE`
or `DOWNLOAD_ERROR`.

**Request:**
```json
{
  "type": "START_DOWNLOAD",
  "id":   "dl-abc123",
  "payload": {
    "url":       "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "quality":   "720p",
    "outputDir": "/home/user/Videos",
    "cookies":   "# Netscape HTTP Cookie File\n..."
  }
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `url` | string | ✅ | Video page URL |
| `quality` | string | ❌ | `best` (default), `1080p`, `720p`, `480p`, `360p`, `audio` |
| `outputDir` | string | ❌ | Absolute path; defaults to `~/Downloads` |
| `cookies` | string | ❌ | Netscape-format cookies.txt content |

**Progress push** (sent during download):
```json
{
  "type": "PROGRESS",
  "id":   "dl-abc123",
  "data": {
    "status":     "downloading",
    "percent":    "42.3%",
    "speed":      "2.50 MiB/s",
    "eta":        "1:23",
    "downloaded": 44040192,
    "total":      104857600
  }
}
```

**Completion push:**
```json
{
  "type":    "DOWNLOAD_COMPLETE",
  "id":      "dl-abc123",
  "success": true,
  "data": {
    "title":     "Never Gonna Give You Up",
    "ext":       "mp4",
    "duration":  213,
    "thumbnail": "https://…",
    "filesize":  104857600
  }
}
```

**Error push:**
```json
{
  "type":    "DOWNLOAD_ERROR",
  "id":      "dl-abc123",
  "success": false,
  "error":   "This video is unavailable"
}
```

---

### PAUSE_DOWNLOAD

Signal the native host to pause an active download.

```json
{
  "type": "PAUSE_DOWNLOAD",
  "id":   "pause-1",
  "payload": { "downloadId": "dl-abc123" }
}
```

> Note: yt-dlp does not natively support mid-stream pausing; the signal is
> stored and checked at the next progress hook invocation.

---

### RESUME_DOWNLOAD

Resume a paused download.

```json
{
  "type": "RESUME_DOWNLOAD",
  "id":   "resume-1",
  "payload": { "downloadId": "dl-abc123" }
}
```

---

### CANCEL_DOWNLOAD

Cancel an in-progress download. The partial file may remain on disk.

```json
{
  "type": "CANCEL_DOWNLOAD",
  "id":   "cancel-1",
  "payload": { "downloadId": "dl-abc123" }
}
```

---

### GET_INFO

Fetch metadata for a URL without downloading.

**Request:**
```json
{
  "type": "GET_INFO",
  "id":   "info-1",
  "payload": {
    "url":     "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "cookies": null
  }
}
```

**Response:**
```json
{
  "type":    "INFO_RESULT",
  "id":      "info-1",
  "success": true,
  "data": {
    "title":       "Never Gonna Give You Up",
    "thumbnail":   "https://…",
    "duration":    213,
    "uploader":    "RickAstleyVEVO",
    "webpage_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "is_playlist": false,
    "formats": [
      { "format_id": "137", "height": 1080, "ext": "mp4", "filesize": 0, "vcodec": "avc1.640028", "acodec": "none" },
      { "format_id": "136", "height": 720,  "ext": "mp4", "filesize": 0, "vcodec": "avc1.4d401f", "acodec": "none" }
    ]
  }
}
```

---

## Quality Values

| Value | yt-dlp format string |
|---|---|
| `best` | `bestvideo+bestaudio/best` |
| `1080p` | `bestvideo[height<=1080]+bestaudio/best[height<=1080]` |
| `720p`  | `bestvideo[height<=720]+bestaudio/best[height<=720]` |
| `480p`  | `bestvideo[height<=480]+bestaudio/best[height<=480]` |
| `360p`  | `bestvideo[height<=360]+bestaudio/best[height<=360]` |
| `audio` | `bestaudio/best` + FFmpegExtractAudio (MP3 192k) |

---

## Error Codes

The `error` field in a failure response is a human-readable string from Python.
Common values:

| Message | Cause |
|---|---|
| `yt-dlp is not installed` | Run `pip install yt-dlp` |
| `This video is unavailable` | Video removed or geo-blocked |
| `Sign in to confirm your age` | Age-restricted; upload cookies.txt |
| `Private video` | Requires authentication cookies |
| `Cancelled by user` | `CANCEL_DOWNLOAD` was received |
| `Native host not available` | install.sh not run or extension ID mismatch |
