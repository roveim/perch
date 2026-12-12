# Perch

A new tab for familiar places. Open Chrome, start a search, or jump straight to a favorite site.

[Add to Chrome](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [中文介绍](#中文介绍) · [Privacy policy](./PRIVACY.md) · [MIT license](./LICENSE)

![Perch in English with a grid of shortcuts and category filters](./docs/preview-grid.png)

## Make it yours

- **Choose your sites.** Start with a blank page or turn on suggestions based on the last 30 days of Chrome history on this device.
- **Find a site faster.** Use the grid with category filters, or group shortcuts in rows. Drag a site to move it. Create and rename categories to fit your routine.
- **Keep the list useful.** Hover over a shortcut to see estimated visits. Open its menu to edit, hide it for today or stop future suggestions. Undo is available.
- **Search your way.** Press `/` to focus the search box. Use Chrome’s default search engine or pick another for one search. Press `Esc` to close a menu.

Grouped mode shows up to four rows with up to eight sites per row. Empty categories stay hidden. When more than four categories have sites, the last row combines the remaining groups under **Other**.

## Privacy and permissions

Perch works without an account, a backend or analytics. It stores shortcuts and preferences in your Chrome profile. Searches go to the engine you select. [Read the full policy](./PRIVACY.md).

| Permission | What Perch uses it for |
| --- | --- |
| `history` | Suggest sites locally when you enable recommendations. Perch never uploads browsing history. |
| `storage` | Save your layout, shortcuts, preferences and cached recommendations. |
| `favicon` | Get site icons from Chrome’s local cache. |
| `search` | Send a search to Chrome’s default search engine. |

## 中文介绍

**Perch - 简洁高效的新标签页**

打开新标签页，搜索或直达常用网站。可以从空白页开始自己添加，也可以开启本机推荐，让 Perch 根据这台设备上近 30 天的 Chrome 浏览记录推荐常用网站。

![中文平铺界面，鼠标悬停在 Notion 上时显示访问次数和操作菜单](./docs/preview-zh.png)

- **平铺或分组**　平铺时可以打开底部分类栏，快速筛选网站。分组时最多显示四行，每行最多八个网站，超出的分类会合并到「其他」。
- **整理常用网站**　拖动图标即可调整顺序或更换分类。你也可以新建分类，或直接点击分类名改名。
- **随时调整推荐**　悬停查看估算访问次数。点击右上角的「⋮」可以编辑、今日隐藏或不再推荐，误操作也能撤销。
- **快速搜索**　按 `/` 聚焦搜索框。默认使用 Chrome 的搜索引擎，也可以为单次搜索切换引擎。

无需账号。浏览记录留在本机，搜索词只在提交搜索时发送给所选搜索引擎。[隐私政策](./PRIVACY.md#perch-隐私政策) · [在 Chrome 商店安装](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj)

## Languages and development

The **0.5.3 development version** includes 18 locales. The [Chrome Web Store version](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) may differ.

English · 简体中文 · 繁體中文 · 日本語 · 한국어 · Español · Português (Brasil) · Deutsch · Français · Русский · Italiano · Bahasa Indonesia · Tiếng Việt · ไทย · Türkçe · Nederlands · Polski · हिन्दी

Chrome selects the interface language automatically. English is the fallback. Custom category names stay as you wrote them. [Interface translations](./_locales) · [Store descriptions](./store-listings)

To try the development version, download the source, unzip it, open `chrome://extensions` in Chrome 115 or later, enable Developer mode and choose **Load unpacked**. Select the folder containing `manifest.json`.

Perch uses HTML, CSS and ES modules. No build step is required. Run the tests with Node.js 18 or later.

```sh
node --test
```
