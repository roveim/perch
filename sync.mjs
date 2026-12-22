import { readBackup } from "./backup.mjs";
import { isHourBucket, MAX_HOUR_VISITS, MAX_DAY_MS, MAX_DAY_VISITS, safeHost, plausibleVisits, hourCap } from "./clock.mjs";

const SYNC_KEYS = [
  "perch_sync_meta",
  "perch_sync_prefs",
  "perch_sync_sites",
  "perch_sync_cats",
  "perch_sync_order",
  "perch_sync_labels"
];

export const syncKeys = SYNC_KEYS;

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

export function parseSyncChunks(raw) {
  if (!raw || typeof raw !== "object") return null;
  const meta = raw.perch_sync_meta;
  if (!meta || meta.v !== 1 || !Number.isFinite(meta.updatedAt)) return null;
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
  return { updatedAt: meta.updatedAt, settings };
}

export async function pushSync(settings, updatedAt = Date.now()) {
  if (!chrome?.storage?.sync) return { ok: false, reason: "unavailable" };
  try {
    const chunks = buildSyncChunks(settings, updatedAt);
    await chrome.storage.sync.set(chunks);
    return { ok: true, updatedAt };
  } catch (err) {
    return { ok: false, reason: /QUOTA/i.test(err?.message || "") ? "quota" : "error" };
  }
}

export async function pullSync() {
  if (!chrome?.storage?.sync) return null;
  try {
    const raw = await chrome.storage.sync.get(SYNC_KEYS);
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
const LANE_SLOTS = 4;
const LANE_VERSION = 2;
const LANE_EXPIRY_MS = 180 * 86400000;
const MAX_TOTAL_SYNC_BYTES = 95000;
const MAX_CHUNK_BYTES = 7200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEVICE_RE = /^[a-z0-9]{4,32}$/;
const LANE_KEY_RE = /^perch_act2_([a-z0-9]{4,32})_(\d+)$/;
const ALL_DATES = "9999-12-31";
const encoder = new TextEncoder();
const utf8Bytes = str => encoder.encode(str).length;
const itemBytes = (k, v) => utf8Bytes(k) + utf8Bytes(JSON.stringify(v));

export const laneKey = (deviceId, slot) => `${LANE_PREFIX}${deviceId}_${slot}`;
export const isActivitySyncKey = k => typeof k === "string" && (k.startsWith(LANE_PREFIX) || legacyActivityKeys.includes(k));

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
  const slots = [[]];
  let kept = 0;
  for (const entry of days) {
    const row = [entry.d, entry.h];
    const last = slots.length - 1;
    const grown = slots.map((x, i) => (i === last ? [...x, row] : x));
    if (fits(build(grown, ALL_DATES))) { slots[last].push(row); kept++; continue; }
    if (slots.length >= LANE_SLOTS) break;
    const added = [...slots, [row]];
    if (!fits(build(added, ALL_DATES))) break;
    slots.push([row]); kept++;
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
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2 || !DATE_RE.test(row[0])) continue;
      if (from && row[0] < from) continue;
      const h = cleanDayTotals(row[1]);
      if (Object.keys(h).length) entries.push({ d: row[0], b: dev, h });
    }
  }
  return { lanes, entries, stale };
}

export function laneBudget(settingsBytes, otherDevices, free = Infinity) {
  const share = Math.floor((MAX_TOTAL_SYNC_BYTES - settingsBytes) / (otherDevices + 1));
  return Math.max(0, Math.min(LANE_SLOTS * MAX_CHUNK_BYTES, share, free));
}

export async function pushActivitySync(myDeviceId, localDays, now = Date.now()) {
  if (!chrome?.storage?.sync || !DEVICE_RE.test(myDeviceId || "")) return { ok: false, reason: "unavailable" };
  try {
    const all = await chrome.storage.sync.get(null);
    const { stale } = parseLanes(all, now);
    const mine = new Set(Array.from({ length: LANE_SLOTS }, (_, i) => laneKey(myDeviceId, i)));
    const drop = new Set([...stale, ...legacyActivityKeys.filter(k => k in all)]);
    // Space is shared fairly: settings first, then an equal share per device
    // that has a lane. A device above its share shrinks at its next push.
    let settingsBytes = 0, otherLaneBytes = 0;
    const otherDevices = new Set();
    for (const [k, v] of Object.entries(all)) {
      if (mine.has(k) || drop.has(k)) continue;
      const m = LANE_KEY_RE.exec(k);
      if (m) { otherLaneBytes += itemBytes(k, v); otherDevices.add(m[1]); }
      else settingsBytes += itemBytes(k, v);
    }
    const free = MAX_TOTAL_SYNC_BYTES - settingsBytes - otherLaneBytes;
    const budget = laneBudget(settingsBytes, otherDevices.size, free);
    const packed = packLane(myDeviceId, summarizeLocalDays(localDays, myDeviceId), budget, now);
    if (drop.size) await chrome.storage.sync.remove([...drop]).catch(() => {});
    const removeKeys = packed.removeKeys.filter(k => k in all);
    if (removeKeys.length) await chrome.storage.sync.remove(removeKeys);
    await chrome.storage.sync.set(packed.items);
    return { ok: true, keptDays: packed.keptDays, truncated: packed.truncated };
  } catch (err) {
    return { ok: false, reason: /QUOTA/i.test(err?.message || "") ? "quota" : "error" };
  }
}

export async function removeActivityLane(myDeviceId) {
  if (!chrome?.storage?.sync || !DEVICE_RE.test(myDeviceId || "")) return false;
  const keys = Array.from({ length: LANE_SLOTS }, (_, i) => laneKey(myDeviceId, i));
  try {
    await chrome.storage.sync.remove(keys);
    return true;
  } catch {
    return false;
  }
}

export async function pullActivitySyncState(myDeviceId, now = Date.now()) {
  if (!chrome?.storage?.sync) return { ok: false, entries: [], lanes: new Map() };
  try {
    const all = await chrome.storage.sync.get(null);
    const { lanes, entries } = parseLanes(all, now);
    lanes.delete(myDeviceId);
    return { ok: true, entries: entries.filter(e => e.b !== myDeviceId), lanes };
  } catch {
    return { ok: false, entries: [], lanes: new Map() };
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
