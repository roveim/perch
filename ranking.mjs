export const DAY = 86400000;

// Rolling 30-day window including today's latest visits.
export function bounds(now = Date.now()) {
  return { start: now - 30 * DAY, end: now };
}

export function safeURL(value, base = false) {
  try {
    const raw = String(value || "").trim();
    if (!raw) return null;
    const u = new URL(base && !/^[\w+.-]+:\/\//.test(raw) ? "https://" + raw : raw);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && u.hostname ? u : null;
  } catch {
    return null;
  }
}

export function key(host) {
  return String(host || "").toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
}

export function normalizeAdded(name, url, sites) {
  const u = safeURL(url, true);
  if (!u) return { error: "invalidUrl" };
  u.hash = "";
  const host = key(u.hostname);
  if (sites.some(s => safeURL(s.url)?.href === u.href)) return { error: "duplicateUrl" };
  if (sites.some(s => !s.prefix && (s.aliases ?? []).some(a => key(a) === host))) return { error: "duplicateDomain" };
  return {
    item: {
      id: "custom-" + host + "-" + Date.now().toString(36),
      label: String(name || "").trim().slice(0, 40) || host,
      url: u.href,
      aliases: [host],
      custom: true
    }
  };
}
