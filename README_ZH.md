**中文** · [English](README.md)

# Antigravity Extras

给 **Google Antigravity** 桌面版增加实用扩展功能：双侧对话头像（左侧 AI 头像 + 右侧你的头像）、内置 **Settings › Appearance** 图形设置面板、macOS 原生风格应用图标遮罩、完成通知正文摘要，并配有每日自动兼容性检查与 Release 工作流。

> 目前支持 **macOS**；后续扩展 Windows / Linux 也会直接留在同一个仓库里维护。

| 双侧对话头像 | Settings › Appearance 图形设置 | 自定义 macOS 图标 |
| :---: | :---: | :---: |
| ![双侧对话头像实拍](docs/images/demo-chat.jpg) | ![Appearance 设置面板实拍](docs/images/demo-appearance.jpg) | ![Dock 自定义猫猫图标实拍](docs/images/demo-icon.jpg) |

## 安装

### 方式一：让 AI 帮你装（推荐）

直接把下面这段话丢给 Antigravity、Claude Code 或 Codex：

```text
帮我在这台 Mac 上安装 https://github.com/remi-guan/antigravity-extras：克隆仓库或下载最新 Release，针对我本机的 Antigravity.app 运行 install.sh；如果需要，先问我想把哪两张图设成 AI 头像和我的头像；最后确认签名通过 codesign --verify --strict --deep。
```

### 方式二：下载最新 Release

直接前往 [Releases](https://github.com/remi-guan/antigravity-extras/releases) 下载 `antigravity-extras-v*-agy-*-macos.tar.gz`，无需自己装 TypeScript 或手动打包：

```sh
tar -xzf antigravity-extras-v*-agy-*-macos.tar.gz
cd antigravity-extras-v*-agy-*
sh ./install.sh
```

> Release 只包含轻量化补丁工具与运行时（不重新分发 Google 官方闭源 App）。`install.sh` 会自动检查本地 `Antigravity.app` 兼容性、备份旧版、完成打包并校验签名。

### 方式三：从源码安装

需要 macOS、Node.js >= 22 及 Xcode Command Line Tools（`swift`、`codesign`）。

```sh
git clone https://github.com/remi-guan/antigravity-extras.git
cd antigravity-extras
sh ./install.sh
```

安装完成后打开 **`~/Applications/Antigravity Extras.app`**，进入 **Settings › Appearance** 即可可视化开关头像、选本地图片、调尺寸/圆角/底色以及通知兜底文案，改动会实时写入 `~/.gemini/antigravity-extras/config.json` 并立即生效。

## 功能一览

| 功能 | 说明 |
| --- | --- |
| **AI 回复头像** | 在每条正式回复左侧显示可配置头像，自动适配宽窄分栏，不覆盖工具日志和代码块。 |
| **你的消息头像** | 在你发送的每条消息右侧显示可配置头像（挂载在气泡外框上，不会被 `overflow: hidden` 裁掉）。 |
| **Appearance 图形设置页** | 直接嵌入 **Settings › Appearance**，复用原生主题 CSS 变量融入深浅主题；支持原生选图弹窗、实时滑块调节和 IPC 即时保存。 |
| **自定义 App 图标** | 按原版 macOS 图标轮廓做高质量遮罩合成（`swift/app-icon.swift`），生成完整 `.icns` 并在归档 `Assets.car` 前检查异常资源。 |
| **通知正文摘要** | 拦截完成通知并从 `transcript.jsonl` 仅提取最后一条正式回复（绝不泄露思考过程或工具输出），支持可选 sidecar 标题与过滤规则。 |
| **安全 ASAR 重打包** | 校验原始头部哈希、支持多 block SHA-256、默认拒绝版本降级、完整保留 `entitlements`（`--entitlements - --xml`），并执行 `codesign --verify --strict --deep`。 |

## 自动兼容性检查与发布

仓库配置了每日定时的 GitHub Actions（`.github/workflows/auto-release.yml`）：

1. 每天检查官方 Antigravity macOS 更新清单，发现新版后在 `ubuntu-latest` 下载并校验 SHA-512。
2. 自动运行单元测试、`doctor` 兼容体检（`ipcHandlers.js` 锚点与 ASAR 哈希；`Assets.car` 检查在用户本机执行 `install.sh` 时把关）以及 `--dry-run` 打包验证。
3. 验证通过自动发布轻量化 GitHub Release（`v<工具版本>-agy-<官方版本>`，含 `dist/` + `install.sh` + `compat.json`）；若上游改动导致兼容失败，自动开 Issue 提醒修复。

## 常用 CLI 命令

```sh
node dist/cli.js check                                    # 校验 config.json
node dist/cli.js doctor --app /Applications/Antigravity.app
node dist/cli.js check-update                             # 查询官方最新版本
node dist/cli.js build --dry-run                          # 仅在内存中测试打包
node dist/cli.js build --install                          # 构建、校验、备份并安装
```

`build` 常用参数：`--source <path>`、`--dest <path>`、`--display-name <name>`、`--no-icon`、`--allow-downgrade`。

## 协议与致谢

[MIT](LICENSE) © 2026 remi-guan。

头像样式挂载思路参考了 [016/Antigravity-Better](https://github.com/016/Antigravity-Better)（MIT）；如果你需要的是基于单 HTML 文件修改 IDE 版 `workbench.html` 的方案，请移步原项目。

本项目为非官方社区工具，Google 和 Antigravity 为其各自所有者的商标。

## 图片出处

`docs/images/` 中的演示截图仅用于界面效果展示，安装包本身不包含任何头像图片：

- **AI 示例头像（Gemini-chan）：** 角色设定源自 **ZipZipPipe** 及开源 LLM-chan 社区（CC BY-NC-SA 4.0）的 Gemini 拟人猫娘形象；该张具体插画的原作者链接待补充，如原作者看到欢迎提 Issue 补注或联系移除。
- **用户示例头像：** `remi-guan` 的个人常用头像（粉色军帽紫发敬礼风格插画，形象接近《东方 Project》蕾米莉亚·斯卡蕾特同人）；原画师出处待确认，如原作者看到欢迎提 Issue 补注或联系移除。
- **聊天截图背景主题：** [@OrangeOrcaDraws 的 Gemini-chan Elements](https://github.com/OrangeOrcaDraws/gemini-chan-theme)。
