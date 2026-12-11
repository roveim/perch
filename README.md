# Perch

A small Chrome new tab that puts the sites you actually use within reach. Perch starts with a list of public shortcuts and ranks the ones you keep by visits recorded on this device. Add or remove sites in Settings.

## Try it

1. Download and extract this repository, or clone it.
2. Open `chrome://extensions` in Chrome 115 or later. Turn on **Developer mode** and choose **Load unpacked**.
3. Select the folder containing `manifest.json`, then open a new tab. If prompted, choose to keep the change.

Perch isn't available on the Chrome Web Store. To restore Chrome's normal new tab, disable or remove Perch on the Extensions page. If updating an unpacked install, replace the files in the same directory and click **Reload** to keep your shortcuts.

Perch follows the Chrome interface language: Simplified Chinese for Chinese locales, English otherwise.

## Keyboard shortcuts

Hold **Control** with focus on the page to show shortcut numbers. Type a number while holding Control, then release Control to open that site. Browser or system shortcuts can intercept some combinations.

## Search and privacy

- Search uses Chrome's default provider. Select another provider for one search without changing the browser setting.
- The history permission is used to count visits to listed sites, based on the last 30 completed days (UTC+8). Synced visits made on other devices are excluded.
- Settings and aggregate counts stay in this Chrome profile. There's no account, backend, or analytics. Perch does not transmit browsing history. Your query goes to your chosen search provider only when you submit it.
- The repository includes no personal shortcuts, imported browser data, or private configuration.

## 中文说明

Perch 是一个 Chrome 新标签页扩展。界面跟随 Chrome 语言，中文使用简体中文，其他语言使用英文。默认跟随 Chrome 搜索引擎，也支持单次换用其他引擎。可在「设置」增删常用站点，再按本机近 30 天访问次数排序；访问记录不上传。安装时在 `chrome://extensions` 打开开发者模式，选择「加载已解压的扩展程序」，选中含有 `manifest.json` 的目录。

新标签页内按住 Control 会显示站点编号；按住时输入编号，松开后打开对应网站。系统或浏览器可能优先使用部分快捷键。
