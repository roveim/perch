# Perch

A small Chrome new tab that puts the sites you actually use within reach. Start with an empty manual list, or opt into recommendations based on your own Chrome history. Pin, hide, add, or remove sites in Settings.

## Try it

1. Download and extract this repository, or clone it.
2. Open `chrome://extensions` in Chrome 115 or later. Turn on **Developer mode** and choose **Load unpacked**.
3. Select the folder containing `manifest.json`, then open a new tab. If prompted, choose to keep the change.

Perch isn't available on the Chrome Web Store. To restore Chrome's normal new tab, disable or remove Perch on the Extensions page. If updating an unpacked install, replace the files in the same directory and click **Reload** to keep your shortcuts.

Perch follows the Chrome interface language: Simplified Chinese for Chinese locales, English otherwise.

## Keyboard shortcuts

With focus on the page, tap **Ctrl** on Mac, Windows, or Linux to show the shortcuts. Release the key, type a number, then press **Enter** to open the site. Press **Esc** to dismiss the hints.

## Search and privacy

- Search uses Chrome's default provider. Select another provider for one search without changing the browser setting.
- On opt-in, Perch samples the last 30 completed days (UTC+8), counts visits made on this device only, and recommends up to 12 public-looking hostnames. Counts are approximate; a label indicates when collection hits its cap. Offline domain filtering excludes known internal suffixes and IP addresses but cannot verify public reachability. Manual mode does not read Chrome history.
- Settings and sampled domain counts stay in this Chrome profile. Raw history URLs and page titles are not saved. There's no account, backend, or analytics. Perch does not transmit browsing history. Your query goes to your chosen search provider only when you submit it.
- The repository includes no personal shortcuts, imported browser data, or private configuration.

## 中文说明

Perch 是一个 Chrome 新标签页扩展。界面跟随 Chrome 语言，中文使用简体中文，其他语言使用英文。默认跟随 Chrome 搜索引擎，也支持单次换用其他引擎。可从空列表手动添加或选择按本机近 30 天历史推荐；访问记录不上传。可在「设置」固定、隐藏或增删站点。安装时在 `chrome://extensions` 打开开发者模式，选择「加载已解压的扩展程序」，选中含有 `manifest.json` 的目录。

在新标签页内轻按并松开 Ctrl 键，即可显示站点编号。输入编号并按 Enter 打开；按 Esc 关闭提示。

Website names come from short titles or repeated title fragments in local Chrome history. Only the selected short label is cached, not full URLs or original title lists. Icons use Chrome’s local favicon API, not an external lookup service.

Site categories are inferred on-device from the hostname. Edit a site's category in Manage sites. The filters only show categories with sites. Drag a shortcut to move it and keep its new position; Restore order returns to the default.

Grid is the default, with grouped layout and optional category filters under Manage sites. Hover over or focus a shortcut to see its visit count and actions. Hide a suggestion for today or exclude the site until restored in Ignored sites; Undo is available immediately. Drag a shortcut to keep it at its new position while the rest continue ranking. In grouped layout, drag within a group. Press / to focus the search field.
