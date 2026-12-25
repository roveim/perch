import { faviconURL } from "./site-model.mjs";
import { DAY, key, safeURL } from "./ranking.mjs";
import { publicDomain, excludedHost } from "./recommendations.mjs";

const PINYIN_ALIASES = new Map([
  ["xiaohongshu.com", ["xhs", "xiaohongshu", "red"]],
  ["zhihu.com", ["zh", "zhihu"]],
  ["feishu.cn", ["fs", "feishu", "lark"]],
  ["dingtalk.com", ["dd", "dingding", "dingtalk"]],
  ["docs.dingtalk.com", ["dd", "ddwd", "dingtalk"]],
  ["baidu.com", ["bd", "baidu"]],
  ["taobao.com", ["tb", "taobao"]],
  ["tmall.com", ["tm", "tmall"]],
  ["jd.com", ["jd", "jingdong"]],
  ["bilibili.com", ["bl", "bz", "bili", "bilibili"]],
  ["douyin.com", ["dy", "douyin"]],
  ["weibo.com", ["wb", "weibo"]],
  ["yuque.com", ["yq", "yuque"]],
  ["doubao.com", ["db", "doubao"]],
  ["mp.weixin.qq.com", ["wx", "gzh", "weixin"]],
  ["music.163.com", ["wy", "wyy", "wangyi"]],
  ["github.com", ["gh", "github"]],
  ["chatgpt.com", ["cg", "gpt", "chatgpt"]],
  ["claude.ai", ["cl", "claude"]],
  ["gemini.google.com", ["gm", "gemini"]],
  ["mail.google.com", ["gm", "gmail", "mail"]],
  ["youtube.com", ["yt", "ytb", "youtube"]],
  ["figma.com", ["fg", "figma"]],
  ["notion.so", ["nt", "notion"]],
  ["notion.com", ["nt", "notion"]],
  ["deepseek.com", ["ds", "deepseek"]],
  ["kimi.moonshot.cn", ["km", "kimi"]],
  ["perplexity.ai", ["pp", "pplx", "perplexity"]]
]);

export function setupQuickSearch({ form, query, list, t, getRows, getMode, getHidden, labelFor, getIconPage }) {
  let matches = [];
  let activeIndex = -1;
  let historyTimer = 0;
  let historyToken = 0;

  function close() {
    clearTimeout(historyTimer);
    ++historyToken;
    matches = [];
    activeIndex = -1;
    if (list) {
      list.hidden = true;
      list.replaceChildren();
    }
  }

  function matchSites(raw) {
    const needle = raw.trim().toLowerCase();
    if (!needle || getMode() === null) return [];
    const scored = [];
    for (const item of getRows()) {
      const label = labelFor(item);
      const lowLabel = label.toLowerCase();
      const host = (safeURL(item.url)?.hostname || "").replace(/^www\./, "").toLowerCase();
      const aliases = PINYIN_ALIASES.get(host) || [];
      let score = 0;
      if (lowLabel === needle || host === needle || aliases.includes(needle)) score = 100;
      else if (lowLabel.startsWith(needle) || aliases.some(a => a.startsWith(needle))) score = 85;
      else if (host.startsWith(needle)) score = 70;
      else if (lowLabel.includes(needle)) score = 50;
      else if (host.includes(needle)) score = 40;
      else if (needle.length >= 2) {
        let pos = 0;
        for (const ch of lowLabel) {
          if (ch === needle[pos]) pos++;
          if (pos === needle.length) break;
        }
        if (pos === needle.length) score = 20;
      }
      if (score > 0) scored.push({ item, label, host, score, kind: "site" });
    }
    scored.sort((a, b) => b.score - a.score || (b.item.count || 0) - (a.item.count || 0));
    return scored.slice(0, 4);
  }

  async function fetchHistoryPages(needle, existingUrls) {
    if (getMode() !== "auto" || needle.length < 2 || !chrome?.history?.search) return [];
    try {
      const hits = await chrome.history.search({
        text: needle,
        startTime: Date.now() - 30 * DAY,
        maxResults: 18
      });
      const out = [];
      const seen = new Set(existingUrls);
      const hidden = getHidden();
      for (const hit of hits) {
        if (!hit.url || !hit.title) continue;
        const domain = publicDomain(hit.url);
        if (!domain || excludedHost(domain, hidden)) continue;
        const u = safeURL(hit.url);
        if (!u || (u.pathname === "/" && !u.search)) continue;
        u.hash = "";
        const norm = u.href;
        if (seen.has(norm)) continue;
        seen.add(norm);
        const title = hit.title.trim().slice(0, 64);
        if (!title) continue;
        out.push({
          item: { id: "hist-" + norm, url: norm, label: title },
          label: title,
          host: key(u.hostname),
          score: (hit.visitCount || 1),
          kind: "history"
        });
        if (out.length >= 3) break;
      }
      return out;
    } catch {
      return [];
    }
  }

  function setActive(idx) {
    activeIndex = idx;
    if (!list) return;
    const items = list.querySelectorAll(".quick-item");
    items.forEach((el, i) => el.classList.toggle("active", i === activeIndex));
  }

  function openItem(item, newTab = false) {
    close();
    if (newTab) window.open(item.url, "_blank", "noopener");
    else window.location.assign(item.url);
  }

  function paint(items, active = -1) {
    if (!list) return;
    matches = items;
    activeIndex = -1;
    if (!matches.length) {
      list.hidden = true;
      list.replaceChildren();
      return;
    }
    list.replaceChildren();
    let insertedHistorySep = false;
    matches.forEach((m, i) => {
      if (m.kind === "history" && !insertedHistorySep && i > 0) {
        insertedHistorySep = true;
        const sep = document.createElement("li");
        sep.className = "quick-sep";
        sep.setAttribute("role", "presentation");
        sep.textContent = t("quickHistoryHeading");
        list.append(sep);
      }
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      const a = document.createElement("a");
      a.className = "quick-item";
      a.href = m.item.url;
      const ico = document.createElement("span");
      ico.className = "quick-ico";
      ico.textContent = (m.label[0] || "?").toUpperCase();
      const src = faviconURL(getIconPage(m.item.id) || m.item.url);
      if (src) {
        const img = document.createElement("img");
        img.alt = "";
        img.src = src;
        img.onload = () => { if (img.naturalWidth > 0) ico.replaceChildren(img); };
      }
      const meta = document.createElement("span");
      meta.className = "quick-meta";
      const strong = document.createElement("strong");
      strong.textContent = m.label;
      const small = document.createElement("small");
      small.textContent = m.host;
      meta.append(strong, small);
      a.append(ico, meta);
      const hint = document.createElement("span");
      hint.className = "quick-hint";
      hint.textContent = "↵";
      a.append(hint);
      a.addEventListener("mousedown", ev => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        openItem(m.item, ev.metaKey || ev.ctrlKey || ev.shiftKey);
      });
      li.append(a);
      list.append(li);
    });
    list.hidden = false;
    setActive(active);
  }

  function render() {
    if (!list) return;
    const needle = query.value.trim();
    const sites = matchSites(needle);
    paint(sites);
    clearTimeout(historyTimer);
    const token = ++historyToken;
    if (getMode() === "auto" && needle.length >= 2) {
      historyTimer = setTimeout(async () => {
        const existing = sites.map(s => safeURL(s.item.url)?.href).filter(Boolean);
        const hist = await fetchHistoryPages(needle, existing);
        if (token !== historyToken || query.value.trim() !== needle) return;
        if (hist.length) paint([...sites, ...hist], activeIndex); // keep what the arrow keys chose
      }, 100);
    }
  }

  query.addEventListener("input", () => render());
  query.addEventListener("keydown", ev => {
    // While an input method is composing, these keys pick its candidates.
    if (ev.isComposing || ev.keyCode === 229 || !matches.length || list?.hidden) return;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setActive((activeIndex + 1) % matches.length);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setActive(activeIndex <= 0 ? -1 : activeIndex - 1);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      close();
    } else if (ev.key === "Enter" && activeIndex >= 0 && matches[activeIndex]) {
      ev.preventDefault();
      openItem(matches[activeIndex].item, ev.metaKey || ev.ctrlKey || ev.shiftKey);
    }
  });
  document.addEventListener("click", ev => {
    if (!form.contains(ev.target)) close();
  });

  return { close };
}
