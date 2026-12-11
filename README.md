# Perch — A new tab for familiar places

**Perch - 极简新标签页** · A quiet, privacy-first Chrome new tab that keeps the sites you actually use within reach.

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

- **Smart categorization**: 11 built-in on-device categories (`AI`, `Work`, `Design`, `Dev`, `Search`, `Media`, `Video`, `Learn`, `Tools`, `Shop`, `Other`) plus custom categories with inline rename and drag ordering.
- **Clean home layout**: Grouped mode shows up to 4 rows (overflow merges into `Other`, up to 8 sites per row) with empty categories hidden. Switch to a flat grid or toggle the bottom category bar anytime.
- **Manual or local recommendations**: Start with an empty list, or opt into rolling 30-day recommendations from Chrome history on this device. Renders instantly from cache and refreshes counts and local favicons when you return to the tab.
- **Direct controls**: Drag shortcuts to reorder or move across categories, with one-click **Restore order**. Hover any tile for visit counts and the `⋮` menu (edit name/URL, switch category, hide for today, or ignore with Undo).
- **Respectful search & native polish**: Uses Chrome’s default search engine (click `Search` to pick another for a single query), automatic Light & Dark mode, HD local favicons (`/_favicon/?size=64`), and built-in `en` / `zh_CN` / `zh_TW` localization.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` | Focus the search box |
| Hold `Ctrl` | Show `1–9` shortcut badges on the first 9 tiles |
| `Ctrl + 1–9` | Open shortcut in the current tab (`Ctrl + Shift + 1–9` in a new tab) |
| `Esc` | Dismiss hints or close menus |

## Installation

- **Chrome Web Store (Recommended)**: Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) *(available once review completes)*.
- **Manual (Chrome 115+)**: Download `Perch-Chrome-*.zip` from [Releases](https://github.com/roveim/perch/releases), extract it, open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**. Disable or remove Perch there anytime to restore Chrome’s default new tab.

## Permissions & Privacy

Built with a strict CSP (`script-src 'self'; connect-src 'none'`). No account, no backend, no analytics—everything stays in your Chrome profile.

| Permission | Purpose |
| :--- | :--- |
| `history` | Optional. Read only when **Local recommendations** is enabled (rolling 30 days on this device). Never read in manual mode and never uploaded. |
| `storage` | Stores shortcuts, categories, layout preferences, ignored domains, and local visit cache in `chrome.storage.local`. |
| `search` | Submits searches using Chrome’s default search engine via `chrome.search.query`. |
| `favicon` | Reads cached website icons from Chrome’s local `/_favicon/` API with no external requests. |

Privacy Policy: https://perch-privacy.pages.dev/

## Development

Vanilla HTML, CSS, and ES Modules—no build step or runtime dependencies. Run unit tests (Node.js 18+):

```bash
node --test pinned-order.test.mjs
```

---

## 中文文档

**Perch - 极简新标签页**，一个安静、克制的 Chrome 新标签页扩展，把你真正常用的网站放到手边。

### 核心特性

- **自动分类整理**：内置 11 大类本地自动归类（AI / 工作 / 设计 / 开发 / 搜索 / 媒体 / 影音 / 学习 / 工具 / 购物 / 其他），支持自定义分类、行内重命名与拖拽排序。
- **清爽主页布局**：默认按分类分组展示，空分类自动隐藏；最多 4 组（超出自动汇总为「其他」）、每行最多 8 个不折行，也可在「管理网站」一键切换平铺或开启底部分类栏。
- **手动或本机实时推荐**：可从空列表手动管理，也可开启「按本机近 30 天访问历史自动推荐」。缓存秒开，切回新标签页时自动刷新访问次数与高清本地 Favicon。
- **快捷操作与搜索**：支持跨分类拖拽与一键「恢复排序」；悬停卡片查看访问次数，点右上角「⋮」编辑名称/网址、换分类、今日隐藏或删除忽略（支持撤销）；默认跟随 Chrome 搜索（点「搜索」可单次切换其他引擎），自动适配深浅色模式。

### 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `/` | 一键聚焦搜索框 |
| 按住 `Ctrl` | 在前 9 个站点右上角显示 `1–9` 编号 |
| `Ctrl + 1–9` | 当前页直达对应网站（`Ctrl + Shift + 1–9` 新标签页打开） |
| `Esc` | 关闭提示或菜单 |

### 安装与隐私

- **安装**：前往 [Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) 安装，或从 [Releases](https://github.com/roveim/perch/releases) 下载 `Perch-Chrome-*.zip` 解压后在 `chrome://extensions` 中加载。
- **隐私**：严格遵循 `connect-src 'none'`，所有数据仅保存在本地 Chrome 配置——无账号、无后端、无追踪，浏览历史绝不上传。详情见 [隐私政策](https://perch-privacy.pages.dev/)。

## License

[MIT](./LICENSE) © 2026 roveim
