# Perch Privacy Policy

Perch for Chrome · Effective December 15, 2026 · [简体中文](#perch-隐私政策)

## What Perch uses

Perch replaces Chrome’s new tab with a search box and site shortcuts. It does not require an account, use third-party analytics, or send browsing history to the developer.

- **History:** Only if you enable local recommendations, Perch reads and samples Chrome history to recommend sites. It counts local visits over the previous 30 days; the displayed counts are estimates. Page URLs and titles are processed locally to match site icons and choose short site names. The original URL and title lists are not saved by Perch.
- **Optional Activity reports (1.0 and later)** are off by default. Enable Activity to see visits and time spent on sites by category or domain. Perch requests optional tabs, idle and alarms permissions to read the active tab address, check window focus, audio playback, inactivity, and screen lock, and periodically save progress. Timing pauses when Chrome loses focus or the screen locks. While the device is idle, timing can continue if the active tab is playing audio and Chrome is still focused. Activity excludes incognito windows, filters hostnames locally and does not read page content or backfill from history.
- **Activity storage** keeps hourly totals by hostname in encrypted IndexedDB for the last 365 local calendar days (1 year). The key is in the same profile, so anyone with access to it may see reports. Hostnames can contain sensitive information. The timer does not store paths, query strings, fragments or titles. The current hostname, tab ID and timing state are held in session storage. Preferences and excluded domains remain in local storage.
- **CSV exports (1.1)** are created on your device only when you request them. They contain dates, domains, categories, visits and time spent. Files are unencrypted and remain outside Perch until you delete them.
- **Settings backup (1.2):** When you export settings, Perch creates a local JSON file containing only your shortcuts, categories, theme, and layout preferences. Browsing history and Activity statistics are never included.
- **Your controls** let you pause without losing data or revoking permissions. Old days are removed at the next active checkpoint, startup or report access. Excluding a domain removes its statistics and those of its subdomains. Clearing Chrome history does not erase Activity. Clear statistics in Timer settings to remove totals while keeping preferences, exclusions and shortcuts. Uninstalling Perch removes its local data.
- **Site icons:** Perch reads matching website icons from Chrome’s local favicon cache. It does not send your list of sites or page addresses to an external icon service. If no matching icon is available, a letter may be shown.
- **Local storage:** Your shortcuts, settings, category choices, manual ordering, and cached aggregate recommendations remain in this Chrome profile. Perch does not synchronize them. Turning off recommendations clears the recommendations cache; removing the extension clears its local storage.
- **Search:** Only when you submit a search is the query sent to your selected search engine or Chrome’s default search engine. That provider applies its own privacy policy.

Perch does not sell your information or share browsing history. Its use of data obtained through Chrome APIs is limited to the features described here and follows the [Chrome Web Store Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use).


## Trademark Notice

All third-party names, trademarks, and logos displayed on this website belong to their respective owners and are used solely for product demonstrations. Perch is not affiliated with, endorsed by, or sponsored by these brands. If you have any concerns regarding your rights, please [contact us](mailto:perch@rove.blog). We will promptly review your request and remove the relevant content where appropriate.

## Perch 隐私政策

Perch 将 Chrome 新标签页替换为搜索框和常用网站入口。无需注册账号，不使用第三方分析服务，不向开发者发送浏览记录。

- **浏览记录：** 仅在你开启本机推荐时，Perch 才读取并抽样处理近 30 天的本机访问记录。页面地址和标题在本机用于匹配网站图标及提取简称，不保存原始地址与标题列表。访问次数为估算。
- **浏览统计（1.0 起）** 默认关闭。开启后可按域名或分类查看访问次数和前台时长。Perch 申请 tabs、idle、alarms 可选权限，读取当前标签页地址，判断窗口焦点、声音播放、闲置和锁屏状态，定期保存进度。切离 Chrome 或锁屏会暂停计时。设备闲置时，如果 Chrome 仍在前台且当前标签页正在发声，计时可以继续。统计仅在普通窗口运行，按本地规则过滤域名，不读取网页内容，也不从历史记录补算。
- **统计存储** 按域名和小时汇总，保留最近 1 年（365 个本地自然日）的数据，使用 IndexedDB 加密保存。密钥在同一 Chrome 配置中，能访问该配置的人也可能看到报表。域名本身可能包含敏感信息。计时不保存网址路径、参数、片段或页面标题。当前域名、标签标识和计时状态暂存在浏览器会话中，偏好设置和排除列表保存在本机。
- **导出 CSV（1.1 起）** 由你主动发起，在本机生成，包含日期、域名、分类、访问次数和时长。导出文件未加密，不随扩展内的数据一起清除，请自行保管或删除。
- **设置备份（1.2 起）** 由你主动导出或导入，仅包含本机快捷方式、分类、外观主题与布局配置（JSON 文件），不包含浏览历史或浏览统计数据。
- **管理统计** 暂停后保留数据和已授予的权限。过期数据会在下次计时检查、启动或读取报表时清理。排除域名会删除它及其子域名的统计。清除 Chrome 历史记录不会清除浏览统计。在计时设置中清空统计会保留偏好设置、排除列表和快捷入口。卸载扩展会移除其本地数据。
- **网站图标：** 从 Chrome 本机图标缓存读取，不向外部图标服务发送站点列表或页面地址。没有匹配图标时可能显示字母。
- **本机存储：** 快捷入口、设置、分类、手动顺序及汇总后的推荐信息只保存在此 Chrome 配置中，不做同步。关闭推荐会清除推荐缓存；卸载扩展会清除扩展的本机存储。
- **搜索：** 只有提交搜索时，搜索词才会发送给你选的搜索引擎，或 Chrome 默认搜索引擎，并适用该提供方的隐私政策。

Perch 不出售个人信息，不分享浏览记录。通过 Chrome API 获取的数据仅用于上述功能，遵循 [Chrome 应用商店有限使用政策](https://developer.chrome.com/docs/webstore/program-policies/limited-use)。

## 商标声明

本站展示的第三方名称、商标及标志均归各自权利人所有，仅用于产品功能演示。Perch 与相关品牌不存在隶属、合作或赞助关系。如涉及您的权益，请[联系我们](mailto:perch@rove.blog)，我们将及时核实并处理，必要时移除相关内容。
