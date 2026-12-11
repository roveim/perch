import { preferredTitle } from "./site-names.mjs";
import { bounds } from "./ranking.mjs";

// A conservative offline allowlist, not a public-reachability test.
const tiers = new Set((
  "com org net edu gov mil io ai so me app dev co info biz tv xyz online site tech shop store blog cloud news digital design live media world art mobi work link social games wiki im fm gg " +
  "de fr es it nl be ch at dk se no fi is pl cz sk hu ro bg gr pt ie lt lv ee hr si rs ua tr ru il jp kr cn tw hk mo sg my th vn id ph in pk bd np au nz ca us mx br ar cl pe co uy za eg ng ke ma sa ae qa om kw bh uk " +
  "eus cat gal scot wales"
).split(/\s+/));

const unrestrictedCountryTiers = new Set(
  "ai io so co me tv im fm gg de fr es it nl be ch at dk se no fi is pl cz sk hu ro bg gr pt ie lt lv ee hr si rs ua tr ru il jp kr cn tw hk mo sg my th vn id ph in pk bd np au nz ca us mx br ar cl pe uy za eg ng ke ma sa ae qa om kw bh".split(" ")
);

const multiTiers = new Set((
  "co.uk org.uk me.uk ac.uk gov.uk net.uk ltd.uk plc.uk com.cn net.cn org.cn gov.cn edu.cn com.tw net.tw org.tw gov.tw edu.tw idv.tw " +
  "co.jp ne.jp or.jp ac.jp go.jp co.kr or.kr go.kr ac.kr com.hk net.hk org.hk com.sg net.sg org.sg com.au net.au org.au edu.au gov.au co.nz net.nz org.nz " +
  "co.in net.in org.in ac.in gov.in com.br net.br org.br com.mx org.mx com.ar com.tr com.my com.ph com.vn co.id web.id co.th com.sa co.za com.ua"
).split(" "));

const privateLabels = new Set("localhost local intranet internal private lan home corp office vpn test example invalid onion".split(" "));
const noiseSubdomains = new Set("staging stage vpn intranet corp internal private local localhost admin uat accounts login signin auth sso oauth idp static cdn assets img images api ws passport account".split(" "));
const sharedHosting = new Set("github.io pages.dev netlify.app vercel.app appspot.com herokuapp.com cloudfront.net firebaseapp.com web.app workers.dev fly.dev azurewebsites.net".split(" "));

export function publicDomain(raw) {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null;
    const labels = u.hostname.toLowerCase().replace(/\.$/, "").split(".");
    if (labels.length < 2 || labels.some(l => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l) || privateLabels.has(l))) return null;
    const tld = labels.at(-1), pair = labels.slice(-2).join(".");
    if (!tiers.has(tld) || (tld === "us" && labels.length > 2 && labels.at(-2).length === 2)) return null;
    const suffixSize = multiTiers.has(pair) ? 2 : 1;
    if (labels.length <= suffixSize) return null;
    if (tld.length === 2 && suffixSize === 1 && !unrestrictedCountryTiers.has(tld)) return null;
    if (tld.length === 2 && suffixSize === 1 && labels.length > 2 && /^(com|co|net|org|gov|edu|ac|ne|or|go)$/.test(labels.at(-2))) return null;
    if (labels.slice(0, -suffixSize - 1).some(l => noiseSubdomains.has(l))) return null;
    if (sharedHosting.has(pair) && labels.length < 3) return null;
    return labels.join(".");
  } catch {
    return null;
  }
}

export function excludedHost(host, excluded) {
  return !!host && (excluded.has(host) || excluded.has(host.startsWith("www.") ? host.slice(4) : "www." + host));
}

const LIMIT = 2500;
const MAX_VISIT_QUERIES = 900;
const SKIP = new Set(["auto_subframe", "manual_subframe"]);
export const MAX_RECOMMENDED = 32;

export async function recommend(history, now = Date.now(), iconPages = new Map(), excluded = new Set()) {
  const { start, end } = bounds(now);
  const hits = await history.search({ text: "", startTime: start, endTime: end, maxResults: LIMIT });
  const urls = new Map();
  for (const hit of hits) {
    const domain = publicDomain(hit.url);
    if (domain && !excludedHost(domain, excluded)) {
      urls.set(hit.url, [domain, hit.title]);
    }
  }
  const bounded = [...urls].slice(0, MAX_VISIT_QUERIES);
  const counts = Object.create(null);
  const namings = new Map();
  let next = 0, failed = 0;

  async function read() {
    while (next < bounded.length) {
      const [url, [domain, title]] = bounded[next++];
      try {
        const visits = await history.getVisits({ url });
        const n = visits.filter(v => v.isLocal === true && v.visitTime >= start && v.visitTime <= end && !SKIP.has(v.transition)).length;
        if (n) {
          counts[domain] = (counts[domain] ?? 0) + n;
          if (!namings.has(domain)) namings.set(domain, []);
          namings.get(domain).push({ title, url, count: n });
        }
      } catch {
        failed++;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(12, bounded.length) }, read));
  if (bounded.length && failed === bounded.length) throw Error("History visit detail unavailable");

  for (const [domain, pages] of namings) {
    const ranked = pages.sort((a, b) => b.count - a.count || a.url.length - b.url.length);
    iconPages.set(domain, ranked.slice(0, 3).map(v => v.url));
  }

  const ordered = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    domains: ordered.slice(0, 120).map(([domain, count]) => [domain, count, preferredTitle(namings.get(domain), domain)]),
    limited: hits.length >= LIMIT || urls.size > MAX_VISIT_QUERIES || failed > 0,
    end,
    savedAt: now
  };
}
