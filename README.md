# Perch

A quiet Chrome new tab that puts the sites you actually use within reach. Start with an empty manual list, or opt into recommendations based on your own Chrome history on this device.

## Highlights

- **Grouped by category, one clean row per group**: Built-in on-device categorization across 11 categories (AI, Work, Design, Dev, Search, Media, Video, Learn, Tools, Shop, Other) plus custom categories. Empty categories stay hidden; when more than 4 categories have sites, the top 3 show individually and the rest roll into a single Other row (up to 8 sites per row on desktop).
- **Real-time rolling 30-day ranking**: In local recommendation mode, Perch renders instantly from cache and quietly refreshes rolling 30-day local visit counts (including today's visits) on this device.
- **Apple-style frosted Settings & quick card menu**: Two-tab Settings modal (`Sites` / `Layout & Categories`), drag-and-drop category pill ordering, inline rename, cross-category tile dragging, and a `⋮` hover menu on every tile to edit name/URL, switch category, hide for today, or ignore (with instant Undo).
- **Keyboard-first navigation**: Search box auto-focuses on new tab; press `/` anytime to jump back to search. Hold **Control** to reveal `1`–`9` shortcut badges (`Control + 1~9` opens in current tab, `Control + Shift + 1~9` opens in a new tab).
- **Localized**: Follows Chrome UI language automatically (`en`, `zh_CN`, `zh_TW`).

## Search and privacy

- Search uses Chrome's default search engine via `chrome.search.query`. You can optionally pick another engine for a single query without changing Chrome's default setting.
- On opt-in, Perch samples the rolling last 30 days of local visits on this device and filters out internal/private domains, IP addresses, and auth/CDN noise subdomains. Manual mode does not read Chrome history.
- Icons use Chrome's local `/_favicon/` API (`size=64`) with automatic blank-icon detection and initial-letter fallback — no external favicon requests.
- Settings, shortcuts, and cached counts stay strictly in your Chrome profile (`connect-src 'none'`). There is no account, backend, or analytics.

## 中文说明

Perch 是一个极简的 Chrome 新标签页扩展，界面自动跟随 Chrome 语言（英文 / 简体中文 / 繁体中文）。

- **按分类分组展示**：内置 11 大类本地自动归类（AI / 工作 / 设计 / 开发 / 搜索 / 媒体 / 影音 / 学习 / 工具 / 购物 / 其他）并支持自定义分类、拖拽调整分类顺序；主页最多展示 4 组（超出自动汇总为末行「其他」），每行最多 8 个不折行。
- **实时滚动近 30 天统计**：开启「按本机历史推荐」后，缓存秒开并后台实时重算近 30 天（含当天）本机访问次数，不上传任何历史记录。
- **快捷操作与键盘直达**：搜索框自动聚焦，按 `/` 随时跳回搜索；按住 `Ctrl` 显示 `1–9` 编号，`Ctrl + 1~9` 当前页直达，`Ctrl + Shift + 1~9` 新标签页打开；悬停卡片右上角「⋮」可编辑名称/网址、改分类、今日隐藏或删除忽略（支持撤销）。
