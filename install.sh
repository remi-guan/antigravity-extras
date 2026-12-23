#!/bin/sh
set -eu

# Antigravity Extras installer (macOS).
# Works both from a cloned repository and from an extracted GitHub Release archive.

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CONFIG_DIR="${HOME}/.gemini/antigravity-extras"
CONFIG_FILE="${CONFIG_DIR}/config.json"
SOURCE_APP="/Applications/Antigravity.app"
EXTRA_ARGS=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --source=*)
      SOURCE_APP="${1#--source=}"
      shift
      ;;
    --source)
      if [ "$#" -lt 2 ]; then
        echo "Flag --source requires a path" >&2
        exit 1
      fi
      SOURCE_APP="$2"
      shift 2
      ;;
    *)
      # Preserve additional flags safely without reparsing --source.
      EXTRA_ARGS="${EXTRA_ARGS} \"$1\""
      shift
      ;;
  esac
done

if [ ! -d "$SOURCE_APP" ]; then
  echo "Antigravity app not found at: $SOURCE_APP" >&2
  echo "Install Google Antigravity first, or pass --source /path/to/Antigravity.app" >&2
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
eval "node dist/cli.js build --config \"\$CONFIG_FILE\" --source \"\$SOURCE_APP\" --install ${EXTRA_ARGS}"

echo "Done. Open ~/Applications/Antigravity Extras.app and configure avatars in Settings > Appearance."
echo "Tip: after changing your assistant avatar, re-run install.sh with icon.enabled=true to refresh the Dock icon."
