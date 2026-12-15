# Perch

**A new tab for familiar places.**

Perch is a quiet Chrome new tab that keeps the sites you use within reach. Activity is optional and your browsing data stays on this device.

[Add to Chrome (Store: 1.1)](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [Website](https://perch-tab.pages.dev/) · [Watch the video](https://youtu.be/mNp4WTY7ulw) · [Privacy policy](./PRIVACY.md) · [中文介绍](#perch-中文介绍)

![Perch in English with a grid of shortcuts and category filters](./docs/preview-grid.png)

## Features

- **Your sites, your layout.** Grid shows two rows by default and Grouped shows three. Set each to 1–6 rows or Unlimited. Drag to reorder.
- **Local recommendations.** Add sites yourself, or turn on recommendations for sites you visit often in the last 30 days.
- **Quick stats on hover.** See visits over the last 30 days and today's browsing time when available.
- **Full Activity report.** See when and where you spend time, compare periods, and explore up to 365 days of on-device statistics.
- **CSV export.** Exports follow the current filters. They may contain sensitive domains, are unencrypted, and stay on disk until you delete them.
- **Quick site search.** Find a familiar site from the search box without changing how Enter searches the web.
- **Theme and settings backup.** Follow your system theme or choose light or dark. Export and restore settings as JSON, without browsing history or statistics.
- **27 languages.** Perch follows your Chrome language.

## Privacy

- No account, no server, no analytics.
- History and Activity are processed only on this device.
- Activity is off by default and keeps up to 365 local days of domain-level statistics. Site recommendations still use the last 30 days.

Read the full [privacy policy](./PRIVACY.md).

## Install the GitHub package

1. Open the [latest GitHub release](https://github.com/roveim/perch/releases/latest), download the extension ZIP under **Assets**, and unzip it.
2. In Chrome 115 or later, open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.

Run tests with Node.js 18 or later: `node --test`.

The Chrome Web Store version may lag behind GitHub while an update is under review.

## License

[MIT](./LICENSE)

## Trademark notice

All third-party names, trademarks, and logos shown in Perch's screenshots and videos belong to their respective owners and are used only to demonstrate the product. Perch is not affiliated with, endorsed by, or sponsored by these brands.

---

# Perch 中文介绍

**常用网站，随手可达。**

Perch 是一个简洁的 Chrome 新标签页，让常用网站触手可及。浏览统计默认关闭，浏览数据只留在本机。

[在 Chrome 商店安装（1.1）](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [官网](https://perch-tab.pages.dev/) · [观看宣传视频](https://youtu.be/mNp4WTY7ulw) · [隐私政策](./PRIVACY.md)

![中文平铺界面，鼠标悬停在 Notion 上时显示访问次数和操作菜单](./docs/preview-zh.png)

## 功能

- **布局随你定：** 平铺默认两行，分类默认三行，可分别设为 1 至 6 行或不限。拖拽即可调整顺序。
- **本机推荐：** 手动添加网站，或开启推荐，自动发现近 30 天常用的网站。
- **悬停看数据：** 显示近 30 天访问次数，有今日时长时一并显示。
- **完整浏览统计报告：** 查看什么时候、在哪些网站花了时间，对比不同时段，最多查看 365 天本机统计。
- **导出 CSV：** 只导出当前筛选范围。文件可能包含敏感域名，未加密，需要自行删除。
- **站点快搜：** 在搜索框输入就能找到常用网站，直接回车仍是网页搜索。
- **主题与设置备份：** 可跟随系统或手动选择浅色、深色；用 JSON 备份和恢复设置，不含浏览历史与统计。
- **27 种语言：** 跟随 Chrome 界面语言自动切换。

## 隐私

- 无账号、无服务器、无统计上报。
- 浏览历史与统计数据仅在本机处理。
- 浏览统计默认关闭，本机最多保留 365 个自然日的域名级统计。常用网站推荐仍参考最近 30 天。

完整内容见[隐私政策](./PRIVACY.md)。

## 安装 GitHub 下载包

1. 打开 [GitHub 最新版本](https://github.com/roveim/perch/releases/latest)，下载 Assets 下的扩展 ZIP，并解压。
2. 在 Chrome 115 或更高版本中打开 `chrome://extensions`，开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹。

使用 Node.js 18 或更高版本运行测试：`node --test`。

更新审核期间，Chrome 商店版本可能比 GitHub 晚。

## 许可证

[MIT](./LICENSE)

## 商标声明

Perch 截图和视频中展示的第三方名称、商标及标志均归各自权利人所有，仅用于产品功能演示。Perch 与相关品牌不存在隶属、合作或赞助关系。
