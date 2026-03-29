# VideoGrab Pro – Installation Guide

## Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| Python | 3.8+ | `python3 --version` |
| pip | Latest | `pip3 --version` |
| Google Chrome / Chromium | 100+ | Manifest V3 required |
| ffmpeg | Any recent | Required for merging video+audio streams |

### Installing ffmpeg

**macOS:**
```bash
brew install ffmpeg
```

**Ubuntu / Debian:**
```bash
sudo apt update && sudo apt install ffmpeg
```

**Windows:**  
Download from [ffmpeg.org](https://ffmpeg.org/download.html) and add to PATH.

---

## Step 1 – Clone / Download the Extension

```bash
git clone https://github.com/your-org/video-downloader-extension.git
cd video-downloader-extension
```

---

## Step 2 – Install Python Dependencies

```bash
cd backend
pip install -r requirements.txt
```

This installs **yt-dlp**, which supports 1,000+ video sites.

---

## Step 3 – Run the Installer Script

```bash
cd backend
chmod +x install.sh
./install.sh
```

The script:
1. Verifies Python is available.
2. Installs yt-dlp via pip.
3. Makes `native_host.py` executable.
4. Creates the Chrome Native Messaging manifest in the correct OS location:
   - **Linux (Chrome):** `~/.config/google-chrome/NativeMessagingHosts/`
   - **Linux (Chromium):** `~/.config/chromium/NativeMessagingHosts/`
   - **macOS (Chrome):** `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/`
   - **macOS (Chromium):** `~/Library/Application Support/Chromium/NativeMessagingHosts/`

---

## Step 4 – Load the Extension in Chrome

1. Open Chrome and navigate to `chrome://extensions`
2. Enable **Developer mode** (toggle in the top-right corner)
3. Click **Load unpacked**
4. Select the root `video-downloader-extension/` directory
5. The extension appears with a red VideoGrab Pro icon in the toolbar

---

## Step 5 – Update the Extension ID

The native messaging host manifest needs to trust your specific extension ID.

1. On the `chrome://extensions` page, find **VideoGrab Pro**
2. Copy the **ID** (a 32-character string like `abcdefghijklmnopqrstuvwxyz123456`)
3. Open the native manifest file for your OS:

   **Linux:**
   ```bash
   nano ~/.config/google-chrome/NativeMessagingHosts/com.videograb.native_host.json
   ```

   **macOS:**
   ```bash
   nano ~/Library/Application\ Support/Google/Chrome/NativeMessagingHosts/com.videograb.native_host.json
   ```

4. Replace `YOUR_EXTENSION_ID` with your actual extension ID:
   ```json
   "allowed_origins": ["chrome-extension://abcdefghijklmnopqrstuvwxyz123456/"]
   ```

5. Save and close.

> **Quick sed one-liner (Linux):**
> ```bash
> sed -i 's/YOUR_EXTENSION_ID/abcdefghijklmnopqrstuvwxyz123456/g' \
>   ~/.config/google-chrome/NativeMessagingHosts/com.videograb.native_host.json
> ```

---

## Step 6 – Verify the Installation

1. Click the VideoGrab Pro icon in the Chrome toolbar
2. The **green dot** in the top-right indicates the native host is connected
3. Navigate to any YouTube video – it should appear in the **Detected** tab

---

## Troubleshooting

### Red/grey status dot – Native host not connecting

- Confirm `native_host.py` is executable: `chmod +x backend/native_host.py`
- Confirm the manifest `path` field points to the correct absolute path
- Confirm the extension ID in the manifest matches the loaded extension
- Check the log file: `cat ~/.videograb_pro.log`

### "yt-dlp not installed" error

```bash
pip3 install yt-dlp
```

### Videos not detected on a page

- Click **Refresh** in the popup – the content script may not have run yet
- Some pages load videos dynamically; wait for the player to load fully
- For private YouTube videos, upload a `cookies.txt` file via the footer

### ffmpeg missing (audio merge fails)

yt-dlp requires ffmpeg to merge separate video and audio streams (common on YouTube).  
Install ffmpeg and ensure it's on your PATH.

### macOS – "Operation not permitted"

Grant Terminal (or your Python process) Full Disk Access in  
**System Preferences → Security & Privacy → Privacy → Full Disk Access**.
