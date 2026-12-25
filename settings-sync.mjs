import { readBackup } from "./backup.mjs";
import { dropUnusedLayout, pullSync, pushSync, stable } from "./sync.mjs";

// Settings used to travel as one block, so the last device to save replaced
// what the others had changed (1.4.2). From 1.4.3 each device keeps a list of its
// own edits, one per site, category or option, and puts them back on top of
// whatever arrives. An edit is dropped once another device's copy confirms it:
// Chrome may still replace a copy this device has only just written.
const VALUES = ["shortcutMode", "layout", "theme", "showFilters"];
// Everything a tab saves from here. What another tab saved shows in these.
const SAVED = [...VALUES, "maxRows", "pinnedSites", "siteOrder", "categories", "categoryOrderV2", "hiddenDomains",
  "removedCatIds", "categoryOverrides", "siteLabels", "fixedLabels", "dismissedSites"];
const print = stored => stable(Object.fromEntries(SAVED.map(name => [name, stored[name]])));
const DEVICES = 16;
const RETRY_AFTER_QUOTA = 6 * 3600000;
const HOUR = 3600000, DAY = 24 * HOUR;
// Every open tab runs this. One at a time, so they do not redo each other.
const withLock = job => globalThis.navigator?.locks ? navigator.locks.request("perch-settings-sync", job) : job();

// Marks which cloud a copy descends from: when it began, then a random part.
const newMark = since => `${since.toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
const began = mark => parseInt(mark, 36);

const clean = settings => readBackup({ app: "Perch", schemaVersion: 1, settings });
const sequence = { p: "pinnedSites", o: "siteOrder", c: "categories" };

// One row per independent choice. Lists whose order shows also get a "q:" row.
export function settingRows(s) {
  const rows = new Map();
  for (const name of VALUES) rows.set("v:" + name, s[name]);
  for (const name of ["flat", "grouped"]) rows.set("m:" + name, s.maxRows[name]);
  for (const site of s.pinnedSites) rows.set("p:" + site.id, site);
  for (const { id, index } of s.siteOrder) rows.set("o:" + id, index);
  for (const cat of s.categories) rows.set("c:" + cat.id, cat);
  for (const domain of s.hiddenDomains) rows.set("h:" + domain, true);
  for (const id of s.removedCatIds) rows.set("r:" + id, true);
  for (const [id, v] of s.categoryOverrides) rows.set("x:" + id, v);
  for (const [id, v] of s.siteLabels) rows.set("l:" + id, v);
  for (const [id, v] of s.fixedLabels) rows.set("f:" + id, v);
  for (const [kind, name] of Object.entries(sequence)) rows.set("q:" + kind, [...new Set(s[name].map(({ id }) => id))]);
  return rows;
}
const canon = s => stable([...settingRows(s)].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));

export function diffRows(before, after) {
  const ops = {};
  for (const [k, v] of after) {
    if (k.startsWith("q:")) {
      const old = before.get(k), was = new Set(old), now = new Set(v);
      // Adding at the end or removing needs no order of its own.
      if (stable([...old.filter(id => now.has(id)), ...v.filter(id => !was.has(id))]) !== stable(v)) ops[k] = { v };
    } else if (!before.has(k) || stable(before.get(k)) !== stable(v)) ops[k] = { v };
  }
  for (const k of before.keys()) if (!after.has(k)) ops[k] = { d: 1 };
  return ops;
}

// What a device brings along when it joins: the sites, categories and names the
// cloud lacks. Theme, layout and built-in categories are not brought along, as
// they may just be defaults, unless this device is known to be newer. That also
// covers an empty cloud, which can mean Chrome has not downloaded it yet.
// `all`: the cloud was emptied and another device started it again. It never
// had what this device knows, so everything here is brought back.
function joining(local, cloud, newer, all = false) {
  const mine = settingRows(local), theirs = cloud ? settingRows(cloud) : new Map();
  const ops = {};
  for (const [k, v] of mine) {
    if (v === null || v === undefined) continue;
    if (all) {
      if (!theirs.has(k) || stable(theirs.get(k)) !== stable(v)) ops[k] = { v };
      if (k.startsWith("r:") && theirs.has("c:" + k.slice(2))) ops["c:" + k.slice(2)] = { d: 1 };
      continue;
    }
    if (/^[rq]:/.test(k) || !newer && (/^[vm]:/.test(k) || k.startsWith("c:") && !k.startsWith("c:custom-"))) continue;
    if (k.startsWith("c:") && theirs.has("r:" + k.slice(2))) continue;
    if (theirs.has(k) ? newer && stable(theirs.get(k)) !== stable(v) : true) ops[k] = { v };
  }
  return ops;
}

function arrange(ids, wanted) {
  const have = new Set(ids), out = wanted.filter(id => have.has(id)), placed = new Set(out);
  ids.forEach((id, i) => {
    if (placed.has(id)) return;
    out.splice(i ? out.indexOf(ids[i - 1]) + 1 : 0, 0, id);
    placed.add(id);
  });
  return out;
}

// Returns the cloud's settings with this device's edits on top. The same
// address added on two devices has two ids: keep the cloud's, forget ours.
export function applyEdits(settings, ops) {
  const rows = settingRows(settings);
  const urls = new Map(settings.pinnedSites.map(s => [s.url, s.id]));
  for (const [k, op] of Object.entries(ops)) {
    if (!k.startsWith("p:") || op.d || rows.has(k)) continue;
    const twin = urls.get(op.v.url), id = k.slice(2);
    if (!twin || twin === id || ops["p:" + twin]?.d) continue;
    for (const kind of "poxlf") delete ops[`${kind}:${id}`];
  }
  for (const [k, op] of Object.entries(ops).sort(([, a], [, b]) => a.t - b.t)) {
    if (k.startsWith("q:")) continue;
    if (op.d) rows.delete(k); else rows.set(k, op.v);
  }
  const of = kind => [...rows].filter(([k]) => k.startsWith(kind + ":")).map(([k, v]) => [k.slice(2), v]);
  const list = kind => {
    const items = new Map(of(kind)), ids = [...items.keys()];
    return (ops["q:" + kind] ? arrange(ids, ops["q:" + kind].v) : ids).map(id => [id, items.get(id)]);
  };
  const order = list("o").map(([id, index]) => ({ id, index })), ordered = new Set(order.map(e => e.id));
  const removed = new Set(of("r").map(([id]) => id));
  const categories = list("c").map(([, v]) => v), known = new Set(categories.map(c => c.id));
  // One device can delete a category while another files a site under it.
  const gone = id => !known.has(id) && (removed.has(id) || id.startsWith("custom-"));
  return clean({
    ...Object.fromEntries(VALUES.map(name => [name, rows.get("v:" + name)])),
    maxRows: { flat: rows.get("m:flat"), grouped: rows.get("m:grouped") },
    pinnedSites: list("p").map(([, v]) => v.category && gone(v.category) ? { ...v, category: undefined } : v),
    siteOrder: order,
    categories,
    categoryOrderV2: true,
    hiddenDomains: of("h").map(([d]) => d),
    removedCatIds: [...removed],
    categoryOverrides: of("x").filter(([, v]) => !gone(v)),
    siteLabels: of("l"),
    fixedLabels: of("f").filter(([id]) => ordered.has(id))
  });
}

// For a copied profile: edits from before the copy belong to the original,
// which may have changed them since. Do not put them back.
export const forgetEdits = until => withLock(async () => {
  const { syncOps } = await chrome.storage.local.get("syncOps");
  if (!syncOps?.ops) return;
  const ops = Object.fromEntries(Object.entries(syncOps.ops).filter(([, op]) => op.t > until));
  await chrome.storage.local.set({ syncOps: { ...syncOps, ops } });
});

// apply: shows settings and saves them. take: only shows them.
export function createSettingsSync({ store, snapshot, apply, take, deviceId, enabled }) {
  let base = null, fresh = {}, edits = 0;
  let basis = null; // the saved settings this tab started from
  const local = () => { const s = snapshot(); try { return clean(s); } catch { return s; } };
  const reset = stored => { base = settingRows(local()); basis = stored ? print(stored) : null; };

  // Call right after an edit, before anything async.
  function track() {
    if (!base) return;
    const next = settingRows(local());
    const ops = diffRows(base, next);
    base = next;
    if (!Object.keys(ops).length) return;
    fresh = { ...fresh, ...ops };
    ++edits;
  }
  // Moves new edits into the stored list.
  function fold(stored) {
    const batch = fresh, ops = { ...stored?.ops };
    fresh = {};
    let seq = stored?.seq || 0;
    if (Object.keys(batch).length) {
      seq = Math.max(Date.now(), seq + 1);
      for (const [k, op] of Object.entries(batch)) ops[k] = { ...op, t: seq };
      // A stored order must also cover sites added after it.
      for (const kind of Object.keys(sequence)) {
        if (ops["q:" + kind] && Object.keys(batch).some(k => k.startsWith(kind + ":"))) ops["q:" + kind] = { v: base.get("q:" + kind), t: seq };
      }
    }
    return { batch, seq, ops };
  }
  const show = (settings, stored) => { take(settings, stored); base = settingRows(local()); };
  // Saves settings and the edit list together, so closing the tab loses neither.
  // With sync off nothing else combines two open tabs: if another one has saved
  // since, put this tab's edits on top of that. `replace` is for an import.
  const persist = (settings, { replace = false } = {}) => withLock(async () => {
    const stored = await store.get([...SAVED, "syncOps"]);
    const { syncOps } = stored, on = enabled();
    const { batch, seq, ops } = fold(syncOps);
    if (!on && !replace && take && basis !== null && print(stored) !== basis) {
      const mine = Object.fromEntries(Object.keys(batch).map(k => [k, ops[k]]));
      let merged = null;
      try { merged = applyEdits(clean(stored), mine); } catch {} // an older format: save as is
      if (merged) {
        for (const k in batch) if (!(k in mine)) delete ops[k]; // the same address, added in both tabs
        show(merged);
      }
    }
    const next = settings(stored);
    if (syncOps || on) next.syncOps = { ...syncOps, seq, ops, ...(!syncOps || syncOps.joining ? { joining: true } : {}) };
    try {
      await store.set(next);
      if (basis !== null) basis = print({ ...stored, ...next });
    } catch (err) {
      fresh = { ...batch, ...fresh };
      throw err;
    }
  });
  // For a tab that comes back into view, and before sync starts from its settings.
  const adopt = () => withLock(async () => {
    if (!take || basis === null || enabled()) return;
    const stored = await store.get(SAVED), now = print(stored);
    // An edit still waiting to be saved is combined when its turn comes.
    if (now === basis || enabled() || Object.keys(fresh).length) return;
    let settings;
    try { settings = clean(stored); } catch { return; }
    show(settings, stored);
    basis = now;
  });

  // background: started by a page load or an incoming change, not by an edit.
  const reconcile = ({ background = false, join = false } = {}) => withLock(async () => {
    let applied = false;
    for (let round = 0; round < 5; round++) {
      if (!enabled()) return { ok: true, applied };
      const me = await deviceId();
      const saved = await store.get(["syncOps", "syncUpdatedAt", "syncRetryAt", "syncUnread", "syncFixes"]);
      const since = Number.isFinite(saved.syncUpdatedAt) ? saved.syncUpdatedAt : 0;
      const cloud = await pullSync();
      let mixed = null; // a copy this device wrote, since mixed with another's parts
      if (!cloud) {
        // Nothing there, or a large set that is still arriving.
        const { perch_sync_meta: meta } = await chrome.storage.sync.get("perch_sync_meta").catch(() => ({ perch_sync_meta: null }));
        if (meta === null) return { ok: false, reason: "error", applied };
        if (!meta && background) {
          if (saved.syncOps && !saved.syncOps.gone) await store.set({ syncOps: { ...saved.syncOps, gone: true } });
          return { ok: true, applied };
        }
        const fixes = (saved.syncFixes || []).filter(at => Math.abs(Date.now() - at) < HOUR);
        if (meta && me && meta.w === me && meta.v <= 2 && fixes.length < 10) {
          mixed = meta;
          await store.set({ syncFixes: [...fixes, Date.now()] });
        }
        else if (meta) {
          // Parts missing. Give them time, counted from when this device first
          // saw it. A device still joining waits longer: it may only have
          // defaults to offer. A newer version's layout is left alone.
          const known = saved.syncUnread?.u === meta.updatedAt;
          if (!known) await store.set({ syncUnread: { u: meta.updatedAt, at: Date.now() } });
          const waited = known ? Date.now() - saved.syncUnread.at : 0;
          if (!(meta.v <= 2) || waited < (since && !saved.syncOps?.joining ? HOUR : DAY)) return { ok: true, applied };
        }
      }
      if (!me) return { ok: false, reason: "error", applied };
      const seen = edits, mine = local();
      let { seq, ops } = fold(saved.syncOps);
      // Removing Perch from one computer empties the cloud for every device.
      // Whoever knew the older cloud then brings its settings back. A device that
      // began one itself, before the real one arrived, has the later mark.
      const known = saved.syncOps?.l;
      const restarted = Boolean(cloud && known && !saved.syncOps.joining)
        && (cloud.l ? cloud.l !== known && began(known) <= began(cloud.l) : Boolean(saved.syncOps.gone));
      if (restarted) {
        const all = joining(mine, cloud.settings, true, true);
        if (Object.keys(all).length) seq = Math.max(Date.now(), seq + 1);
        ops = { ...Object.fromEntries(Object.entries(all).map(([k, op]) => [k, { ...op, t: seq }])), ...ops };
      }
      // An unmarked copy comes from an older version, which drops the mark.
      const mark = mixed?.l || (restarted && began(known) !== began(cloud.l || "") ? null : cloud?.l || cloud && known)
        || newMark(known ? began(known) : Date.now());
      if (!saved.syncOps || saved.syncOps.joining) {
        const newer = Boolean(cloud) && since > cloud.updatedAt;
        const first = !cloud || join || !since || newer ? joining(mine, cloud?.settings, newer) : {};
        if (Object.keys(first).length) seq = Math.max(Date.now(), seq + 1);
        ops = { ...Object.fromEntries(Object.entries(first).map(([k, op]) => [k, { ...op, t: seq }])), ...ops };
      }
      const confirmed = cloud?.s?.[me] || 0;
      if (cloud?.s) {
        if (cloud.w !== me) for (const k in ops) if (ops[k].t <= confirmed) delete ops[k];
      } else if (cloud) {
        // Written by 1.4.2 or earlier, which cannot say what it had seen. Write
        // an edit over two such copies (r: the last one, n: how many). If it is
        // missing from yet another, it was removed there on purpose.
        const theirs = settingRows(cloud.settings);
        for (const k in ops) {
          const there = ops[k].d ? !theirs.has(k) : theirs.has(k) && stable(theirs.get(k)) === stable(ops[k].v);
          const { r, n = 0 } = ops[k], repeat = r === cloud.updatedAt;
          if (there || !repeat && n >= 2) delete ops[k];
          else if (!repeat) ops[k] = { ...ops[k], r: cloud.updatedAt, n: n + 1 };
        }
      }
      const merged = cloud ? applyEdits(cloud.settings, ops) : mine;
      const push = !cloud || canon(merged) !== canon(cloud.settings) || Object.values(ops).some(op => op.t > confirmed);
      let result = { ok: true }, l = cloud?.l || known, updatedAt = Math.max(since, cloud?.updatedAt || 0), retryAt = saved.syncRetryAt || 0;
      if (push && !(background && Date.now() < retryAt)) {
        const next = Math.max(Date.now(), updatedAt + 1);
        const s = Object.fromEntries(Object.entries({ ...(cloud?.s ?? mixed?.s), [me]: Math.max(seq, confirmed) })
          .sort(([a, x], [b, y]) => (b === me) - (a === me) || y - x).slice(0, DEVICES));
        result = await pushSync(merged, next, { w: me, s, l: mark });
        if (result.ok) { updatedAt = next; l = mark; }
        else l = known;
        retryAt = result.reason === "quota" ? Date.now() + RETRY_AFTER_QUOTA : 0;
      } else if (!push && Date.now() - cloud.updatedAt > DAY) await dropUnusedLayout();
      await store.set({ syncOps: { seq, ops, l }, syncUpdatedAt: updatedAt, syncRetryAt: retryAt });
      if (edits !== seen) continue; // edited meanwhile: include that too
      if (canon(merged) !== canon(mine)) {
        const saving = apply(merged);
        base = settingRows(local());
        if (basis !== null) basis = ""; // moved on from that copy: compare again once sync is off
        applied = true;
        await saving;
      }
      return { ...result, updatedAt, applied };
    }
    return { ok: false, reason: "error", applied };
  });
  return { reset, track, persist, adopt, reconcile };
}
