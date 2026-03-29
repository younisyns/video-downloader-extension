#!/usr/bin/env bash
# VideoGrab Pro – Native Host Installer
# Installs Python dependencies and registers the native messaging manifest.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_SCRIPT="$SCRIPT_DIR/native_host.py"
HOST_NAME="com.videograb.native_host"

echo "================================================"
echo " VideoGrab Pro – Native Host Installer"
echo "================================================"
echo ""

# ── 1. Check Python ───────────────────────────────────────────────────────────
if command -v python3 &>/dev/null; then
  PYTHON=$(command -v python3)
elif command -v python &>/dev/null; then
  PYTHON=$(command -v python)
else
  echo "ERROR: Python 3.8+ is required but not found in PATH."
  exit 1
fi

PYTHON_VERSION=$("$PYTHON" -c "import sys; print('%d.%d' % sys.version_info[:2])")
echo "Using Python: $PYTHON ($PYTHON_VERSION)"

# ── 2. Install Python dependencies ───────────────────────────────────────────
echo ""
echo "Installing Python dependencies…"
"$PYTHON" -m pip install --upgrade -r "$SCRIPT_DIR/requirements.txt" || {
  echo "WARNING: pip install failed. Try running manually:"
  echo "  $PYTHON -m pip install yt-dlp"
}

# ── 3. Make native_host.py executable ────────────────────────────────────────
chmod +x "$HOST_SCRIPT"
echo "Made $HOST_SCRIPT executable."

# ── 4. Build the native messaging manifest JSON ──────────────────────────────
MANIFEST_JSON=$(cat <<EOF
{
  "name": "$HOST_NAME",
  "description": "VideoGrab Pro Native Messaging Host",
  "path": "$HOST_SCRIPT",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://YOUR_EXTENSION_ID/"
  ]
}
EOF
)

# ── 5. Determine install paths ────────────────────────────────────────────────
OS_TYPE="$(uname -s)"

install_manifest() {
  local dir="$1"
  mkdir -p "$dir"
  echo "$MANIFEST_JSON" > "$dir/$HOST_NAME.json"
  echo "  Installed manifest → $dir/$HOST_NAME.json"
}

echo ""
echo "Installing native messaging manifests…"

if [[ "$OS_TYPE" == "Darwin" ]]; then
  # macOS – Google Chrome
  install_manifest "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
  # macOS – Chromium
  install_manifest "$HOME/Library/Application Support/Chromium/NativeMessagingHosts"

elif [[ "$OS_TYPE" == "Linux" ]]; then
  # Linux – Google Chrome
  install_manifest "$HOME/.config/google-chrome/NativeMessagingHosts"
  # Linux – Chromium
  install_manifest "$HOME/.config/chromium/NativeMessagingHosts"
  # Linux – Chrome (alternative path)
  install_manifest "$HOME/.config/google-chrome-beta/NativeMessagingHosts" 2>/dev/null || true

else
  echo "Unsupported OS: $OS_TYPE"
  echo "Please manually place the manifest JSON in the appropriate NativeMessagingHosts directory."
  echo ""
  echo "Manifest content:"
  echo "$MANIFEST_JSON"
  exit 1
fi

# ── 6. Remind user to update extension ID ────────────────────────────────────
echo ""
echo "================================================"
echo " IMPORTANT: Update your extension ID!"
echo "================================================"
echo ""
echo "The manifest files contain placeholder 'YOUR_EXTENSION_ID'."
echo "To find your extension ID:"
echo "  1. Load the extension in Chrome (chrome://extensions → Developer mode → Load unpacked)"
echo "  2. Copy the Extension ID shown on the card."
echo "  3. Replace 'YOUR_EXTENSION_ID' in the manifest files with the real ID, e.g.:"
echo ""
echo "     sed -i 's/YOUR_EXTENSION_ID/abcdefghijklmnopqrstuvwxyz123456/g' \\"

if [[ "$OS_TYPE" == "Darwin" ]]; then
  echo "       \"$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts/$HOST_NAME.json\""
else
  echo "       \"$HOME/.config/google-chrome/NativeMessagingHosts/$HOST_NAME.json\""
fi

echo ""
echo "  4. Reload the extension (click the refresh icon on chrome://extensions)."
echo "  5. Click the VideoGrab Pro icon and verify the green status dot appears."
echo ""
echo "Installation complete!"
