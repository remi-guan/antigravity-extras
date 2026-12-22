#!/bin/sh
set -eu

# Antigravity Extras installer (macOS).
# Works both from a cloned repository and from an extracted GitHub Release archive.

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CONFIG_DIR="${HOME}/.gemini/antigravity-extras"
CONFIG_FILE="${CONFIG_DIR}/config.json"
SOURCE_APP="/Applications/Antigravity.app"

for arg in "$@"; do
  case "$arg" in
    --source=*) SOURCE_APP="${arg#--source=}" ;;
  esac
done

if [ ! -d "$SOURCE_APP" ]; then
  echo "Antigravity app not found at: $SOURCE_APP" >&2
  echo "Install Google Antigravity first, or pass --source=/path/to/Antigravity.app" >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js >= 22 is required. Install it from https://nodejs.org/ or via Homebrew (brew install node)." >&2
  exit 1
fi

cd "$SCRIPT_DIR"

if [ ! -f "dist/cli.js" ]; then
  echo "Building antigravity-extras..."
  npm install --no-audit --no-fund
  npm run build
fi

mkdir -p "$CONFIG_DIR"
if [ ! -f "$CONFIG_FILE" ]; then
  cp "config.example.json" "$CONFIG_FILE"
  echo "Created starter config at $CONFIG_FILE"
fi

echo "Checking app compatibility..."
node dist/cli.js doctor --app "$SOURCE_APP"

echo "Building and installing Antigravity Extras..."
node dist/cli.js build --config "$CONFIG_FILE" --source "$SOURCE_APP" --install "$@"

echo "Done. Open ~/Applications/Antigravity Extras.app and configure avatars in Settings > Appearance."
