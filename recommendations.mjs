import { endingSize, preferredTitle } from "./site-names.mjs";
import { endings } from "./endings.mjs";
import { bounds } from "./ranking.mjs";

// A conservative offline check, not a public-reachability test: a real ending,
// and no part in front of the site's own name that marks a private or sign-in host.
const noiseSubdomains = new Set((
  "staging stage vpn intranet corp internal private local localhost lan home office test example invalid onion " +
  "admin uat accounts login signin auth sso oauth idp static cdn assets img images api ws passport account"
).split(" "));
const reservedNames = new Set(["example", "localhost", "invalid"]);
const knownApps = new Set(["admin.shopify.com"]);
const sharedHosting = new Set("github.io pages.dev netlify.app vercel.app appspot.com herokuapp.com cloudfront.net firebaseapp.com web.app workers.dev fly.dev azurewebsites.net".split(" "));

export function publicDomain(raw) {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null;
    const labels = u.hostname.toLowerCase().replace(/\.$/, "").split(".");
    if (labels.length < 2 || labels.some(l => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return null;
    const tld = labels.at(-1), pair = labels.slice(-2).join(".");
    if (!endings.has(tld) || (tld === "us" && labels.length > 2 && labels.at(-2).length === 2)) return null;
    const own = labels.length - endingSize(labels) - 1; // position of the site's own name
    if (reservedNames.has(labels[own])) return null;
    if (labels.slice(0, own).some(l => noiseSubdomains.has(l)) && !knownApps.has(labels.join("."))) return null;
    if (sharedHosting.has(pair) && labels.length < 3) return null;
    return labels.join(".");
  } catch {
    return null;
  }
}

export function excludedHost(host, excluded) {
  return !!host && (excluded.has(host) || excluded.has(host.startsWith("www.") ? host.slice(4) : "www." + host));
}

const LIMIT = 5000;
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
  const pages = [...urls];
  const counts = Object.create(null);
  const namings = new Map();
  let next = 0, failed = 0;

  async function read() {
    while (next < pages.length) {
      const [url, [domain, title]] = pages[next++];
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

  await Promise.all(Array.from({ length: Math.min(12, pages.length) }, read));
  if (pages.length && failed === pages.length) throw Error("History visit detail unavailable");

  for (const [domain, named] of namings) {
    const ranked = named.sort((a, b) => b.count - a.count || a.url.length - b.url.length);
    iconPages.set(domain, ranked.slice(0, 3).map(v => v.url));
  }

  const ordered = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    domains: ordered.slice(0, 120).map(([domain, count]) => [domain, count, preferredTitle(namings.get(domain), domain)]),
    limited: hits.length >= LIMIT || failed > 0,
    end,
    savedAt: now
  };
}
