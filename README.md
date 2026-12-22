# antigravity-better-mac

TypeScript toolkit to customize the **macOS Google Antigravity desktop app** (`Antigravity.app`) via safe `app.asar` patching — zero hardcoded images, colors, sizes, or personal notification filters.

> Looking for the single-HTML IDE `workbench.html` mod instead? See [016/Antigravity-Better](https://github.com/016/Antigravity-Better) (whose avatar style-mount concept inspired this project).

## Features

- **Configurable reply avatar** (`src/runtime/avatar.ts`) — inject any local PNG/JPG/WebP avatar with custom size, gap, radius, background, and border color. Automatically adapts between inline padding and gutter layout as panes resize.
- **Native macOS app icon masking** (`swift/app-icon.swift`, `src/icon.ts`) — masks your chosen image into the source app's icon silhouette, builds a full `.icns`, and checks `Assets.car` before archiving so unexpected resources never break silently.
- **Enriched completion notifications** (`src/runtime/notice.ts`) — reads only the final completed model response from `transcript.jsonl` (never thinking traces or tool calls), retries partial flushes, and supports optional sidecar state/title/suppression rules purely via config.
- **Safe staged ASAR rebuilds** (`src/asar.ts`, `src/builder.ts`) — verifies input header checksums, supports multi-block SHA-256 integrity hashes, signs the staged bundle with ad-hoc `codesign`, runs `--verify --strict --deep`, and backs up the previous bundle on `--install`.

## Quick Start

Requires macOS, Node.js >= 22, and Xcode Command Line Tools (`swift`, `codesign`).

```bash
npm install
npm run build
npm test

# Create ~/.gemini/antigravity-better/config.json from config.example.json
node dist/cli.js init
```

Edit `~/.gemini/antigravity-better/config.json` to point `avatar.source` / `icon.source` to your local image and tweak colors, sizes, or notification settings.

```bash
# Validate config only
node dist/cli.js check

# Dry-run ASAR patch in memory without writing an app bundle
node dist/cli.js build --dry-run

# Build, verify, back up existing destination, and install (refuses to downgrade by default)
node dist/cli.js build --install

# Re-patch an existing newer bundle in place without touching its app icon
node dist/cli.js build --source "~/Applications/Antigravity Better.app" --no-icon --install
```

Restart the installed `Antigravity Better.app` to apply changes.

## 中文说明

面向 macOS 桌面版 **Antigravity.app** 的 TypeScript 定制工具，把原本分散的 Python / JS 补丁重构成统一配置驱动的工程：

- 所有头像路径、尺寸、圆角、底色、边框色、通知文案与可选 sidecar 过滤规则均通过 `~/.gemini/antigravity-better/config.json` 配置，不再写死。
- 构建时会先复制原版 `Antigravity.app` 到临时目录，重算 ASAR 哈希、合成 `.icns` 图标并完成 `codesign --verify --strict --deep` 校验，再备份旧版并安装到目标路径。
- 私人图片、`config.json` 和 `.plist` 默认被 `.gitignore` 忽略，方便直接开源或自用维护。

## Development

```bash
npm run typecheck
npm run build
npm test
```

## License

MIT — see [LICENSE](LICENSE). Avatar style-mount concept adapted from [016/Antigravity-Better](https://github.com/016/Antigravity-Better) (MIT).
