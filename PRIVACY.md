# Perch Privacy Policy

Perch for Chrome · Updated December 22, 2026 (1.4.3) · [简体中文](#perch-隐私政策)

Perch replaces the new tab with search and shortcuts. The extension requires no Perch account, uses no third-party analytics and sends no browsing data to the developer. By default, Perch stores data in this Chrome profile. **In 1.3, turning on Chrome Sync can send saved URLs and site-level Activity totals to Google. Exported files can also reveal which sites you visit.**

## Search and shortcuts

- **Local recommendations:** In automatic mode, Perch samples the past 30 days of Chrome history to rank sites and estimate visits. It uses URLs and titles locally for names and icons. Typing at least two characters can also show matching pages from that history, including page titles and links. Perch does not save the raw history list. Switching to manual mode clears the recommendation cache, not your saved shortcuts.
- **Yesterday (1.4):** If Activity is on, the first new tab of the day may show a short comparison, including a site or category name, from your existing report data. A local date prevents repeats. “Usual” uses the median of at least three observed days for that subject in the preceding seven; previous-day comparisons use the day before yesterday. From 1.4.3, the first new tab of a week may instead show last week’s total time, its change from the week before and the most-used site, from the same data.
- **Search:** Submitting a query sends it to your selected search provider or Chrome’s default search engine under that provider’s privacy policy. Selecting a link opens the destination instead.
- **Site icons:** Perch reads matching website icons from Chrome’s local favicon cache. It does not send your list of sites or page addresses to an external icon service. If no matching icon is available, a letter may be shown.

## Activity reports

- **Optional Activity reports (1.0 and later)** are off by default. Enable Activity to see visits and time spent on sites by category or domain. Perch requests optional tabs, idle and alarms permissions to read the active tab address, check window focus, audio playback, inactivity, and screen lock, and periodically save progress. Timing pauses when Chrome loses focus or the screen locks. While the device is idle, timing can continue if the active tab is playing audio and Chrome is still focused. Activity excludes incognito windows, filters hostnames locally and does not read page content or backfill from history.
- **Activity storage** keeps hourly totals by hostname in encrypted IndexedDB for the last 365 local calendar days (1 year). The key is in the same profile, so anyone with access to it may see reports. Hostnames can contain sensitive information. The timer does not store paths, query strings, fragments or titles. The current hostname, tab ID and timing state are held in session storage. Preferences and excluded domains remain in local storage.
- **Controls:** Pausing stops timing but keeps data and permissions. Expired days are trimmed during routine checks, startup or report access. Excluding a domain removes its statistics and those of its subdomains from this profile. Clearing Chrome history does not erase Activity. Clearing Activity here keeps settings, exclusions and shortcuts. From 1.4.3, cleared statistics stay encrypted on this device for 5 minutes so you can undo. They are then deleted; if Chrome is closed before that, they are deleted when Perch next runs. Uninstalling removes local extension data.

## Optional Google Chrome Sync (1.3)

One switch, **off by default**, enables both types of sync below. It is separate from Activity recording. When you turn it on, Perch uses Chrome’s `chrome.storage.sync`. If Chrome sync is available and enabled, Google can store the data and sync it between Chrome profiles signed in to the same Google Account. Perch does not need your Google credentials.

- **Settings:** Shortcut mode, pinned sites (including saved URLs, names and aliases), hidden domains, categories, labels, ordering, layout, theme, filters and update time. Even if the recommendation cache stays local, customized labels or ordering may identify recommended sites. Saved URLs can include sensitive paths or query parameters. From 1.4.3, the synced copy also lists the random IDs of devices that changed settings and the time of each one’s latest change, so edits made on several devices can be combined.
- **Activity, if present:** Recent daily totals by hostname (date, visits and time spent), with a persistent random ID generated in this profile to distinguish devices. Existing totals may sync even while recording is paused. Starting in 1.4.3, Chrome Sync can also send aggregated hourly visit counts and time by hostname for up to the seven most recent dates with Activity, along with the recording device’s time-zone offset for those dates. Each receiving Chrome profile keeps the hourly totals it has received in encrypted local storage, within the same 365-day limit. Hourly data from a device with a different offset is not shown in the hourly chart. Perch does not sync raw Chrome history, the recommendation cache or the Activity exclusion list. Newer days take priority; storage quotas can limit or prevent sync. This is not a complete backup.

Turn off the switch on each device to stop future Perch sync there. From 1.4, turning it off stops syncing on that device immediately and requests removal of its Activity totals from Perch's Chrome Sync storage. If Chrome cannot complete the removal, Perch reports that it is pending and retries while sync remains off. This does not remove settings already synced or copies other devices have already received. From 1.4, clearing statistics on a device also removes its own synced totals (from 1.4.3, once the 5-minute undo period ends), and that device stops showing other devices' totals for that day and earlier. Uninstalling does not guarantee deletion from Google or other devices. Review Chrome’s sync settings separately before clearing account data, as that can affect other Chrome data too.

## Exports and restore

Exports are **unencrypted files** on your device. Protect them and delete unwanted copies yourself. Clearing Perch does not delete these files.

- **CSV (from 1.1):** The requested report includes dates, domains, categories, visits and seconds.
- **JSON:** Version 1.2 exported shortcut and display settings only. Version 1.3 exports those settings, including saved URLs, and automatically includes available Activity data: up to 365 days of per-site statistics with hourly detail where available, possibly including totals from other devices, plus idle interval, excluded domains and start date. From 1.4, the file also contains this profile’s random device ID, so totals restored on a different device stay attributed to the device that recorded them; totals no real hour or day can hold are skipped on import. From 1.4.3, the file also includes hourly detail received from other devices and this device’s time zone name, so hours restore correctly. The file does not include the raw Chrome history list. Export does not require sync.
- **Restore:** After confirmation, importing a supported JSON file (up to 10 MiB) replaces the included shortcut and display settings. Activity data, when present, is merged within the 365-day window. Exclusions are combined and the idle interval may change. Restored data may later sync if sync is on.

Perch does not sell personal data or use it for advertising. Data from Chrome APIs is used only for the features described here, in accordance with the [Chrome Web Store Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use). Privacy questions: [perch@rove.blog](mailto:perch@rove.blog).

## Trademark Notice

All third-party names, trademarks, and logos displayed on this website belong to their respective owners and are used solely for product demonstrations. Perch is not affiliated with, endorsed by, or sponsored by these brands. If you have any concerns regarding your rights, please [contact us](mailto:perch@rove.blog). We will promptly review your request and remove the relevant content where appropriate.

## Perch 隐私政策

Chrome 扩展 · 2026 年 12 月 22 日更新（1.4.3）

Perch 在新标签页提供搜索和网站快捷入口。扩展无需注册 Perch 账号，不使用第三方分析服务，也不向开发者发送浏览数据。数据默认保存在当前 Chrome 配置中。**1.3 版开启 Chrome 云同步后，已保存的网址和分网站的浏览统计可能传给 Google。导出文件也可能透露你访问过哪些网站。**

### 搜索和快捷入口

- **本机推荐：** 自动推荐模式下，Perch 会抽样读取近 30 天的 Chrome 历史记录，为网站排序、估算访问次数，并在本机用网址和标题匹配图标、提取简称。输入至少两个字符时，也可能显示这段历史中匹配的网页标题和链接。Perch 不保存原始历史记录列表。切换到手动模式会清除推荐缓存，保留已保存的快捷入口。
- **昨日洞察（1.4）：** 开启浏览统计后，每天首次打开新标签页时可能显示一句包含网站名或分类名的对比。只用现有报表数据，在本机记下日期避免重复。「平时」取昨天之前七天里该项至少三个有记录日的中位数；前日对比则以昨天的前一天为准。1.4.3 起，每周首次打开新标签页时，可能改为显示上周总时长、与前一周的差异和用时最多的网站，数据来源相同。
- **搜索：** 提交搜索时，查询内容会发给你选择的搜索引擎或 Chrome 默认搜索引擎，适用该服务的隐私政策。点选链接则直接打开目标网页。
- **网站图标：** 从 Chrome 本机图标缓存读取，不向外部图标服务发送站点列表或页面地址。没有匹配图标时可能显示字母。

### 浏览统计

- **浏览统计（1.0 起）** 默认关闭。开启后可按域名或分类查看访问次数和前台时长。Perch 申请 tabs、idle、alarms 可选权限，读取当前标签页地址，判断窗口焦点、声音播放、闲置和锁屏状态，定期保存进度。切离 Chrome 或锁屏会暂停计时。设备闲置时，如果 Chrome 仍在前台且当前标签页正在发声，计时可以继续。统计仅在普通窗口运行，按本地规则过滤域名，不读取网页内容，也不从历史记录补算。
- **统计存储** 按域名和小时汇总，保留最近 1 年（365 个本地自然日）的数据，使用 IndexedDB 加密保存。密钥在同一 Chrome 配置中，能访问该配置的人也可能看到报表。域名本身可能包含敏感信息。计时不保存网址路径、参数、片段或页面标题。当前域名、标签标识和计时状态暂存在浏览器会话中，偏好设置和排除列表保存在本机。
- **管理统计：** 暂停计时会保留数据和已授予的权限。过期数据会在例行检查、启动或读取报表时清理。排除域名会从当前配置移除它及其子域名的统计。清除 Chrome 历史记录不会清除浏览统计。清空本机统计会保留设置、排除列表和快捷入口。1.4.3 起，清空的统计会在本机加密保留 5 分钟，以便撤销，之后删除；如果期间关闭了 Chrome，则在 Perch 下次运行时删除。卸载扩展会移除扩展的本机数据。

### 可选的 Google Chrome 云同步（1.3 起）

以下两类数据共用一个开关，**默认关闭**，与浏览计时开关相互独立。开启后，Perch 使用 Chrome 的 `chrome.storage.sync`。如果 Chrome 同步可用且已启用，Google 可保存这些数据，并在登录同一 Google 账号的 Chrome 配置之间同步。Perch 无需获取 Google 登录凭据。

- **设置：** 快捷入口模式、固定网站（含保存的网址、名称和别名）、隐藏域名、分类、标签、排序、布局、主题、筛选设置及更新时间。推荐缓存只保存在本机，但自定义标签和排序可能标识推荐过的网站。保存的网址可能包含敏感路径或查询参数。1.4.3 起，云端设置还会记录改过设置的设备的随机标识，以及各设备最近一次修改的时间，用来合并多台设备的修改。
- **已有浏览统计：** 近期按日期和域名汇总的访问次数与时长，以及当前配置生成并持久保存的随机标识，用来区分设备。即使暂停计时，已有统计仍可同步。1.4.3 起，Chrome 云同步也可能传输最近最多七个有浏览统计的日期中，按域名和小时汇总的访问次数与时长，以及记录设备在这些日期的时区偏移。接收方会在本机加密保存已收到的小时汇总，同样最多保留 365 天。时区偏移不同的设备不会计入小时图。Perch 不同步原始 Chrome 历史记录、推荐缓存或计时排除列表。同步优先保留较新的日期，受存储配额限制，可能不完整或失败，不能替代完整备份。

要停止后续同步，请在各设备分别关闭开关。自 1.4 起，关闭开关会立即停止本设备同步，并请求从 Perch 的 Chrome 同步存储中移除本设备的浏览统计。若 Chrome 未能完成移除，Perch 会提示尚未移除，并在同步仍关闭时重试。已同步的设置及其他设备已收到的副本不会删除。自 1.4 起，在某台设备清空统计也会移除它自己的同步统计（1.4.3 起在 5 分钟撤销期结束后移除），并且该设备不再显示其他设备在当天及之前的统计。卸载不保证删除 Google 或其他设备上的副本。如需清理账号数据，请先查看 Chrome 同步设置，避免误删其他 Chrome 数据。

### 导出与恢复

导出文件保存在设备上，**未经加密**。请妥善保管，自行删除不再需要的副本。清空 Perch 不会删除这些文件。

- **CSV（1.1 起）：** 按你的要求导出报表，包含日期、域名、分类、访问次数和时长（秒）。
- **JSON：** 1.2 版只导出快捷入口和显示设置。1.3 版除上述设置（含保存的网址）外，还会自动包含可用的浏览统计数据：最多 365 天的分网站统计（含已有的分小时明细，也可能包含其他设备同步来的汇总）、闲置间隔、排除域名和开始日期。1.4 起，文件还包含此配置随机生成的设备标识，在其他设备导入时，统计仍归属原来记录它的设备；导入时会跳过超出真实时长上限的异常数据。1.4.3 起，文件还包含从其他设备收到的分小时明细和本设备的时区名称，用于正确恢复各小时的数据。文件不含原始 Chrome 历史记录列表。无需开启同步即可导出。
- **恢复：** 确认导入受支持的 JSON 文件（不超过 10 MiB）后，文件中的快捷入口和显示设置会替换对应设置。若含统计，则合并近 365 天内的数据和排除列表，闲置间隔也可能改变。若已开启同步，恢复的数据之后可能参与同步。

Perch 不出售个人数据，也不将其用于广告。通过 Chrome API 获取的数据仅用于上述功能，遵循 [Chrome 应用商店有限使用政策](https://developer.chrome.com/docs/webstore/program-policies/limited-use)。隐私问题请联系 [perch@rove.blog](mailto:perch@rove.blog)。

## 商标声明

本站展示的第三方名称、商标及标志均归各自权利人所有，仅用于产品功能演示。Perch 与相关品牌不存在隶属、合作或赞助关系。如涉及您的权益，请[联系我们](mailto:perch@rove.blog)，我们将及时核实并处理，必要时移除相关内容。
