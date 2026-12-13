# Perch

**A new tab for familiar places.**

[中文介绍](#perch-中文介绍)

Perch is a quiet Chrome new tab that keeps the sites you use within reach. No account, no tracking, and your data stays on this device.

[Add to Chrome](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [Website](https://perch-tab.pages.dev/) · [Watch the video](https://youtu.be/XLtx7Snn5T4) · [Privacy policy](./PRIVACY.md)

![Perch in English with a grid of shortcuts and category filters](./docs/preview-grid.png)

## Features

- **Your sites, your layout.** Grid shows two rows by default and Grouped shows three. Set each to 1–6 rows or Unlimited. Drag to reorder.
- **Local recommendations.** Add sites yourself, or turn on recommendations for sites you visit often in the last 30 days.
- **Quick stats on hover.** See visits over the last 30 days and today's browsing time when available.
- **Full Activity report (new in 1.1).** Open **Full report** from the toolbar popup or **Manage sites → Activity**. Filter by date, compare periods, and select a domain to see daily totals.
- **CSV export.** Exports follow the current filters. They may contain sensitive domains, are unencrypted, and stay on disk until you delete them.
- **18 languages.** Perch follows your Chrome language.

## Privacy

- No account, no server, no analytics.
- History and Activity are processed only on this device.
- Activity is off by default and keeps up to 30 days of data.

Read the full [privacy policy](./PRIVACY.md).

## Install from source

1. Download the latest package from [Releases](https://github.com/roveim/perch/releases) and unzip it.
2. In Chrome 115 or later, open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.

Run tests with Node.js 18 or later: `node --test`.

The Chrome Web Store version may lag behind GitHub while an update is under review.

## License

[MIT](./LICENSE)

## Trademark notice

All third-party names, trademarks, and logos shown in Perch's screenshots and videos belong to their respective owners and are used only to demonstrate the product. Perch is not affiliated with, endorsed by, or sponsored by these brands. If you have concerns about your rights, please [contact us](mailto:rove@outlook.com). We will review your request promptly and remove the content where appropriate.

---

# Perch 中文介绍

**常用网站，随手可达。**

Perch 是一个简洁的 Chrome 新标签页，让常用网站触手可及。无需账号、不做追踪，数据只留在本机。

[在 Chrome 商店安装](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [官网](https://perch-tab.pages.dev/) · [观看宣传视频](https://youtu.be/XLtx7Snn5T4) · [隐私政策](./PRIVACY.md)

![中文平铺界面，鼠标悬停在 Notion 上时显示访问次数和操作菜单](./docs/preview-zh.png)

## 功能

- **布局随你定：** 平铺默认两行，分类默认三行，可分别设为 1 至 6 行或不限。拖拽即可调整顺序。
- **本机推荐：** 手动添加网站，或开启推荐，自动发现近 30 天常用的网站。
- **悬停看数据：** 显示近 30 天访问次数，有今日时长时一并显示。
- **完整浏览统计报告（1.1 新增）：** 从工具栏的「完整报告」或「管理网站 → 浏览统计」进入。可按日期筛选、对比前一时段，点击域名查看每天的次数和时长。
- **导出 CSV：** 只导出当前筛选范围。文件可能包含敏感域名，未加密，需要自行删除。
- **18 种语言：** 跟随 Chrome 界面语言自动切换。

## 隐私

- 无账号、无服务器、无统计上报。
- 浏览历史与统计数据仅在本机处理。
- 浏览统计默认关闭，最多保留 30 天。

完整内容见[隐私政策](./PRIVACY.md)。

## 从源码安装

1. 在 [Releases](https://github.com/roveim/perch/releases) 下载最新安装包并解压。
2. 在 Chrome 115 或更高版本中打开 `chrome://extensions`，开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹。

使用 Node.js 18 或更高版本运行测试：`node --test`。

更新审核期间，Chrome 商店版本可能比 GitHub 晚。

## 许可证

[MIT](./LICENSE)

## 商标声明

Perch 截图和视频中展示的第三方名称、商标及标志均归各自权利人所有，仅用于产品功能演示。Perch 与相关品牌不存在隶属、合作或赞助关系。如涉及您的权益，请[联系我们](mailto:rove@outlook.com)，我们将及时核实并处理，必要时移除相关内容。
