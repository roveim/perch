import { readBackup } from "./backup.mjs";
import { isHourBucket, MAX_HOUR_VISITS, MAX_DAY_MS, MAX_DAY_VISITS, safeHost, plausibleVisits, hourCap, validTzOffset, offsetOn } from "./clock.mjs";

// Chrome returns objects with their keys sorted, so compare without order.
export const stable = v => JSON.stringify(v, (_, x) => x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : typeof x === "string" ? x.toWellFormed() : x);

const SYNC_KEYS = [
  "perch_sync_meta",
  "perch_sync_prefs",
  "perch_sync_sites",
  "perch_sync_cats",
  "perch_sync_order",
  "perch_sync_labels"
];

// Chrome Sync rejects any item over 8,192 bytes. Settings that fit keep the
// 1.3 layout above, which older versions read. Larger ones (1.4.3) are split
// by row across these keys; older versions ignore that layout.
const SETTINGS_SLOTS = 12;
const SETTINGS_PREFIX = "perch_sync_set_";
const CHROME_ITEM_BYTES = 8192;
const SETTINGS_LISTS = [
  "pinnedSites", "hiddenDomains", "siteOrder", "categories",
  "removedCatIds", "categoryOverrides", "siteLabels", "fixedLabels"
];
const SETTINGS_VALUES = ["shortcutMode", "layout", "theme", "maxRows", "showFilters", "categoryOrderV2"];
const settingsKey = slot => `${SETTINGS_PREFIX}${slot}`;
export const syncKeys = [...SYNC_KEYS, ...Array.from({ length: SETTINGS_SLOTS }, (_, i) => settingsKey(i))];
export const isSettingsSyncKey = k => syncKeys.includes(k);
// Chrome stores "<" as a six-byte escape.
const storedBytes = v => utf8Bytes(JSON.stringify(v).replaceAll("<", "\\u003C"));

export function buildSyncChunks(settings, updatedAt = Date.now()) {
  const clean = readBackup({ app: "Perch", schemaVersion: 1, settings });
  return {
    perch_sync_meta: { v: 1, updatedAt },
    perch_sync_prefs: {
      shortcutMode: clean.shortcutMode,
      layout: clean.layout,
      theme: clean.theme,
      maxRows: clean.maxRows,
      showFilters: clean.showFilters,
      hiddenDomains: clean.hiddenDomains
    },
    perch_sync_sites: clean.pinnedSites,
    perch_sync_cats: {
      categories: clean.categories,
      categoryOrderV2: clean.categoryOrderV2,
      removedCatIds: clean.removedCatIds,
      categoryOverrides: clean.categoryOverrides
    },
    perch_sync_order: clean.siteOrder,
    perch_sync_labels: {
      siteLabels: clean.siteLabels,
      fixedLabels: clean.fixedLabels
    }
  };
}

export function buildSyncItems(settings, updatedAt = Date.now()) {
  const plain = buildSyncChunks(settings, updatedAt);
  if (Object.entries(plain).every(([k, v]) => utf8Bytes(k) + storedBytes(v) <= CHROME_ITEM_BYTES)) return plain;
  const clean = readBackup({ app: "Perch", schemaVersion: 1, settings });
  const g = crypto.randomUUID();
  const empty = utf8Bytes(settingsKey(SETTINGS_SLOTS)) + storedBytes({ g, r: [] });
  const slots = [[]];
  let used = empty;
  SETTINGS_LISTS.forEach((name, list) => {
    for (const item of clean[name]) {
      const row = [list, item];
      const size = storedBytes(row) + 1;
      if (empty + size > CHROME_ITEM_BYTES) throw new Error("QUOTA: setting too large");
      if (used + size > MAX_CHUNK_BYTES && slots.at(-1).length) {
        slots.push([]);
        used = empty;
      }
      slots.at(-1).push(row);
      used += size;
    }
  });
  if (slots.length > SETTINGS_SLOTS) throw new Error("QUOTA: settings too large");
  const p = Object.fromEntries(SETTINGS_VALUES.map(name => [name, clean[name]]));
  return {
    perch_sync_meta: { v: 2, updatedAt, c: slots.length, g, p },
    ...Object.fromEntries(slots.map((r, i) => [settingsKey(i), { g, r }]))
  };
}

function parseSplitSettings(raw, meta) {
  if (!Number.isFinite(meta.updatedAt) || !Number.isInteger(meta.c) || meta.c < 1 || meta.c > SETTINGS_SLOTS
    || typeof meta.g !== "string" || !meta.g || !meta.p || typeof meta.p !== "object") return null;
  const settings = Object.fromEntries(SETTINGS_VALUES.map(name => [name, meta.p[name]]));
  for (const name of SETTINGS_LISTS) settings[name] = [];
  for (let i = 0; i < meta.c; i++) {
    const part = raw[settingsKey(i)];
    // Parts can arrive separately. Wait for the full set.
    if (!part || part.g !== meta.g || !Array.isArray(part.r)) return null;
    for (const row of part.r) {
      if (!Array.isArray(row) || row.length !== 2 || !SETTINGS_LISTS[row[0]]) return null;
      settings[SETTINGS_LISTS[row[0]]].push(row[1]);
    }
  }
  return { updatedAt: meta.updatedAt, ...writer(meta), settings: readBackup({ app: "Perch", schemaVersion: 1, settings }) };
}

// Chrome settles each key on its own, so when devices save at the same moment
// the cloud can end up with parts of two copies. The split layout notices by
// its batch id; this checksum does the same for the plain one (1.4.3).
function checksum(raw) {
  const text = JSON.stringify(SYNC_KEYS.slice(1).map(k => stable(raw[k] ?? null)));
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// From 1.4.3: w is the device that wrote this copy, s the newest edit of each
// device it contains, l a random mark that stays the same from copy to copy
// until the cloud is emptied. Older versions leave all three out.
function writer({ w, s, l }) {
  if (typeof w !== "string" || !s || typeof s !== "object") return {};
  return { w, l: typeof l === "string" ? l : undefined, s: Object.fromEntries(Object.entries(s).filter(([, t]) => Number.isFinite(t))) };
}

export function parseSyncChunks(raw) {
  if (!raw || typeof raw !== "object") return null;
  const meta = raw.perch_sync_meta;
  if (meta?.v === 2) return parseSplitSettings(raw, meta);
  if (!meta || meta.v !== 1 || !Number.isFinite(meta.updatedAt)) return null;
  if (typeof meta.h === "string" && meta.h !== checksum(raw)) return null;
  const prefs = raw.perch_sync_prefs;
  const cats = raw.perch_sync_cats;
  const labels = raw.perch_sync_labels;
  if (!prefs || !cats || !labels) return null;
  const assembled = {
    shortcutMode: prefs.shortcutMode,
    pinnedSites: raw.perch_sync_sites ?? [],
    hiddenDomains: prefs.hiddenDomains ?? [],
    layout: prefs.layout,
    theme: prefs.theme,
    maxRows: prefs.maxRows,
    showFilters: prefs.showFilters,
    siteOrder: raw.perch_sync_order ?? [],
    categories: cats.categories ?? [],
    categoryOrderV2: cats.categoryOrderV2 ?? true,
    removedCatIds: cats.removedCatIds ?? [],
    categoryOverrides: cats.categoryOverrides ?? [],
    siteLabels: labels.siteLabels ?? [],
    fixedLabels: labels.fixedLabels ?? []
  };
  const settings = readBackup({ app: "Perch", schemaVersion: 1, settings: assembled });
  return { updatedAt: meta.updatedAt, ...writer(meta), settings };
}

export async function pushSync(settings, updatedAt = Date.now(), author = {}) {
  if (!chrome?.storage?.sync) return { ok: false, reason: "unavailable" };
  try {
    const items = buildSyncItems(settings, updatedAt);
    Object.assign(items.perch_sync_meta, author);
    if (items.perch_sync_meta.v === 1) items.perch_sync_meta.h = checksum(items);
    try {
      await chrome.storage.sync.set(items);
    } catch (err) {
      if (!/QUOTA_BYTES/i.test(err?.message || "")) throw err;
      await makeRoomForSettings(items, syncKeys.filter(k => !(k in items)));
    }
    return { ok: true, updatedAt };
  } catch (err) {
    return { ok: false, reason: /QUOTA_BYTES|QUOTA:/i.test(err?.message || "") ? "quota" : "error" };
  }
}

// The keys of the layout not in use stay for a while. Another device may be
// saving in that layout right now: Chrome settles each key separately, and
// deleting them could leave its copy with parts missing.
export async function dropUnusedLayout() {
  try {
    const { perch_sync_meta: meta } = await chrome.storage.sync.get("perch_sync_meta");
    if (meta?.v !== 1 && meta?.v !== 2) return;
    const used = k => k === "perch_sync_meta" || (meta.v === 1 ? SYNC_KEYS.includes(k)
      : Array.from({ length: meta.c }, (_, i) => settingsKey(i)).includes(k));
    const old = Object.keys(await chrome.storage.sync.get(syncKeys.filter(k => !used(k))));
    if (old.length) await chrome.storage.sync.remove(old);
  } catch { /* tried again later */ }
}

// Statistics may already fill the shared space. Settings come first: free this
// device's own statistics, store the settings, then let the worker upload the
// statistics again in whatever space is left.
async function makeRoomForSettings(items, unused) {
  const { perchDeviceId } = await chrome.storage.local.get("perchDeviceId");
  await removeActivityLane(perchDeviceId);
  try {
    await chrome.storage.sync.remove(unused);
    await chrome.storage.sync.set(items);
  } finally {
    void Promise.resolve(chrome.runtime?.sendMessage?.({ type: "perch-stats", action: "sync-now" })).catch(() => {});
  }
}

export async function pullSync() {
  if (!chrome?.storage?.sync) return null;
  try {
    const raw = await chrome.storage.sync.get(syncKeys);
    return parseSyncChunks(raw);
  } catch {
    return null;
  }
}

// Activity sync (1.4): every device writes only its own lane of keys,
// perch_act2_<deviceId>_<slot>. A device never rewrites another device's
// lane, so two devices online at once, or one coming back from offline,
// cannot overwrite each other. The shared 1.3 keys are ignored and removed.
export const legacyActivityKeys = Array.from({ length: 12 }, (_, i) => `perch_sync_act_${i}`);
const LANE_PREFIX = "perch_act2_";
const HOURLY_PREFIX = "perch_acth_";
const LANE_SLOTS = 4;
const HOURLY_SLOTS = 2;
const LANE_VERSION = 2;
const HOURLY_VERSION = 1;
const HOURLY_DAYS = 7;
const HOURLY_SHARE_RATIO = 0.30;
const LANE_EXPIRY_MS = 180 * 86400000;
const REFRESH_MS = 12 * 3600000;
const MAX_TOTAL_SYNC_BYTES = 95000;
const MAX_CHUNK_BYTES = 7200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEVICE_RE = /^[a-z0-9]{4,32}$/;
const LANE_KEY_RE = /^perch_act2_([a-z0-9]{4,32})_(\d+)$/;
const HOURLY_KEY_RE = /^perch_acth_([a-z0-9]{4,32})_(\d+)$/;
const ALL_DATES = "9999-12-31";
const encoder = new TextEncoder();
const utf8Bytes = str => encoder.encode(str).length;
const itemBytes = (k, v) => utf8Bytes(k) + utf8Bytes(JSON.stringify(v));

export const laneKey = (deviceId, slot) => `${LANE_PREFIX}${deviceId}_${slot}`;
export const hourlyLaneKey = (deviceId, slot) => `${HOURLY_PREFIX}${deviceId}_${slot}`;
export const isActivitySyncKey = k => typeof k === "string" && (k.startsWith(LANE_PREFIX) || k.startsWith(HOURLY_PREFIX) || legacyActivityKeys.includes(k));

function cleanDayTotals(hosts) {
  const h = {};
  if (!hosts || typeof hosts !== "object" || Array.isArray(hosts)) return h;
  for (const [host, pair] of Object.entries(hosts)) {
    if (!safeHost(host) || !Array.isArray(pair) || pair.length !== 2) continue;
    const [ms, n] = pair;
    if (Number.isFinite(ms) && ms >= 0 && ms <= MAX_DAY_MS && Number.isInteger(n) && n >= 0
      && n <= MAX_DAY_VISITS && (ms > 0 || n > 0) && plausibleVisits(ms, n, 24)) {
      h[host] = [Math.round(ms), n];
    }
  }
  return h;
}

export function summarizeLocalDays(localDays, deviceId) {
  const out = [];
  for (const [date, hosts] of Object.entries(localDays || {})) {
    if (!DATE_RE.test(date) || !hosts || typeof hosts !== "object") continue;
    const cap = hourCap(date);
    const h = {};
    for (const [host, hours] of Object.entries(hosts)) {
      if (!safeHost(host) || !hours || typeof hours !== "object") continue;
      let ms = 0, n = 0;
      for (const [hour, pair] of Object.entries(hours)) {
        if (!isHourBucket(hour) || !Array.isArray(pair) || pair.length !== 2) continue;
        const tMs = Number(pair[0]), tN = Number(pair[1]);
        if (!Number.isFinite(tMs) || !Number.isFinite(tN) || tMs < 0 || tN < 0 || tMs > cap
          || tN > MAX_HOUR_VISITS || !plausibleVisits(tMs, tN)) continue;
        ms += tMs;
        n += tN;
      }
      if ((ms > 0 || n > 0) && ms <= MAX_DAY_MS && n <= MAX_DAY_VISITS) h[host] = [Math.round(ms), Math.round(n)];
    }
    if (Object.keys(h).length) out.push({ d: date, b: deviceId, h });
  }
  return out;
}

// One day as lane rows. A day too large for one item is split, and may take
// half the space at most: beyond that the least used sites are left out, so it
// cannot keep the other days from syncing. Rows go from small to large, as 1.4.2
// keeps only the last row of a date.
function dayRows({ d, h }, limit) {
  const rows = [];
  let size = 0, used = 0;
  for (const [host, pair] of Object.entries(h).sort(([, a], [, b]) => b[0] - a[0])) {
    const bytes = utf8Bytes(JSON.stringify([host, pair]));
    if (used + bytes > limit) break;
    if (!rows.length || size + bytes > MAX_CHUNK_BYTES - 300) { rows.push([d, {}]); size = 0; }
    rows.at(-1)[1][host] = pair;
    size += bytes;
    used += bytes;
  }
  return rows.reverse();
}

// Pack this device's day totals, newest first, into at most LANE_SLOTS keys
// within `budget` bytes. `from` is the first date the lane is complete for:
// null when nothing had to be left out.
export function packLane(deviceId, entries, budget, updatedAt = Date.now()) {
  const days = [...(entries || [])].filter(e => e && DATE_RE.test(e.d)).sort((a, b) => b.d.localeCompare(a.d));
  const generation = crypto.randomUUID();
  const build = (slots, from) => {
    const items = {};
    slots.forEach((rows, i) => {
      items[laneKey(deviceId, i)] = i === 0
        ? { v: LANE_VERSION, t: updatedAt, c: slots.length, from, g: generation, e: rows }
        : { g: generation, e: rows };
    });
    return items;
  };
  const fits = items => {
    let total = 0;
    for (const [k, v] of Object.entries(items)) {
      const b = itemBytes(k, v);
      if (b > MAX_CHUNK_BYTES) return false;
      total += b;
    }
    return total <= budget;
  };
  // Measure with the widest header the lane can end up with.
  let slots = [[]], kept = 0;
  const place = (now, row) => {
    const grown = [...now.slice(0, -1), [...now.at(-1), row]];
    if (fits(build(grown, ALL_DATES))) return grown;
    const added = [...now, [row]];
    return now.length < LANE_SLOTS && fits(build(added, ALL_DATES)) ? added : null;
  };
  for (const entry of days) {
    const rows = dayRows(entry, budget / 2);
    const next = rows.length ? rows.reduce((now, row) => now && place(now, row), slots) : null;
    if (!next) break;
    slots = next; kept++;
  }
  const truncated = kept < days.length;
  const flat = slots.flat();
  const from = truncated ? (flat.length ? flat[flat.length - 1][0] : ALL_DATES) : null;
  const items = build(slots, from);
  const removeKeys = Array.from({ length: LANE_SLOTS }, (_, i) => laneKey(deviceId, i)).filter(k => !(k in items));
  return { items, removeKeys, keptDays: kept, truncated };
}

// Read every complete lane. Returns entries plus, per device, the first date
// its lane covers (null: all dates).
export function parseLanes(all, now = Date.now()) {
  const lanes = new Map(), entries = [], stale = [];
  const heads = new Map();
  for (const [k, val] of Object.entries(all || {})) {
    const m = LANE_KEY_RE.exec(k);
    if (m && m[2] === "0") heads.set(m[1], val);
  }
  for (const [dev, head] of heads) {
    if (!head || head.v !== LANE_VERSION || !Number.isInteger(head.c) || head.c < 1 || head.c > LANE_SLOTS
      || !Number.isFinite(head.t)) continue;
    if (now - head.t > LANE_EXPIRY_MS) {
      for (let i = 0; i < LANE_SLOTS; i++) if (laneKey(dev, i) in all) stale.push(laneKey(dev, i));
      continue;
    }
    if (typeof head.g !== "string" || !head.g) continue;
    const rows = [];
    let complete = true;
    for (let i = 0; i < head.c; i++) {
      const part = i === 0 ? head : all[laneKey(dev, i)];
      if (!part || part.g !== head.g || !Array.isArray(part.e)) { complete = false; break; }
      rows.push(...part.e);
    }
    // A lane whose later keys have not arrived yet is skipped this round.
    if (!complete) continue;
    const from = head.from === null ? null : (typeof head.from === "string" && DATE_RE.test(head.from) ? head.from : ALL_DATES);
    lanes.set(dev, from);
    const byDate = new Map();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2 || !DATE_RE.test(row[0])) continue;
      if (from && row[0] < from) continue;
      const h = cleanDayTotals(row[1]);
      if (Object.keys(h).length) byDate.set(row[0], { ...byDate.get(row[0]), ...h });
    }
    for (const [d, h] of byDate) entries.push({ d, b: dev, h });
  }
  return { lanes, entries, stale };
}

export function laneBudget(settingsBytes, otherDevices, free = Infinity) {
  const share = Math.floor((MAX_TOTAL_SYNC_BYTES - settingsBytes) / (otherDevices + 1));
  return Math.max(0, Math.min(LANE_SLOTS * MAX_CHUNK_BYTES, share, free));
}

export function hourlyLaneBudget(settingsBytes, otherDevices, free = Infinity) {
  const share = Math.floor((MAX_TOTAL_SYNC_BYTES - settingsBytes) / (otherDevices + 1));
  const cap = otherDevices === 0
    ? HOURLY_SLOTS * MAX_CHUNK_BYTES
    : Math.min(HOURLY_SLOTS * MAX_CHUNK_BYTES, Math.floor(share * HOURLY_SHARE_RATIO));
  return Math.max(0, Math.min(cap, free));
}

// Collect the most recent `HOURLY_DAYS` local dates with validated hourly rows.
export function extractLocalHourlyDays(localDays, deviceId, keepDates = null) {
  const allow = keepDates ? new Set(keepDates) : null;
  const out = [];
  const dates = Object.keys(localDays || {})
    .filter(d => DATE_RE.test(d) && (!allow || allow.has(d)))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, HOURLY_DAYS);
  for (const date of dates) {
    const hosts = localDays[date];
    if (!hosts || typeof hosts !== "object") continue;
    const cap = hourCap(date);
    const h = {};
    for (const [host, hours] of Object.entries(hosts)) {
      if (!safeHost(host) || !hours || typeof hours !== "object") continue;
      const cleanHours = {};
      for (const [hour, pair] of Object.entries(hours)) {
        if (!isHourBucket(hour) || !Array.isArray(pair) || pair.length !== 2) continue;
        const tMs = Number(pair[0]), tN = Number(pair[1]);
        if (!Number.isFinite(tMs) || !Number.isFinite(tN) || tMs < 0 || tN < 0 || !(tMs > 0 || tN > 0)
          || tMs > cap || tN > MAX_HOUR_VISITS || !plausibleVisits(tMs, tN)) continue;
        cleanHours[String(Number(hour))] = [Math.round(tMs), Math.round(tN)];
      }
      if (Object.keys(cleanHours).length) h[host] = cleanHours;
    }
    if (Object.keys(h).length) out.push({ d: date, b: deviceId, h });
  }
  return out;
}

// Pack recent hourly summaries into separate perch_acth_<deviceId>_<slot> keys.
// Each host row is packed independently so even a 100-domain day splits cleanly
// across slots without exceeding Chrome Sync's 8,192 B per-item limit.
// `zone` is one offset, or a function giving each date's own: the days before
// a trip were recorded in another zone.
export function packHourlyLane(deviceId, entries, budget, updatedAt = Date.now(), zone = offsetOn) {
  const zoneOf = typeof zone === "function" ? zone : () => zone;
  const days = [...(entries || [])]
    .filter(e => e && DATE_RE.test(e.d) && e.h && typeof e.h === "object")
    .sort((a, b) => b.d.localeCompare(a.d))
    .slice(0, HOURLY_DAYS);
  const allKeys = Array.from({ length: HOURLY_SLOTS }, (_, i) => hourlyLaneKey(deviceId, i));
  const zones = days.map(e => validTzOffset(zoneOf(e.d)) ? zoneOf(e.d) : 0);
  const tz = zones[0] ?? 0;
  if (!days.length || budget < 200) {
    return { items: {}, removeKeys: allKeys, bytes: 0, keptHosts: 0, totalHosts: 0, truncated: days.length > 0 };
  }
  const dateIndex = new Map(days.map((e, i) => [e.d, i]));
  const totalByDate = days.map(e => Object.keys(e.h).length);
  const keptByDate = days.map(() => 0);
  const hostRows = [];
  for (const e of days) {
    const dIdx = dateIndex.get(e.d);
    for (const [host, hours] of Object.entries(e.h)) {
      if (!safeHost(host) || !hours || typeof hours !== "object") continue;
      const flat = [dIdx, host];
      let sumMs = 0, sumN = 0;
      const sortedHrs = Object.keys(hours).filter(isHourBucket).sort((a, b) => Number(a) - Number(b));
      for (const hr of sortedHrs) {
        const pair = hours[hr];
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const ms = Math.round(Number(pair[0])), n = Math.round(Number(pair[1]));
        if (!(ms > 0 || n > 0)) continue;
        flat.push(Number(hr), ms, n);
        sumMs += ms;
        sumN += n;
      }
      if (flat.length > 2) hostRows.push({ dIdx, sumMs, sumN, row: flat });
    }
  }
  // Keep newest day first, then highest-impact hosts first so any trimming only drops tiny tail hosts.
  hostRows.sort((a, b) => a.dIdx - b.dIdx || b.sumMs - a.sumMs || b.sumN - a.sumN);
  const generation = crypto.randomUUID();
  const dateMeta = completeFlags => days.map((e, i) => [e.d, completeFlags ? completeFlags[i] : 0, ...(zones[i] === tz ? [] : [zones[i]])]);
  const build = (slots, completeFlags) => {
    const items = {};
    slots.forEach((rows, i) => {
      items[hourlyLaneKey(deviceId, i)] = i === 0
        ? { v: HOURLY_VERSION, t: updatedAt, c: slots.length, tz, g: generation, d: dateMeta(completeFlags), h: rows }
        : { g: generation, h: rows };
    });
    return items;
  };
  const measure = items => {
    let total = 0;
    for (const [k, v] of Object.entries(items)) {
      const b = itemBytes(k, v);
      if (b > MAX_CHUNK_BYTES) return -1;
      total += b;
    }
    return total <= budget ? total : -1;
  };
  const slots = [[]];
  let keptHosts = 0;
  for (const item of hostRows) {
    const last = slots.length - 1;
    const grown = slots.map((x, i) => (i === last ? [...x, item.row] : x));
    if (measure(build(grown, null)) >= 0) {
      slots[last].push(item.row);
      keptByDate[item.dIdx]++;
      keptHosts++;
      continue;
    }
    if (slots.length >= HOURLY_SLOTS) break;
    const added = [...slots, [item.row]];
    if (measure(build(added, null)) < 0) break;
    slots.push([item.row]);
    keptByDate[item.dIdx]++;
    keptHosts++;
  }
  if (keptHosts === 0) {
    return { items: {}, removeKeys: allKeys, bytes: 0, keptHosts: 0, totalHosts: hostRows.length, truncated: hostRows.length > 0 };
  }
  const completeFlags = days.map((_, i) => (keptByDate[i] >= totalByDate[i] ? 1 : 0));
  const items = build(slots, completeFlags);
  const bytes = measure(items);
  const removeKeys = allKeys.filter(k => !(k in items));
  return { items, removeKeys, bytes: Math.max(0, bytes), keptHosts, totalHosts: hostRows.length, truncated: keptHosts < hostRows.length };
}

export function parseHourlyLanes(all, now = Date.now()) {
  const lanes = new Map(), entries = [], stale = [];
  const heads = new Map();
  for (const [k, val] of Object.entries(all || {})) {
    const m = HOURLY_KEY_RE.exec(k);
    if (m && m[2] === "0") heads.set(m[1], val);
  }
  for (const [dev, head] of heads) {
    if (!head || head.v !== HOURLY_VERSION || !Number.isInteger(head.c) || head.c < 1 || head.c > HOURLY_SLOTS
      || !Number.isFinite(head.t) || !validTzOffset(head.tz) || !Array.isArray(head.d)) continue;
    if (now - head.t > LANE_EXPIRY_MS) {
      for (let i = 0; i < HOURLY_SLOTS; i++) if (hourlyLaneKey(dev, i) in all) stale.push(hourlyLaneKey(dev, i));
      continue;
    }
    if (typeof head.g !== "string" || !head.g) continue;
    const rows = [];
    let complete = true;
    for (let i = 0; i < head.c; i++) {
      const part = i === 0 ? head : all[hourlyLaneKey(dev, i)];
      if (!part || part.g !== head.g || !Array.isArray(part.h)) { complete = false; break; }
      rows.push(...part.h);
    }
    if (!complete) continue;
    const dateMeta = [];
    let badMeta = false;
    for (const dm of head.d) {
      if (!Array.isArray(dm) || dm.length < 2 || dm.length > 3 || !DATE_RE.test(dm[0]) || (dm[1] !== 0 && dm[1] !== 1)
        || dm.length === 3 && !validTzOffset(dm[2])) {
        badMeta = true;
        break;
      }
      dateMeta.push({ d: dm[0], partial: dm[1] === 0, tz: dm[2] ?? head.tz });
    }
    if (badMeta || !dateMeta.length) continue;
    const byDate = dateMeta.map(m => ({ d: m.d, b: dev, tz: m.tz, partial: m.partial, h: {} }));
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 5 || (row.length - 2) % 3 !== 0) continue;
      const dIdx = row[0], host = row[1];
      if (!Number.isInteger(dIdx) || dIdx < 0 || dIdx >= byDate.length || !safeHost(host)) continue;
      const target = byDate[dIdx];
      const cap = hourCap(target.d);
      const cleanHours = target.h[host] ??= {};
      for (let j = 2; j < row.length; j += 3) {
        const hr = row[j], ms = row[j + 1], n = row[j + 2];
        if (!Number.isInteger(hr) || !isHourBucket(hr) || !Number.isFinite(ms) || !Number.isFinite(n)
          || ms < 0 || n < 0 || !(ms > 0 || n > 0) || ms > cap || n > MAX_HOUR_VISITS || !plausibleVisits(ms, n)) continue;
        cleanHours[String(hr)] = [Math.round(ms), Math.round(n)];
      }
      if (!Object.keys(cleanHours).length) delete target.h[host];
    }
    lanes.set(dev, new Set(dateMeta.map(m => m.d)));
    for (const e of byDate) {
      if (Object.keys(e.h).length) entries.push(e);
    }
  }
  return { lanes, entries, stale };
}

const contents = item => item && { ...item, t: 0, g: 0 };

// `written` remembers this device's last uploads: {t: time, g: [batch ids]}.
// `remember` stores the next one before it is sent. `tidy`: this device's date
// can be trusted, so lanes unused for half a year may go.
export async function pushActivitySync(myDeviceId, localDays, now = Date.now(), { zone = offsetOn, written = null, remember = null, tidy = true } = {}) {
  if (!chrome?.storage?.sync || !DEVICE_RE.test(myDeviceId || "")) return { ok: false, reason: "unavailable" };
  try {
    const all = await chrome.storage.sync.get(null);
    const head = all[laneKey(myDeviceId, 0)];
    // A newer upload under this ID that is not ours: this browser profile was
    // copied to another computer, and both now use the same ID.
    if (written && head?.t > written.t && !written.g.includes(head.g)) return { ok: false, reason: "copied" };
    const { stale } = parseLanes(all, now);
    const { stale: staleHourly } = parseHourlyLanes(all, now);
    const mine = new Set([
      ...Array.from({ length: LANE_SLOTS }, (_, i) => laneKey(myDeviceId, i)),
      ...Array.from({ length: HOURLY_SLOTS }, (_, i) => hourlyLaneKey(myDeviceId, i))
    ]);
    const drop = new Set([...(tidy ? [...stale, ...staleHourly] : []), ...legacyActivityKeys.filter(k => k in all)]);
    // Space is shared fairly: settings first, then an equal share per device
    // across both its daily and hourly lanes. A device above its share shrinks at its next push.
    let settingsBytes = 0, otherLaneBytes = 0;
    const otherDevices = new Set();
    for (const [k, v] of Object.entries(all)) {
      if (mine.has(k) || drop.has(k)) continue;
      const m = LANE_KEY_RE.exec(k) || HOURLY_KEY_RE.exec(k);
      if (m) { otherLaneBytes += itemBytes(k, v); otherDevices.add(m[1]); }
      else settingsBytes += itemBytes(k, v);
    }
    const free = Math.max(0, MAX_TOTAL_SYNC_BYTES - settingsBytes - otherLaneBytes - 160);
    const share = Math.floor((MAX_TOTAL_SYNC_BYTES - settingsBytes) / (otherDevices.size + 1));
    const deviceBudget = otherDevices.size === 0
      ? Math.min((LANE_SLOTS + HOURLY_SLOTS) * MAX_CHUNK_BYTES, free)
      : Math.max(0, Math.min(share, free));
    const hourlyCap = hourlyLaneBudget(settingsBytes, otherDevices.size, deviceBudget);
    const hourlyPacked = packHourlyLane(myDeviceId, extractLocalHourlyDays(localDays, myDeviceId).filter(e => typeof zone !== "function" || zone(e.d) !== null), hourlyCap, now, zone);
    const dailyBudget = Math.max(0, Math.min(LANE_SLOTS * MAX_CHUNK_BYTES, deviceBudget - hourlyPacked.bytes));
    const packed = packLane(myDeviceId, summarizeLocalDays(localDays, myDeviceId), dailyBudget, now);
    if (drop.size) await chrome.storage.sync.remove([...drop]).catch(() => {});
    const removeKeys = [
      ...packed.removeKeys.filter(k => k in all),
      ...hourlyPacked.removeKeys.filter(k => k in all)
    ];
    if (removeKeys.length) await chrome.storage.sync.remove(removeKeys);
    const toSet = { ...packed.items, ...hourlyPacked.items };
    // Sending the same content again would only wake the other devices.
    const unchanged = !removeKeys.length && now - head?.t < REFRESH_MS && now >= head?.t
      && Object.entries(toSet).every(([k, v]) => stable(contents(all[k])) === stable(contents(v)));
    if (!unchanged) {
      await remember?.({ t: now, g: [packed.items[laneKey(myDeviceId, 0)].g, ...(written?.g || [])].slice(0, 5) });
      await chrome.storage.sync.set(toSet);
    }
    return {
      ok: true,
      unchanged,
      keptDays: packed.keptDays,
      truncated: packed.truncated,
      hourlyTruncated: hourlyPacked.truncated,
      hourlyHosts: hourlyPacked.keptHosts
    };
  } catch (err) {
    return { ok: false, reason: /QUOTA/i.test(err?.message || "") ? "quota" : "error" };
  }
}

export async function removeActivityLane(myDeviceId) {
  if (!chrome?.storage?.sync || !DEVICE_RE.test(myDeviceId || "")) return false;
  const keys = [
    ...Array.from({ length: LANE_SLOTS }, (_, i) => laneKey(myDeviceId, i)),
    ...Array.from({ length: HOURLY_SLOTS }, (_, i) => hourlyLaneKey(myDeviceId, i))
  ];
  try {
    await chrome.storage.sync.remove(keys);
    return true;
  } catch {
    return false;
  }
}

export async function pullActivitySyncState(myDeviceId, now = Date.now()) {
  if (!chrome?.storage?.sync) return { ok: false, entries: [], lanes: new Map(), hourlyEntries: [], hourlyLanes: new Map() };
  try {
    const all = await chrome.storage.sync.get(null);
    const { lanes, entries } = parseLanes(all, now);
    const { lanes: hourlyLanes, entries: hourlyEntries } = parseHourlyLanes(all, now);
    lanes.delete(myDeviceId);
    hourlyLanes.delete(myDeviceId);
    return {
      ok: true,
      entries: entries.filter(e => e.b !== myDeviceId),
      lanes,
      hourlyEntries: hourlyEntries.filter(e => e.b !== myDeviceId),
      hourlyLanes
    };
  } catch {
    return { ok: false, entries: [], lanes: new Map(), hourlyEntries: [], hourlyLanes: new Map() };
  }
}

export async function readSyncStatus(myDeviceId, now = Date.now()) {
  if (!chrome?.storage?.sync) return null;
  try {
    const all = await chrome.storage.sync.get(null);
    if (!all || typeof all !== "object") return null;
    const { lanes } = parseLanes(all, now);
    const meta = all.perch_sync_meta;
    const myHead = myDeviceId ? all[laneKey(myDeviceId, 0)] : null;
    const devices = new Set(lanes.keys());
    for (const [k, val] of Object.entries(all)) {
      const m = LANE_KEY_RE.exec(k);
      if (m && m[2] === "0" && val && val.v === LANE_VERSION && Number.isFinite(val.t) && now - val.t <= LANE_EXPIRY_MS) {
        devices.add(m[1]);
      }
    }
    if (myDeviceId) devices.add(myDeviceId);
    const updatedAt = Math.max(
      Number.isFinite(meta?.updatedAt) ? meta.updatedAt : 0,
      Number.isFinite(myHead?.t) ? myHead.t : 0
    );
    const truncated = Boolean(myHead && myHead.v === LANE_VERSION && myHead.from !== null);
    return { devices: devices.size || 1, updatedAt, truncated };
  } catch {
    return null;
  }
}
