import { key, safeURL } from "./ranking.mjs";

export const CATEGORIES = ["ai", "work", "media", "tool", "design", "dev", "search", "learn", "shop", "other"];

const CAT_RULES = [
  {
    id: "ai",
    hosts: [
      "notion.com", "notion.so", "chatgpt.com", "chat.openai.com", "openai.com",
      "claude.ai", "anthropic.com", "gemini.google.com", "aistudio.google.com",
      "antigravity.google.com", "antigravity.google", "muse.ai", "perplexity.ai",
      "deepseek.com", "kimi.moonshot.cn", "doubao.com", "yuanbao.tencent.com",
      "poe.com", "grok.com", "cursor.com", "midjourney.com", "huggingface.co",
      "notebooklm.google.com", "coze.cn", "coze.com", "dify.ai", "v0.dev",
      "bolt.new", "lovable.dev", "replit.com", "copilot.microsoft.com",
      "qwen.ai", "tongyi.aliyun.com", "yiyan.baidu.com", "zhipuai.cn",
      "chatglm.cn", "manus.im", "monica.im", "gamma.app", "runwayml.com",
      "suno.com", "elevenlabs.io"
    ],
    re: /\b(ai|gpt|llm|claude|gemini|deepseek|kimi|perplexity|copilot|notion)\b/i
  },
  {
    id: "design",
    hosts: [
      "figma.com", "canva.com", "canva.cn", "dribbble.com", "behance.net",
      "pinterest.com", "huaban.com", "js.design", "mastergo.com", "lanhuapp.com",
      "modao.cc", "sketch.com", "framer.com", "webflow.com", "unsplash.com",
      "pexels.com", "iconfont.cn", "iconpark.oceanengine.com", "adobe.com",
      "coolors.co", "awwwards.com", "mobbin.com", "spline.design",
      "excalidraw.com", "miro.com", "processon.com", "penpot.app"
    ],
    re: /设计|原型|素材|配色|图标|画板|figma|canva|sketch|framer|dribbble|behance/i
  },
  {
    id: "dev",
    hosts: [
      "github.com", "gitlab.com", "bitbucket.org", "stackoverflow.com",
      "developer.mozilla.org", "npmjs.com", "pypi.org", "vercel.com",
      "netlify.com", "cloudflare.com", "aws.amazon.com", "console.cloud.google.com",
      "azure.microsoft.com", "docker.com", "supabase.com", "firebase.google.com",
      "juejin.cn", "csdn.net", "v2ex.com", "leetcode.cn", "leetcode.com",
      "codepen.io", "codesandbox.io", "postman.com", "linear.app", "sentry.io",
      "datadoghq.com", "npmjs.org", "yarnpkg.com", "rust-lang.org",
      "python.org", "go.dev"
    ],
    re: /开发|代码|编程|掘金|接口|部署|\b(github|gitlab|vercel|docker|cloud|dev|api|sdk)\b/i
  },
  {
    id: "work",
    hosts: [
      "docs.dingtalk.com", "dingtalk.com", "feishu.cn", "larksuite.com",
      "larkoffice.com", "mail.google.com", "docs.google.com", "sheets.google.com", "slides.google.com",
      "drive.google.com", "calendar.google.com",
      "atlassian.net", "slack.com", "teams.microsoft.com", "outlook.live.com",
      "outlook.office.com", "office.com", "yuque.com", "wolai.com", "flowus.cn",
      "asana.com", "trello.com", "zoom.us", "meet.google.com", "docs.qq.com",
      "shimo.im", "wps.cn", "kdocs.cn", "work.weixin.qq.com", "teambition.com",
      "tapd.cn", "ones.cn"
    ],
    re: /文档|知识库|办公|会议|日程|飞书|钉钉|协作|审批|绩效|邮箱|\b(wiki|jira|slack|zoom|wps|gmail)\b/i
  },
  {
    id: "search",
    hosts: [
      "google.com", "baidu.com", "bing.com", "duckduckgo.com",
      "sogou.com", "so.com", "yandex.com", "yahoo.com", "search.yahoo.com",
      "search.brave.com", "kagi.com", "ecosia.org", "wikipedia.org",
      "wolframalpha.com"
    ],
    re: /搜索|维基|google|百度|bing/i
  },
  {
    id: "media",
    hosts: [
      "youtube.com", "youtu.be", "bilibili.com", "netflix.com", "spotify.com",
      "music.163.com", "y.qq.com", "iqiyi.com", "v.qq.com", "youku.com",
      "twitch.tv", "vimeo.com", "douyin.com", "tiktok.com", "kwai.com",
      "kuaishou.com", "xiaoyuzhoufm.com", "podcasts.apple.com",
      "music.apple.com", "tv.apple.com", "mgtv.com",
      "x.com", "twitter.com", "xiaohongshu.com", "xhslink.com", "weibo.com",
      "weibo.cn", "zhihu.com", "instagram.com", "facebook.com", "linkedin.com",
      "reddit.com", "threads.com", "threads.net", "mp.weixin.qq.com",
      "okjike.com", "sspai.com", "36kr.com", "huxiu.com", "medium.com",
      "substack.com", "news.ycombinator.com", "theverge.com", "techcrunch.com",
      "toutiao.com", "jianshu.com", "discord.com", "mastodon.social", "bsky.app"
    ],
    re: /视频|音乐|播客|影视|直播|哔哩|抖音|小红书|微博|知乎|媒体|资讯|头条|博客|社区|\b(youtube|bilibili|netflix|spotify|twitch|x|twitter|reddit|medium|substack)\b/i
  },
  {
    id: "learn",
    hosts: [
      "coursera.org", "edx.org", "udemy.com", "khanacademy.org", "arxiv.org",
      "scholar.google.com", "weread.qq.com", "dedao.cn", "duolingo.com",
      "quizlet.com", "ankiweb.net", "douban.com", "goodreads.com", "cnki.net",
      "icourse163.org", "xuetangx.com", "imooc.com", "geekbang.org"
    ],
    re: /学习|课程|论文|读书|阅读|百科|慕课|得到|\b(arxiv|coursera|udemy|scholar)\b/i
  },
  {
    id: "tool",
    hosts: [
      "deepl.com", "translate.google.com", "fanyi.baidu.com", "dropbox.com",
      "pan.baidu.com", "aliyundrive.com", "alipan.com", "quark.cn", "icloud.com",
      "1password.com", "bitwarden.com", "tinypng.com", "remove.bg",
      "ilovepdf.com", "smallpdf.com", "speedtest.net", "regex101.com",
      "json.cn", "time.is", "weather.com", "amap.com", "map.baidu.com",
      "maps.google.com"
    ],
    re: /翻译|网盘|工具|地图|压缩|转换|测速|密码|\b(deepl|dropbox|icloud|pdf|translate)\b/i
  },
  {
    id: "shop",
    hosts: [
      "taobao.com", "tmall.com", "jd.com", "amazon.com", "amazon.cn",
      "pinduoduo.com", "apple.com", "mi.com", "suning.com", "ebay.com",
      "shopify.com", "smzdm.com", "1688.com", "ctrip.com", "meituan.com",
      "dianping.com", "fliggy.com", "12306.cn"
    ],
    re: /淘宝|天猫|京东|拼多多|购物|商城|外卖|出行|机票|酒店|\b(amazon|ebay|apple|shop)\b/i
  }
];

export function categoryFor(url, label = "", categories = null) {
  const valid = categories ? new Set(categories.map(c => c.id)) : new Set(CATEGORIES);
  const u = safeURL(url);
  const host = u ? key(u.hostname) : "";
  if (host) {
    // The most specific host wins: maps.google.com before google.com.
    let best = "", size = 0;
    for (const rule of CAT_RULES) {
      if (!valid.has(rule.id)) continue;
      for (const d of rule.hosts) {
        if (d.length > size && (host === d || host.endsWith("." + d))) { best = rule.id; size = d.length; }
      }
    }
    if (best) return best;
  }
  const text = String(label || "");
  if (text) {
    for (const rule of CAT_RULES) {
      if (valid.has(rule.id) && rule.re.test(text)) return rule.id;
    }
    if (categories) {
      const builtIn = new Set(CATEGORIES);
      const lower = text.toLowerCase();
      for (const c of categories) {
        if (!builtIn.has(c.id) && c.label.length >= 2 && lower.includes(c.label.toLowerCase())) {
          return c.id;
        }
      }
    }
  }
  return valid.has("other") ? "other" : "";
}

// Before 0.5.2 storage contained translated labels with no rename flag.
const oldLabels = {
  ai: ["AI"],
  work: ["Work", "工作"],
  design: ["Design", "设计", "設計"],
  dev: ["Dev", "开发", "開發"],
  search: ["Search", "搜索", "搜尋"],
  media: ["Media", "媒体", "媒體"],
  video: ["Video", "影音"],
  learn: ["Learn", "学习", "學習"],
  tool: ["Tools", "工具"],
  shop: ["Shop", "购物", "購物"],
  other: ["Other", "其他"],
};

export const currentCategory = id => id === "video" ? "media" : id;

export function restoreCategories(rows, defaults, removed, migrated) {
  const saved = rows.filter(c => c?.id && c?.label);
  const names = new Map(defaults.map(c => [c.id, c.label]));
  const hasMedia = saved.some(c => c.id === "media");
  const result = [];
  for (const row of saved) {
    if (row.id === "video" && hasMedia) continue;
    const id = currentCategory(row.id);
    const renamed = row.renamed ?? !oldLabels[row.id]?.includes(row.label);
    result.push(renamed || !names.has(id)
      ? { ...row, id, renamed: true }
      : { id, label: names.get(id), renamed: false });
  }
  const ids = new Set(result.map(c => c.id));
  const extras = defaults.filter(c => !ids.has(c.id) && !removed.includes(c.id));
  const end = result.findIndex(c => c.id === "other");
  result.splice(end < 0 ? result.length : end, 0, ...extras);
  if (migrated) return result;
  // Upgrade the built-in order once, keeping custom categories in their slots.
  const builtins = result.filter(c => names.has(c.id))
    .sort((a, b) => CATEGORIES.indexOf(a.id) - CATEGORIES.indexOf(b.id));
  return result.map(c => names.has(c.id) ? builtins.shift() : c);
}
