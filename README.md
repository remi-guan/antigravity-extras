[中文](README_ZH.md) · **English**

# Antigravity Extras

Extra desktop features for **Google Antigravity** — dual chat avatars (assistant on the left, yours on the right), an in-app **Settings › Appearance** control panel, native macOS app icon masking, and enriched completion notifications, with daily automated compatibility checks.

> Currently supports **macOS**. Windows and Linux support can be added in the same repository without splitting projects.

| Dual Avatars | Settings › Appearance | Custom macOS Icon |
| :---: | :---: | :---: |
| ![Assistant and user avatars in chat](docs/images/demo-chat.jpg) | ![Live controls inside Settings > Appearance](docs/images/demo-appearance.jpg) | ![Custom macOS Dock icon](docs/images/demo-icon.jpg) |

## Install

### Option 1 — Ask your AI (fastest)

Paste this prompt into Antigravity, Claude Code, or Codex:

```text
Install https://github.com/remi-guan/antigravity-extras for me on this Mac: clone it or download the latest GitHub Release, run install.sh against my installed Antigravity app, ask me which images to use for my assistant avatar and user avatar if needed, and verify the signed bundle passes codesign --verify --strict --deep.
```

### Option 2 — Download the latest Release

Grab `antigravity-extras-v*-agy-*-macos.tar.gz` from [Releases](https://github.com/remi-guan/antigravity-extras/releases) — no TypeScript build step or manual patching required.

```sh
tar -xzf antigravity-extras-v*-agy-*-macos.tar.gz
cd antigravity-extras-v*-agy-*
sh ./install.sh
```

> Releases ship only the lightweight `antigravity-extras` patcher and runtime (no proprietary Google binaries are redistributed). `install.sh` checks compatibility with your local `Antigravity.app`, backs up any previous bundle, patches safely, and verifies the signature.

### Option 3 — From source

Requires macOS, Node.js >= 22, and Xcode Command Line Tools (`swift`, `codesign`).

```sh
git clone https://github.com/remi-guan/antigravity-extras.git
cd antigravity-extras
sh ./install.sh
```

Open **`~/Applications/Antigravity Extras.app`**, then go to **Settings › Appearance** to pick images, adjust sizes/radius/backgrounds, and toggle reply notifications live (saved to `~/.gemini/antigravity-extras/config.json`).

## Features

| Feature | What it does |
| --- | --- |
| **Assistant Avatar** | Adds a configurable avatar to the left of each final AI reply without covering tool logs or code. |
| **Your Avatar** | Adds a configurable avatar to the right of your messages (rendered outside `overflow: hidden` so bubbles never clip). |
| **Settings › Appearance UI** | Native-styled card injected directly into Appearance using live theme CSS variables — pick images, adjust size/radius/background, toggle notifications, saved immediately via Electron IPC. |
| **Custom App Icon** | Masks any local PNG/JPG/WebP to the stock macOS icon silhouette (`swift/app-icon.swift`), generates a full `.icns`, and checks `Assets.car` before archiving. |
| **Enriched Notifications** | Extracts only the final completed model reply from `transcript.jsonl` (never thinking traces or tool calls). Supports optional sidecar title/suppression rules via config. |
| **Safe ASAR Rebuilds** | Verifies input header checksums, supports multi-block SHA-256 integrity, refuses accidental version downgrades, preserves entitlements (`--entitlements - --xml`), and runs `codesign --verify --strict --deep`. |

## Automated Compatibility CI

A scheduled GitHub Actions workflow (`.github/workflows/auto-release.yml`) checks the official Antigravity macOS manifest daily:

1. Detects any new Antigravity version and downloads it inside an `ubuntu-latest` runner with SHA-512 verification.
2. Runs unit tests, `doctor` compatibility checks (`ipcHandlers.js` anchors and ASAR integrity; macOS-only `Assets.car` check runs locally inside `install.sh`), and a `--dry-run` ASAR rebuild.
3. Publishes a lightweight GitHub Release (`v<pkg>-agy-<version>`, containing `dist/` + `install.sh` + `compat.json`) when compatible, or opens a GitHub Issue automatically if Google changes an anchor.

## CLI Reference

```sh
node dist/cli.js check                        # Validate config.json
node dist/cli.js doctor --app /Applications/Antigravity.app
node dist/cli.js check-update                 # Check latest official version
node dist/cli.js build --dry-run              # Test ASAR patch in memory
node dist/cli.js build --install              # Build, verify, back up, and install
```

Useful flags for `build`: `--source <path>`, `--dest <path>`, `--display-name <name>`, `--no-icon`, `--allow-downgrade`.

## License

[MIT](LICENSE) © 2026 remi-guan.

Avatar style-mount concept adapted from [016/Antigravity-Better](https://github.com/016/Antigravity-Better) (MIT). If you are looking for the single-HTML IDE `workbench.html` mod instead, check out that repository.

Antigravity Extras is an unofficial community project. Google and Antigravity are trademarks of their respective owners.

## Image Credits

The preview screenshots in `docs/images/` use the following avatars strictly for visual demonstration (neither image is bundled with the installer):

- **Assistant avatar (Gemini-chan):** Character concept inspired by **ZipZipPipe** and the open LLM-chan community (CC BY-NC-SA 4.0). Specific illustration artist attribution is pending confirmation — please open an issue if you are the artist or have the original link.
- **User avatar:** Personal profile avatar used by `remi-guan` (pink peaked-cap anime portrait, resembling a Remilia Scarlet fan illustration from *Touhou Project*). Original artist attribution is pending confirmation — please open an issue if you are the artist or have the original link.
- **UI theme in chat screenshot:** [Gemini-chan Elements](https://github.com/OrangeOrcaDraws/gemini-chan-theme) by **@OrangeOrcaDraws**.
