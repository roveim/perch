export const CATEGORIES=["ai","work","design","search","other"];
const patterns=[
 ["ai",["chatgpt.com","openai.com","claude.ai","gemini.google.com","antigravity.google.com","muse.ai","perplexity.ai","copilot.microsoft.com","poe.com","deepseek.com","qwen.ai"]],
 ["work",["notion.com","notion.so","docs.dingtalk.com","dingtalk.com","larksuite.com","feishu.cn","mail.google.com","drive.google.com","docs.google.com","calendar.google.com","github.com","slack.com","atlassian.net","trello.com","linear.app","dropbox.com"]],
 ["design",["figma.com","canva.com","behance.net","dribbble.com","adobe.com","framer.com","sketch.com","penpot.app"]],
 ["search",["google.com","bing.com","baidu.com","duckduckgo.com","search.yahoo.com","search.brave.com","kagi.com","ecosia.org"]]
];
export function categoryFor(url){
 const host=new URL(url).hostname.toLowerCase().replace(/\.$/,"");
 return patterns.find(([,domains])=>domains.some(x=>host===x||host.endsWith("."+x)))?.[0]??"other";
}
