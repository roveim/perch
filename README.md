# Perch — A new tab for familiar places

**Perch - 极简新标签页** · A quiet, privacy-first Chrome new tab extension that keeps the sites you actually use within reach.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-34a853.svg)](./manifest.json)
[![Version](https://img.shields.io/badge/Version-0.5.1-111111.svg)](https://github.com/roveim/perch/releases)

[Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [Releases](https://github.com/roveim/perch/releases) · [Privacy Policy](https://perch-privacy.pages.dev/) · [中文文档](#中文文档)

---

![Perch Home Preview](./docs/preview-home.png)

<details>
<summary>Manage sites &amp; Layout modal preview</summary>

![Perch Manage Sites Preview](./docs/preview-settings.png)

</details>

## Features

- **Naturally organized by category**: Built-in on-device categorization across 11 categories (`AI`, `Work`, `Design`, `Dev`, `Search`, `Media`, `Video`, `Learn`, `Tools`, `Shop`, `Other`) plus custom categories with inline rename, deletion, and drag-and-drop ordering.
- **Clean home layout**: Grouped mode displays up to 4 clean rows (overflow rolls into `Other`, up to 8 sites per row on desktop) with empty categories automatically hidden. Switch to a flat grid or toggle the bottom category filter bar anytime.
- **Manual or local recommendations**: Start with an empty manual list, or opt into rolling 30-day recommendations from your Chrome history on this device. Renders immediately from cache and silently refreshes visit counts and local favicons whenever you open or return to the tab.
- **Direct manipulation & quick actions**: Drag shortcuts to reorder or move across categories, with one-click **Restore order**. Hover any tile to see 30-day visit counts and open the `⋮` menu to edit name/URL, switch categories, hide for today, or ignore (with instant **Undo** and an **Ignored sites** restore list).
- **Respectful search**: Auto-focuses the search box using Chrome’s default search engine via `chrome.search`. Click the `Search` pill to optionally pick another engine (`Google`, `Bing`, `DuckDuckGo`, `Brave`, `Yahoo`, `Baidu`) for a single query without changing Chrome’s settings.
- **Native polish**: Automatic Light & Dark mode (`prefers-color-scheme`), HD local favicons (`/_favicon/?size=64`) with blank-icon detection and initial-letter fallback, and built-in localization (`en`, `zh_CN`, `zh_TW`).

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` | Focus the search box from anywhere on the page |
| Hold `Ctrl` | Show `1–9` shortcut badges on the first 9 tiles |
| `Ctrl + 1–9` | Open the corresponding shortcut in the current tab |
| `Ctrl + Shift + 1–9` | Open the corresponding shortcut in a new tab |
| `Esc` | Dismiss shortcut hints or close open menus |

## Installation

### From Chrome Web Store (Recommended)
Install directly from the [Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) *(available once store review completes)*.

### Manual / Unpacked Install (Chrome 115+)
1. Download the latest `Perch-Chrome-*.zip` from [GitHub Releases](https://github.com/roveim/perch/releases) and extract it to a permanent folder.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Open a new tab (`⌘T` / `Ctrl+T`). If Chrome asks whether to keep the change, choose **Keep it**.

> **Restoring Chrome’s default New Tab**: Disable or remove Perch at `chrome://extensions`.

## Permissions & Privacy

Perch is built with a strict Content Security Policy (`script-src 'self'; connect-src 'none'; form-action 'none'`). There is **no account, no backend, no analytics, and no network telemetry**. All data stays inside your local Chrome profile.

| Permission | Purpose |
| :--- | :--- |
| `history` | Optional. Only read when you opt into **Local recommendations**, sampling the rolling last 30 days of local visits on this device to suggest frequently visited public websites. Never read in manual mode and never uploaded. |
| `storage` | Saves your shortcuts, custom categories, layout preferences, ignored domains, and local visit count cache in `chrome.storage.local`. |
| `search` | Runs searches from the new tab search box using your Chrome default search engine via `chrome.search.query`. |
| `favicon` | Loads crisp website icons from Chrome’s local `/_favicon/` cache without making external icon requests. |

Full privacy policy: https://perch-privacy.pages.dev/

## Project Structure & Development

Perch uses zero build tools or external runtime dependencies—pure vanilla HTML, CSS, and ES Modules.

```text
.
├── manifest.json          # Chrome Extension Manifest V3 configuration
├── newtab.html            # New Tab markup, onboarding card, and Manage sites modal
├── style.css              # Light/Dark themes, grouped grid, and frosted-glass UI
├── app.mjs                # UI state, rendering, drag-and-drop, menus, and shortcuts
├── categories.mjs         # 11 built-in on-device category rules (domain + title)
├── ranking.mjs            # Rolling 30-day time bounds and URL normalization
├── recommendations.mjs    # Public-domain filtering and local history aggregation
├── site-names.mjs         # Short display title extraction from local history
├── pinned-order.mjs       # Stable slot-preserving order logic for dragged tiles
├── pinned-order.test.mjs  # Unit tests for pinned-order logic (Node test runner)
├── icons/                 # Perch extension icons (SVG + 16/32/48/128 PNG)
└── _locales/              # Localization bundles (en, zh_CN, zh_TW)
```

### Running Tests

Requires Node.js 18+:

```bash
node --test pinned-order.test.mjs
```

---

## 中文文档

**Perch - 极简新标签页** 是一个安静、克制的 Chrome 新标签页扩展，把你真正常用的网站放到手边。

### 核心特性

- **自动按分类整理**：内置 11 大类本地自动归类（AI / 工作 / 设计 / 开发 / 搜索 / 媒体 / 影音 / 学习 / 工具 / 购物 / 其他），支持自定义分类、行内重命名、删除与拖拽调整顺序。
- **清爽主页布局**：默认按分类分组展示，空分类自动隐藏；非空分类超过 4 个时，前 3 个独立成行、第 4 行自动汇总为「其他」，每行桌面端最多 8 个不折行。也可在「管理网站」随时切换为平铺模式，或开启底部分类筛选栏。
- **手动添加或本机实时推荐**：可从空列表手动维护，也可开启「按本机近 30 天访问历史自动推荐」。采用缓存秒开 + 后台静默重算机制，访问完网页切回新标签页时会自动刷新访问次数与最新 Favicon。
- **拖拽排序与卡片快捷菜单**：支持自由拖拽排序与跨分类拖拽，手动调整后可一键「恢复排序」；鼠标悬停任意网站卡片即可查看近 30 天访问次数，点击右上角「⋮」可编辑名称/网址、一键切换分类、今日隐藏或删除忽略（支持立即撤销，也可在「已忽略网站」中一键恢复）。
- **克制的搜索体验**：打开新标签页自动聚焦搜索框，默认调用 Chrome 当前默认搜索引擎；点击右侧「搜索」可单次切换 Google / Bing / DuckDuckGo / Brave / Yahoo / 百度，不修改 Chrome 默认设置。
- **原生质感与多语言**：自动适配浅色 / 深色模式、高清本地 Favicon（`/_favicon/?size=64` + 空白图标检测与首字母回退），并自动跟随 Chrome 语言切换英文 / 简体中文 / 繁體中文。

### 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `/` | 页面任意非输入区域一键聚焦搜索框 |
| 按住 `Ctrl` | 在前 9 个网站图标右上角显示 `1–9` 编号 |
| `Ctrl + 1–9` | 当前标签页直达对应编号网站 |
| `Ctrl + Shift + 1–9` | 新标签页打开对应编号网站 |
| `Esc` | 关闭快捷编号提示或弹出菜单 |

### 安装与更新

- **Chrome 商店安装（推荐）**：前往 [Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) 一键安装（待商店审核通过后开放）。
- **手动安装（Chrome 115+）**：从 [GitHub Releases](https://github.com/roveim/perch/releases) 下载最新版 `Perch-Chrome-*.zip` 并解压 → 地址栏打开 `chrome://extensions` → 开启右上角「开发者模式」→ 点击「加载已解压的扩展程序」选中包含 `manifest.json` 的目录即可。
- **恢复 Chrome 默认新标签页**：在 `chrome://extensions` 中禁用或移除 Perch 即可。

### 权限与隐私说明

Perch 采用严格的 CSP 策略（`connect-src 'none'`），**无账号、无后端、无统计追踪，不上传任何浏览记录**，所有数据仅保存在你本机的 Chrome 配置中：

- **`history`**：仅在你主动开启「自动推荐常用网站」时读取本机近 30 天访问记录，自动过滤内网、IP 与登录/静态噪点域名；手动模式下不读取历史记录。
- **`storage`**：在本地 `chrome.storage.local` 保存你的站点、分类、布局设置与访问次数缓存。
- **`search`**：通过 `chrome.search.query` 调用你的 Chrome 默认搜索引擎。
- **`favicon`**：通过 Chrome 本地 `/_favicon/` 接口读取已缓存的网站图标，不向第三方服务器发请求。

隐私政策：https://perch-privacy.pages.dev/

### 本地开发与测试

项目无任何构建依赖，直接修改源码并在 `chrome://extensions` 点击重新加载即可生效。运行单元测试（需 Node.js 18+）：

```bash
node --test pinned-order.test.mjs
```

## License

[MIT](./LICENSE) © 2026 roveim
