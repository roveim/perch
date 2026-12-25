# Perch

**A new tab for familiar places. See where your time goes.**

Perch is a quiet Chrome new tab that keeps the sites you use within reach. Activity is optional.

[Add to Chrome](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [Website](https://perch.rove.im/) · [Watch the video](https://youtu.be/mNp4WTY7ulw) · [Privacy policy](./PRIVACY.md) · [中文介绍](#perch-中文介绍)

![Perch’s new tab showing visits and browsing time on hover](./docs/preview-hover-en.png)

![Perch Activity report showing visits, time, and browsing trends](./docs/preview-activity-en.png)

## What’s new in 1.4.4

- Activity opens on Today by default in the full report, toolbar popup, and Manage Sites view.
- Improved site recommendations, naming and categorization; fixes for pinned sites, drag ordering and quick search.
- Settings changes in multiple tabs are merged before saving. No new permissions.

## What’s new in 1.4.3

- Weekly Activity recap, plus views for all devices, this device, or other devices.
- Recent hourly totals sync across devices with matching time-zone offsets, subject to Chrome storage limits. With different offsets, daily totals still sync.
- Backups preserve hourly detail where available; settings changes from multiple devices merge.
- Undo clearing Activity for five minutes. No new permissions.

## Features

- **Your sites, your layout.** Grid shows two rows by default and Grouped shows three. Set each to 1–6 rows or Unlimited. Drag to reorder.
- **Quick stats on hover.** See visits over the last 30 days and today's browsing time when available.
- **Yesterday at a glance.** With Activity on, the first new tab of the day may show one short comparison. Choose **Details** to open yesterday’s report.
- **Full Activity report.** See when and where you spend time, compare periods, and explore up to 365 days of on-device statistics.
- **Quick site search.** Find a familiar site from the search box without changing how Enter searches the web.
- **Theme and settings backup.** Follow your system theme or choose light or dark. Export and restore settings as JSON.
- **27 languages.** Perch follows your Chrome language.

## Privacy

- No account required. The extension does not send browsing history to the developer. Chrome Sync is optional and off by default.
- Activity is off by default and keeps up to 365 local days of domain-level statistics. Site recommendations still use the last 30 days.

Read the full [privacy policy](./PRIVACY.md).

## Install manually

1. Open the [official manual installation guide](https://perch.rove.im/install-en), download the extension ZIP, and unzip it.
2. In Chrome 115 or later, open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.

Run tests with Node.js 18 or later: `node --test`.

Already using v1.3? Update to v1.4 to fix inflated Activity totals that could occur when Chrome Sync was enabled.

## License

[MITNC-1.0 (MIT + No Claude)](./LICENSE). Earlier distributions made under MIT, including the original Chrome Web Store ZIP for 1.4.3, keep their existing MIT terms.

## Trademark notice

All third-party names, trademarks, and logos shown in Perch's screenshots and videos belong to their respective owners and are used only to demonstrate the product. Perch is not affiliated with, endorsed by, or sponsored by these brands.

---

# Perch 中文介绍

**常用网站，随手可达；浏览时间，心里有数。**

Perch 是一个简洁的 Chrome 新标签页，让常用网站触手可及。

[在 Chrome 商店安装](https://chromewebstore.google.com/detail/gpnhohmmammbfneinbejkpfnejbfajoj) · [官网](https://perch.rove.im/) · [观看宣传视频](https://youtu.be/mNp4WTY7ulw) · [隐私政策](./PRIVACY.md)

![Perch 中文工具栏统计弹窗：Notion 访问 50 次，停留 2 小时 22 分钟](./docs/preview-popup-zh.png)

## 1.4.4 更新

- 完整报告、工具栏弹窗和「管理网站」内的浏览统计默认打开「今天」。
- 改进网站推荐、名称和分类，修复固定网站、拖拽排序和快搜问题。
- 多标签页的设置修改会在保存前合并。未新增权限。

## 1.4.3 更新

- 新增每周浏览小结，完整报告可切换全部设备、本机或其他设备。
- 时区偏移一致时，可同步近期小时汇总，实际范围受 Chrome 存储配额限制；偏移不同时仍同步每日总数。
- 备份保留已有的小时明细，多设备的设置修改可逐项合并。
- 清空统计后 5 分钟内可撤销。未新增权限。

## 功能

- **布局随你定：** 平铺默认两行，分类默认三行，可分别设为 1 至 6 行或不限。拖拽即可调整顺序。
- **悬停看数据：** 显示近 30 天访问次数，有今日时长时一并显示。
- **昨日洞察：** 开启浏览统计后，每天首次打开新标签页时，可能看到一条简短的数据对比。点「详情」即可打开昨天的统计。
- **完整浏览统计报告：** 查看什么时候、在哪些网站花了时间，对比不同时段，最多查看 365 天本机统计。
- **站点快搜：** 在搜索框输入就能找到常用网站，直接回车仍是网页搜索。
- **主题与设置备份：** 可跟随系统或手动选择浅色、深色；用 JSON 备份和恢复设置。
- **27 种语言：** 跟随 Chrome 界面语言自动切换。

## 隐私

- 无需注册账号，扩展不会向开发者发送浏览记录。可选 Chrome 云同步默认关闭。
- 浏览统计默认关闭，本机最多保留 365 个自然日的域名级统计。常用网站推荐仍参考最近 30 天。

完整内容见[隐私政策](./PRIVACY.md)。

## 手动安装

1. 打开[官方手动安装指南](https://perch.rove.im/install-zh)，下载扩展 ZIP 并解压。
2. 在 Chrome 115 或更高版本中打开 `chrome://extensions`，开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹。

使用 Node.js 18 或更高版本运行测试：`node --test`。

如果你正在使用 1.3，请升级到 1.4，修复开启 Chrome 云同步后浏览统计可能重复累加的问题。

## 许可证

[MITNC-1.0 (MIT + No Claude)](./LICENSE). Earlier distributions made under MIT, including the original Chrome Web Store ZIP for 1.4.3, keep their existing MIT terms.

## 商标声明

Perch 截图和视频中展示的第三方名称、商标及标志均归各自权利人所有，仅用于产品功能演示。Perch 与相关品牌不存在隶属、合作或赞助关系。
