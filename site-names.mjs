const clean = value => typeof value === "string"
  ? value.normalize("NFKC").replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim()
  : "";

const generic = /^(?:home(?:page)?|welcome|index|loading|login|log in|sign in|dashboard|untitled|new tab|not found|error|redirecting|just a moment|首页|主页|登录|登入|欢迎|加载中|文档|搜索|首页入口|官方网站)$/iu;

const PRETTY_NAMES = {
  "github.com": "GitHub",
  "figma.com": "Figma",
  "youtube.com": "YouTube",
  "bilibili.com": "Bilibili",
  "zhihu.com": "知乎",
  "weibo.com": "微博",
  "douyin.com": "抖音",
  "feishu.cn": "飞书",
  "larkoffice.com": "Lark",
  "larksuite.com": "Lark",
  "deepseek.com": "DeepSeek",
  "perplexity.ai": "Perplexity",
  "canva.com": "Canva",
  "canva.cn": "Canva",
  "dribbble.com": "Dribbble",
  "behance.net": "Behance",
  "reddit.com": "Reddit",
  "yuque.com": "语雀",
  "doubao.com": "豆包",
  "kimi.moonshot.cn": "Kimi",
  "linear.app": "Linear",
  "vercel.com": "Vercel",
  "cloudflare.com": "Cloudflare",
  "dropbox.com": "Dropbox",
  "apple.com": "Apple",
  "taobao.com": "淘宝",
  "jd.com": "京东",
  "v2ex.com": "V2EX",
  "chatgpt.com": "ChatGPT",
  "claude.ai": "Claude",
  "gemini.google.com": "Gemini",
  "notion.so": "Notion",
  "notion.com": "Notion",
  "mail.google.com": "Gmail",
  "docs.google.com": "Google Docs",
  "sheets.google.com": "Google Sheets",
  "slides.google.com": "Google Slides",
  "drive.google.com": "Google Drive",
  "calendar.google.com": "Google Calendar",
  "chromewebstore.google.com": "Chrome Web Store",
  "aistudio.google.com": "Google AI Studio",
  "notebooklm.google.com": "NotebookLM",
  "perch.rove.im": "Perch",
  "google.com": "Google",
  "x.com": "X"
};

const SHARED_HOSTS = /^(?:pages\.dev|vercel\.app|netlify\.app|github\.io|workers\.dev)$/;

// Names are often sold one level down, as in example.co.uk. These words mean
// that under any country's ending; the pairs are the other common ones.
const SECOND = /^(?:com|co|net|org|gov|edu|ac|ne|or|go|gob|gouv|govt|gv)$/;
const PAIRS = new Set("me.uk ltd.uk plc.uk sch.uk idv.tw idv.hk gr.jp lg.jp ed.jp ad.jp re.kr pe.kr web.id my.id sch.id".split(" "));
// How many labels at the end belong to the registry, not to the site.
export function endingSize(labels) {
  const [second, top] = labels.slice(-2);
  return labels.length > 2 && top.length === 2 && (SECOND.test(second) || PAIRS.has(second + "." + top)) ? 2 : 1;
}

function brief(s) {
  return s.length >= 2 && [...s].length <= 28 && s.split(" ").length <= 4 && !generic.test(s) &&
    !/[@/\\?#]|https?:|\b(?:not found|access denied|just a moment|forbidden|undefined)\b|^\d{3}\b/u.test(s.toLowerCase());
}

export function hostLabel(host) {
  const plain = String(host || "").toLowerCase().replace(/^www\./i, "").replace(/\.$/, "");
  if (PRETTY_NAMES[plain]) return PRETTY_NAMES[plain];
  const parts = plain.split(".");
  const core = parts.length >= 3 && SHARED_HOSTS.test(parts.slice(-2).join("."))
    ? parts[0]
    : parts.length >= 3 && (/^(com|net|org|gov|edu|co)$/.test(parts[parts.length - 2]) || endingSize(parts) === 2)
      ? parts[parts.length - 3]
      : parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  return core ? core[0].toUpperCase() + core.slice(1) : plain;
}

export function preferredTitle(pages, host) {
  const plain = String(host || "").toLowerCase().replace(/^www\./i, "").replace(/\.$/, "");
  if (PRETTY_NAMES[plain]) return PRETTY_NAMES[plain];
  const candidates = new Map();
  for (const { title, url, count } of pages ?? []) {
    let u;
    try { u = new URL(url); } catch { continue; }
    const home = u.pathname === "/" && !u.search;
    const parts = clean(title).split(/\s+(?:[|·•—–:\-])\s+|[｜丨]/u).map(clean).filter(Boolean);
    for (const [part, i] of [...new Map(parts.map((p, idx) => [p, idx]))]) {
      if (!brief(part) && !(plain === "x.com" && part === "X")) continue;
      if (!home && (parts.length === 1 || (i !== 0 && i !== parts.length - 1))) continue;
      const k = part.toLocaleLowerCase("en");
      const v = candidates.get(k) ?? { name: part, pages: 0, visits: 0, home: false };
      v.pages++;
      v.visits += count;
      if (home && !v.home) v.name = part;
      v.home ||= home;
      candidates.set(k, v);
    }
  }
  return [...candidates.values()]
    .filter(v => v.home || v.pages >= 2)
    .sort((a, b) => b.pages - a.pages || Number(b.home) - Number(a.home) || b.visits - a.visits || a.name.length - b.name.length || a.name.localeCompare(b.name))[0]?.name
    ?? hostLabel(host);
}
