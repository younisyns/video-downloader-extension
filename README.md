# VideoGrab Pro

> **A professional Chrome extension for downloading videos from YouTube, Vimeo, Facebook, TikTok, Twitch, and 1000+ sites — powered by yt-dlp.**

![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)
![Python 3.8+](https://img.shields.io/badge/Python-3.8%2B-green)
![License MIT](https://img.shields.io/badge/License-MIT-yellow)

---

## Features

- 🎬 **Multi-platform detection** – YouTube, Vimeo, Facebook, Instagram, TikTok, Twitch, Dailymotion, and any HTML5 `<video>` element
- ⬇️ **Quality selection** – Best, 1080p, 720p, 480p, 360p, Audio-only (MP3)
- 📋 **Download queue** – Up to 3 concurrent downloads with live progress bars
- ⏸️ **Pause / Resume / Cancel** – Full download lifecycle control
- 🍪 **Cookie support** – Upload a `cookies.txt` for private/age-restricted videos
- 🕑 **History** – Persistent download log
- ⚙️ **Settings** – Configurable output directory, quality defaults, and more
- 🌑 **Dark UI** – Polished dark theme with smooth animations

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│  Chrome Extension                                        │
│                                                          │
│  popup.js ◄──messages──► background.js (service worker) │
│                                │                         │
│  content-script.js             │ Native Messaging        │
│  (video detection)             │                         │
└────────────────────────────────│─────────────────────────┘
                                 │ stdin / stdout
                      ┌──────────▼──────────────┐
                      │  native_host.py          │
                      │  + downloader.py         │
                      │  (yt-dlp backend)        │
                      └─────────────────────────┘
```

---

## Quick Start

### 1. Install Python dependencies

```bash
cd backend
pip install -r requirements.txt   # installs yt-dlp
```

### 2. Register the native host

```bash
chmod +x install.sh
./install.sh
```

### 3. Load the extension in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select this repository root
4. Copy your extension ID (shown on the card)
5. Replace `YOUR_EXTENSION_ID` in the generated manifest file (see [INSTALLATION.md](docs/INSTALLATION.md))

### 4. Use it

- Navigate to any video page
- Click the **VideoGrab Pro** toolbar icon
- Select quality and click **Download**

---

## Documentation

| Doc | Description |
|---|---|
| [docs/INSTALLATION.md](docs/INSTALLATION.md) | Full installation guide with troubleshooting |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Architecture, adding platforms, debugging |
| [docs/API.md](docs/API.md) | Native messaging API reference |

---

## Project Structure

```
video-downloader-extension/
├── manifest.json                 # Extension manifest (MV3)
├── src/
│   ├── popup/                    # Popup UI
│   ├── content/                  # Video detection content script
│   ├── background/               # Service worker + native messaging
│   ├── options/                  # Settings page
│   └── utils/                    # Shared constants, validators, logger
├── backend/
│   ├── native_host.py            # Native messaging host (Python)
│   ├── downloader.py             # yt-dlp wrapper
│   ├── requirements.txt
│   └── install.sh                # One-command setup script
├── assets/icons/                 # Extension icons (PNG + SVG sources)
└── docs/                         # Documentation
```

---

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes
4. Push and open a Pull Request

Please read [DEVELOPMENT.md](docs/DEVELOPMENT.md) for architecture details and coding conventions.

---

## License

MIT © VideoGrab Pro Contributors