# Perch

**A new tab for familiar places.** · **极简新标签页**

[Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [Releases](https://github.com/roveim/perch/releases) · [Privacy Policy](https://perch-privacy.pages.dev/) · [中文](#中文)

![Perch Preview](./docs/preview-home.png)

<details>
<summary>Manage sites preview</summary>

![Perch Manage Sites](./docs/preview-settings.png)

</details>

## Features

- **Organized by category**: 11 built-in categories plus custom categories with inline rename and drag ordering. Up to 4 clean rows on the home screen (8 sites per row), or switch to a flat grid anytime.
- **Manual or local-first recommendations**: Start with an empty list, or opt into rolling 30-day recommendations from Chrome history on this device. Refreshes visit counts and local favicons automatically when you return to the tab.
- **Direct controls**: Drag to reorder or move across categories. Hover any tile to see visit counts and open `⋮` to edit name/URL, switch categories, hide for today, or ignore (with Undo).
- **Respectful search**: Follows Chrome’s default search engine (click `Search` to switch for a single query). Light & Dark mode, localized in `en`, `zh_CN`, and `zh_TW`.

## Shortcuts

| Key | Action |
| :--- | :--- |
| `/` | Focus search |
| `Ctrl` (hold) | Show `1–9` shortcut badges |
| `Ctrl + 1–9` | Open shortcut (`Ctrl + Shift + 1–9` in new tab) |
| `Esc` | Dismiss hints or menus |

## Install

- **Chrome Web Store**: [Install Perch](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) *(once review completes)*
- **Manual (Chrome 115+)**: Download `Perch-Chrome-*.zip` from [Releases](https://github.com/roveim/perch/releases), extract it, open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.

## Privacy

- All data stays in your local Chrome profile (`connect-src 'none'`). No account, no backend, no analytics.
- Local history is only read when you opt into recommendations and is never uploaded.
- Icons use Chrome’s local `/_favicon/` cache—no third-party icon requests.

---

## 中文

**Perch - 极简新标签页**，把你真正常用的网站放到手边。

- **自动分类**：内置 11 大类并支持自定义分类与拖拽排序；主页最多 4 组、每行最多 8 个不折行，也可随时切换平铺。
- **手动或本机推荐**：支持空列表手动添加，或按本机近 30 天访问自动推荐；切回新标签页时自动刷新访问次数与本地高清 Favicon。
- **快捷直达**：打开即聚焦搜索（默认跟随 Chrome 搜索，点「搜索」可单次换用其他引擎）；按 `/` 搜索，按住 `Ctrl + 1–9` 直达网站（`Ctrl + Shift + 1–9` 新标签页打开）。
- **隐私优先**：所有数据只留在当前浏览器——无账号、无追踪、不上传浏览记录。

**安装**：前往 [Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) 安装，或从 [Releases](https://github.com/roveim/perch/releases) 下载压缩包解压后在 `chrome://extensions` 中加载。

## License

[MIT](./LICENSE)
