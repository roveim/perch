# Perch — A new tab for familiar places

**Perch - 极简新标签页** · A quiet Chrome new tab that keeps the sites you actually use within reach.

![Perch Home Preview](./docs/preview-home.png)

<details>
<summary>Manage sites &amp; Layout modal preview</summary>

![Perch Manage Sites Preview](./docs/preview-settings.png)

</details>

## Highlights

- **Naturally organized by category**: 11 built-in on-device categories (`AI`, `Work`, `Design`, `Dev`, `Search`, `Media`, `Video`, `Learn`, `Tools`, `Shop`, `Other`) plus custom categories with drag-and-drop ordering and inline rename. Shows up to 4 clean rows (up to 8 sites per row on desktop), or switch to a flat grid anytime.
- **Local-first & real-time**: Start manually with an empty list, or opt into rolling 30-day recommendations from your Chrome history on this device. Renders instantly from cache and quietly refreshes visit counts and local favicons when you return to the tab.
- **Keyboard-first**: Search box auto-focuses using Chrome’s default search engine (click the `Search` pill to switch engines for a single query). Press `/` to focus search, or hold `Ctrl + 1–9` to open shortcuts immediately (`Ctrl + Shift + 1–9` in a new tab).
- **Quick controls**: Hover any tile to see visit counts and open the `⋮` menu to edit name/URL, switch categories, hide for today, or ignore (with instant Undo). Open **Manage sites** for the two-tab settings modal.
- **Localized**: Follows Chrome UI language automatically (`en`, `zh_CN`, `zh_TW`).

## Install

- **Chrome Web Store**: [Perch on Chrome Web Store](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) *(available once review completes)*
- **Manual / Unpacked**: Download the latest `Perch-Chrome-*.zip` from [Releases](https://github.com/roveim/perch/releases), extract it, open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.

## Privacy

- All shortcuts, categories, visit counts, and settings stay strictly in your Chrome profile (`connect-src 'none'`).
- No account, no backend, no analytics, and no browsing history is ever uploaded.
- Icons use Chrome’s local `/_favicon/` API (`size=64`) with blank-icon detection and initial-letter fallback.
- Privacy Policy: https://perch-privacy.pages.dev/

---

## 中文说明（Perch - 极简新标签页）

Perch 是一个安静、克制的 Chrome 新标签页，把你真正常用的网站放到手边。

- **自动分类，整齐不乱**：内置 11 大类本地自动归类（AI / 工作 / 设计 / 开发 / 搜索 / 媒体 / 影音 / 学习 / 工具 / 购物 / 其他），支持自定义分类、行内重命名、拖拽分类顺序与跨分类拖拽；主页最多 4 组、每行最多 8 个不折行，也可在「管理网站」一键切换为平铺模式。
- **本地实时统计**：可从空列表手动添加，或开启「按本机近 30 天访问历史自动推荐」（实时包含当天访问，缓存秒开，访问网页切回标签页时自动刷新访问次数与高清 Favicon）。
- **键盘快捷直达**：打开新标签页自动聚焦搜索框（默认跟随 Chrome 搜索引擎，点击右侧「搜索」可单次切换其他引擎）；按 `/` 随时聚焦搜索，按住 `Ctrl + 1–9` 当前页直达，`Ctrl + Shift + 1–9` 新标签页打开。
- **隐私优先**：所有数据只留在当前浏览器——无账号、无追踪、不上传浏览记录。
