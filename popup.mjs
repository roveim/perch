import {mount} from "./insights.mjs";
import {siteKeys, readSites, resolveHost, faviconURL} from "./site-model.mjs";

const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String)) || key;
const lang = chrome.i18n.getMessage("languageTag") || "en";
document.documentElement.lang = lang;
document.title = t("pc_panel_title");
const stored = await chrome.storage.local.get([...siteKeys, "theme"]);
const th = stored.theme === "light" || stored.theme === "dark" ? stored.theme : "system";
if (th === "system") delete document.documentElement.dataset.theme;
else document.documentElement.dataset.theme = th;
try { localStorage.setItem("perchTheme", th); } catch {}
const sites = readSites(stored, t);
mount({
  t, lang, version:chrome.runtime.getManifest().version,
  resolve: host => resolveHost(host, sites),
  category: id => sites.categories.find(cat => cat.id === id)?.label || t("cat_other"),
  icon: host => faviconURL("https://" + host + "/")
}).openStats();
