import { readBackup } from "./backup.mjs";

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

const ACT_SLOTS = 12;
export const activitySyncKeys = Array.from({ length: ACT_SLOTS }, (_, i) => `perch_sync_act_${i}`);
const MAX_TOTAL_SYNC_BYTES = 95000;
const MAX_CHUNK_BYTES = 7200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const encoder = new TextEncoder();
const utf8Bytes = str => encoder.encode(str).length;

export function summarizeLocalDays(localDays, deviceId) {
  const out = [];
  for (const [date, hosts] of Object.entries(localDays || {})) {
    if (!DATE_RE.test(date) || !hosts || typeof hosts !== "object") continue;
    const h = {};
    for (const [host, hours] of Object.entries(hosts)) {
      if (!host || !hours || typeof hours !== "object") continue;
      let ms = 0, n = 0;
      for (const pair of Object.values(hours)) {
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        ms += Number(pair[0]) || 0;
        n += Number(pair[1]) || 0;
      }
      if (ms > 0 || n > 0) h[host] = [Math.round(ms), Math.round(n)];
    }
    if (Object.keys(h).length) out.push({ d: date, b: deviceId, h });
  }
  return out;
}

export function parseActivityChunks(raw) {
  if (!raw || typeof raw !== "object") return [];
  const entries = [];
  for (const k of activitySyncKeys) {
    const list = raw[k];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== "object" || !DATE_RE.test(item.d)
        || typeof item.b !== "string" || !item.b || !item.h || typeof item.h !== "object") continue;
      const cleanH = {};
      for (const [host, pair] of Object.entries(item.h)) {
        if (!host || !Array.isArray(pair) || pair.length !== 2) continue;
        const [ms, n] = pair;
        if (Number.isFinite(ms) && ms >= 0 && Number.isInteger(n) && n >= 0 && (ms > 0 || n > 0)) {
          cleanH[host] = [Math.round(ms), n];
        }
      }
      if (Object.keys(cleanH).length) entries.push({ d: item.d, b: item.b, h: cleanH });
    }
  }
  return entries;
}

export function packActivityChunks(existingEntries, localEntries, myDeviceId, maxTotalBytes = 75000) {
  const merged = [
    ...(existingEntries || []).filter(e => e && e.b !== myDeviceId),
    ...(localEntries || [])
  ];
  merged.sort((a, b) => b.d.localeCompare(a.d) || a.b.localeCompare(b.b));
  const chunks = {};
  let totalBytes = 0;
  let slot = 0;
  let cur = [];
  const keptDates = new Set();

  const flush = () => {
    if (!cur.length || slot >= ACT_SLOTS) return;
    const key = activitySyncKeys[slot++];
    chunks[key] = cur;
    totalBytes += utf8Bytes(key) + utf8Bytes(JSON.stringify(cur));
    cur = [];
  };

  for (const entry of merged) {
    if (slot >= ACT_SLOTS) break;
    const key = activitySyncKeys[slot];
    const candidate = [...cur, entry];
    const candSize = utf8Bytes(key) + utf8Bytes(JSON.stringify(candidate));
    if (candSize <= MAX_CHUNK_BYTES && totalBytes + candSize <= maxTotalBytes) {
      cur = candidate;
      keptDates.add(entry.d);
    } else if (cur.length) {
      flush();
      if (slot >= ACT_SLOTS) break;
      const nextKey = activitySyncKeys[slot];
      const singleSize = utf8Bytes(nextKey) + utf8Bytes(JSON.stringify([entry]));
      if (singleSize <= MAX_CHUNK_BYTES && totalBytes + singleSize <= maxTotalBytes) {
        cur = [entry];
        keptDates.add(entry.d);
      } else {
        break;
      }
    } else {
      break;
    }
  }
  flush();
  const removeKeys = activitySyncKeys.slice(slot);
  return { chunks, removeKeys, keptDays: keptDates.size, totalBytes };
}

export async function pushActivitySync(myDeviceId, localDays) {
  if (!chrome?.storage?.sync || !myDeviceId) return { ok: false, reason: "unavailable" };
  try {
    const all = await chrome.storage.sync.get([...SYNC_KEYS, ...activitySyncKeys]);
    let settingsBytes = 0;
    for (const k of SYNC_KEYS) {
      if (all[k] !== undefined) settingsBytes += utf8Bytes(k) + utf8Bytes(JSON.stringify(all[k]));
    }
    const budget = Math.max(0, MAX_TOTAL_SYNC_BYTES - settingsBytes);
    const existing = parseActivityChunks(all);
    const localEntries = summarizeLocalDays(localDays, myDeviceId);
    const { chunks, removeKeys, keptDays } = packActivityChunks(existing, localEntries, myDeviceId, budget);
    if (Object.keys(chunks).length) await chrome.storage.sync.set(chunks);
    if (removeKeys.length) await chrome.storage.sync.remove(removeKeys).catch(() => {});
    return { ok: true, keptDays };
  } catch (err) {
    return { ok: false, reason: /QUOTA/i.test(err?.message || "") ? "quota" : "error" };
  }
}

export async function pullActivitySync(myDeviceId) {
  if (!chrome?.storage?.sync) return [];
  try {
    const raw = await chrome.storage.sync.get(activitySyncKeys);
    return parseActivityChunks(raw).filter(e => e.b !== myDeviceId);
  } catch {
    return [];
  }
}
