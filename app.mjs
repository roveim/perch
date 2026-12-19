import { dailyCandidates, formatDaily, dailyReportURL, nextLocalDay, sameLocalDay } from "./daily.mjs";
import {readSites, siteKeys, hostsOf, classify, resolveHost, reportHostResolver, faviconURL} from "./site-model.mjs";
import {mount} from "./insights.mjs";
import { backupSchemaVersion, readBackup } from "./backup.mjs";
import { pushSync, pullSync } from "./sync.mjs";
import {dateKey, dates, permissions} from "./clock.mjs";
import { normalizePinnedOrder, applyPinnedOrder, movePinnedSite } from "./pinned-order.mjs";
import { CATEGORIES } from "./categories.mjs";
import { hostLabel } from "./site-names.mjs";
import { DAY, bounds, key, normalizeAdded, safeURL } from "./ranking.mjs";
import { MAX_RECOMMENDED, publicDomain, recommend, excludedHost } from "./recommendations.mjs";

const openedAt = Date.now();
const by = id => document.getElementById(id);
const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls ?? "" });
const ui = chrome.i18n.getUILanguage().replaceAll("_", "-");
const language = chrome.i18n.getMessage("languageTag") || "en";
const t = (msgKey, ...subs) => chrome.i18n.getMessage(msgKey, subs.map(String)) || msgKey;

document.documentElement.lang = language;
for (const item of document.querySelectorAll("[data-msg]")) {
  item.textContent = t(item.dataset.msg);
}
for (const [data, attr] of [["aria", "aria-label"], ["title", "title"], ["placeholder", "placeholder"]]) {
  for (const item of document.querySelectorAll("[data-" + data + "]")) {
    item.setAttribute(attr, t(item.dataset[data]));
  }
}

const store = chrome.storage.local;
const fmt = new Intl.NumberFormat(ui || language);
const narrowGrid = matchMedia("(max-width: 675px)");
const maxRows = { flat: 2, grouped: 3 };
function rowLimit() {
  return maxRows[groupCats ? "grouped" : "flat"] || Infinity;
}
const MAX_PER_ROW = 8;

const defaultCategories = () => CATEGORIES.map(id => ({ id, label: t("cat_" + id), renamed: false }));

let categories = defaultCategories();
let removedCatIds = [];
let siteOrder = [];
let categoryOverrides = new Map();
let pinned = [];
let hidden = new Set();
let mode = null; // null | "auto" | "manual"
let groupCats = true;
let themeMode = "system"; // "system" | "light" | "dark"
let showCats = false;
let activeCat = "all";
let aggregate = null;
let revision = 0;
let loading = false;
let failed = false;
let iconPages = new Map();
let siteLabels = new Map();
let fixedLabels = new Map();
let dismissed = new Map();
let undoRemoval = null;
let menuTileEl = null;
let draggedEl = null;
let startOrder = [];
let startCat = null;

function labelFor(item) {
  return siteLabels.get(item.id) || item.customLabel || item.label;
}

function siteCategory(item) {
  return classify(item, categories, categoryOverrides, labelFor(item));
}

function rows() {
  const matched = new Set(pinned.map(item => publicDomain(item.url) || key(safeURL(item.url)?.hostname || "")).filter(Boolean));
  const ranked = aggregate?.domains ?? [];
  const lookup = new Map(ranked.map(row => [row[0], row]));
  const fixed = new Set(siteOrder.map(entry => entry.id));
  const now = Date.now();
  const allowed = domain => !matched.has(domain) && !matched.has(key(domain)) && !excludedHost(domain, hidden) && (dismissed.get("auto-" + domain) || 0) <= now;

  const fixedRows = [...fixed]
    .filter(id => id.startsWith("auto-"))
    .map(id => id.slice(5))
    .filter(domain => publicDomain("https://" + domain + "/") === domain && allowed(domain))
    .map(domain => lookup.get(domain) ?? [domain, undefined, fixedLabels.get("auto-" + domain) || hostLabel(domain)]);

  const capacity = Math.max(MAX_RECOMMENDED, rowLimit() * MAX_PER_ROW);
  const auto = mode === "auto"
    ? [...fixedRows, ...ranked.filter(([domain]) => !fixed.has("auto-" + domain) && allowed(domain)).slice(0, Math.max(0, capacity - fixedRows.length))]
      .map(([domain, count, label]) => ({
        id: "auto-" + domain,
        domain,
        label: label || hostLabel(domain),
        url: "https://" + domain + "/",
        aliases: [key(domain)],
        auto: true,
        count
      }))
    : [];

  const counts = new Map();
  for (const [domain, count] of ranked) {
    counts.set(domain, count);
    counts.set(key(domain), (counts.get(key(domain)) ?? 0) + count);
  }

  const pinnedRows = pinned
    .filter(v => safeURL(v.url) && !excludedHost(publicDomain(v.url) || key(safeURL(v.url).hostname), hidden))
    .map(v => {
      const h = key(safeURL(v.url).hostname);
      const c = mode === "auto" ? (counts.get(publicDomain(v.url)) ?? counts.get(h)) : undefined;
      return { ...v, count: c };
    });

  const natural = [...pinnedRows, ...auto].filter(item => (dismissed.get(item.id) || 0) <= now);
  natural.sort((a, b) => (b.count ?? -1) - (a.count ?? -1));
  return applyPinnedOrder(natural, siteOrder);
}



function readIcon(src) {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0, 32, 32);
        resolve(canvas.toDataURL());
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

let emptyIcon;
async function drawSiteIcon(item, icon, initials, container) {
  try {
    const u = safeURL(item.url);
    if (!u) return;
    u.hash = "";
    const plain = u.hostname.replace(/^www\./, "");
    const alternate = new URL(u);
    alternate.hostname = u.hostname === plain ? "www." + plain : plain;
    const list = [u.href, ...(iconPages.get(item.domain ?? publicDomain(item.url)) ?? []), u.origin + "/"];
    if (publicDomain(alternate.href)) list.push(alternate.origin + "/");
    if (u.protocol === "https:" && publicDomain(u.href)) {
      const legacy = new URL(u);
      legacy.protocol = "http:";
      list.push(legacy.origin + "/");
    }
    emptyIcon ??= readIcon(faviconURL("https://perch-favicon-missing.invalid/"));
    const missing = await emptyIcon;
    for (const page of new Set(list)) {
      if (!container.isConnected) return;
      const src = faviconURL(page);
      if (!src) return;
      const pixels = await readIcon(src);
      if (!pixels || pixels === missing) continue;
      if (!container.isConnected) return;
      icon.addEventListener("load", () => { icon.hidden = false; initials.hidden = true; }, { once: true });
      icon.src = src;
      return;
    }
  } catch {}
}

function makeIconNode(item) {
  const display = labelFor(item);
  const initials = el("span", "initials");
  initials.textContent = [...display][0]?.toUpperCase() ?? "·";
  const img = el("img");
  img.alt = "";
  img.draggable = false;
  img.decoding = "async";
  img.hidden = true;
  return { initials, img };
}

function buildGroups(ordered) {
  const buckets = new Map(categories.map(c => [c.id, []]));
  const uncat = [];
  for (const item of ordered) {
    const cid = siteCategory(item);
    if (buckets.has(cid)) buckets.get(cid).push(item);
    else uncat.push(item);
  }
  const nonEmpty = [];
  for (const cat of categories) {
    const list = buckets.get(cat.id);
    if (list?.length) nonEmpty.push({ id: cat.id, label: cat.label, items: list, catIds: new Set([cat.id]) });
  }
  if (uncat.length) nonEmpty.push({ id: "", label: t("cat_other"), items: uncat, catIds: new Set([""]) });
  const groupLimit = groupCats ? rowLimit() : 4;
  if (nonEmpty.length <= groupLimit || groupLimit === 1) return nonEmpty;

  const head = nonEmpty.slice(0, groupLimit - 1);
  const tail = nonEmpty.slice(groupLimit - 1);
  const mergedItems = tail.flatMap(g => g.items);
  const mergedIds = new Set(tail.flatMap(g => [...g.catIds]));
  const finalItems = siteOrder.length ? mergedItems : [...mergedItems].sort((a, b) => (b.count ?? -1) - (a.count ?? -1));
  return [
    ...head,
    {
      id: "__other__",
      label: t("cat_other"),
      items: finalItems,
      catIds: mergedIds,
      dropCat: categories.some(c => c.id === "other") ? "other" : ""
    }
  ];
}

function renderCats(groups) {
  if (!showCats) {
    activeCat = "all";
    by("cats").hidden = true;
    by("cats").replaceChildren();
    return;
  }
  if (activeCat !== "all" && !groups.some(g => g.id === activeCat)) activeCat = "all";
  if (groups.length <= 1) {
    by("cats").hidden = true;
    by("cats").replaceChildren();
    return;
  }
  by("cats").hidden = false;
  const visible = [{ id: "all", label: t("cat_all") }, ...groups];
  const tabs = [];
  for (const cat of visible) {
    const btn = el("button", "cat");
    btn.type = "button";
    btn.role = "tab";
    btn.textContent = cat.label;
    btn.setAttribute("aria-selected", String(activeCat === cat.id));
    btn.addEventListener("click", () => {
      if (activeCat === cat.id) return;
      activeCat = cat.id;
      show();
    });
    tabs.push(btn);
  }
  by("cats").replaceChildren(...tabs);
}

function closeTileMenu() {
  const menu = by("tile-menu");
  if (menu && !menu.hidden) {
    menu.hidden = true;
    menu.replaceChildren();
  }
  if (menuTileEl) {
    menuTileEl.classList.remove("menu-open");
    menuTileEl = null;
  }
}

function positionTileMenu(btn) {
  const menu = by("tile-menu");
  const r = btn.getBoundingClientRect();
  menu.style.left = "0px";
  menu.style.top = "0px";
  menu.hidden = false;
  const mw = menu.offsetWidth, mh = menu.offsetHeight, pad = 10;
  let left = r.right - mw, top = r.bottom + 6;
  if (left < pad) left = Math.min(r.left, window.innerWidth - mw - pad);
  if (top + mh > window.innerHeight - pad) top = Math.max(pad, r.top - mh - 6);
  menu.style.left = Math.max(pad, left) + "px";
  menu.style.top = Math.max(pad, top) + "px";
}

function showUndo(message) {
  by("undo-message").textContent = message;
  by("undo-panel").hidden = false;
  by("editor-undo").hidden = false;
}

function clearUndo() {
  undoRemoval = null;
  by("undo-panel").hidden = true;
  by("editor-undo").hidden = true;
}

async function removeSite(item, block = true) {
  const domain = publicDomain(item.url) || key(safeURL(item.url)?.hostname || "");
  const index = pinned.findIndex(site => site.id === item.id);
  const oldEntry = siteOrder.find(entry => entry.id === item.id);
  const previousDismiss = dismissed.get(item.id);
  const alreadyHidden = domain && hidden.has(domain);
  undoRemoval = { item, index, site: pinned[index], domain, block, previousDismiss, alreadyHidden, oldEntry };

  if (index >= 0) {
    pinned = pinned.filter(site => site.id !== item.id);
    siteOrder = siteOrder.filter(entry => entry.id !== item.id);
  }
  if (block && domain) {
    ++revision;
    hidden.add(domain);
    iconPages.delete(domain);
    if (aggregate) {
      aggregate = { ...aggregate, domains: aggregate.domains.filter(([k]) => !excludedHost(k, hidden)), savedAt: 0 };
    }
  } else if (item.auto) {
    dismissed.set(item.id, Date.now() + DAY);
  }
  const display = labelFor(item);
  const message = t(block ? "blockedNotice" : "removedNotice", display);
  showUndo(message);
  await save(message);
  if (block && mode === "auto") {
    if (aggregate) await store.set({ recommendationCache: aggregate }).catch(() => {});
    await refresh();
  }
}

async function undoLast() {
  const old = undoRemoval;
  if (!old) return;
  clearUndo();
  const { item, index, site, domain, block, previousDismiss, alreadyHidden, oldEntry } = old;
  if (site && !pinned.some(x => x.id === item.id)) {
    pinned.splice(Math.min(index, pinned.length), 0, site);
    if (oldEntry && !siteOrder.some(entry => entry.id === item.id)) {
      siteOrder = [oldEntry, ...siteOrder];
    }
  }
  if (previousDismiss) dismissed.set(item.id, previousDismiss);
  else dismissed.delete(item.id);
  if (block && domain && !alreadyHidden) hidden.delete(domain);
  if (block && aggregate) aggregate = { ...aggregate, savedAt: 0 };
  await save(t("undoDone"));
  if (block && mode === "auto") await refresh();
}

function openTileMenu(item, btn, li) {
  if (menuTileEl === li && !by("tile-menu").hidden) {
    closeTileMenu();
    return;
  }
  closeTileMenu();
  menuTileEl = li;
  li.classList.add("menu-open");
  const menu = by("tile-menu");

  const renderMain = () => {
    const nodes = [];
    const editBtn = el("button", "tm-item");
    editBtn.type = "button";
    editBtn.textContent = t("editShortcut");
    editBtn.addEventListener("click", () => renderEdit());
    nodes.push(editBtn);

    if (categories.length) {
      const sep1 = el("div", "tm-sep");
      const cap = el("div", "tm-cap");
      const wrap = el("div", "tm-cats");
      cap.textContent = t("layoutCategory");
      const curCat = siteCategory(item);
      for (const c of categories) {
        const pill = el("button", "tm-cat");
        pill.type = "button";
        pill.textContent = c.label;
        pill.setAttribute("aria-checked", String(c.id === curCat));
        pill.addEventListener("click", async () => {
          categoryOverrides.set(item.id, c.id);
          pinned = pinned.map(s => s.id === item.id ? { ...s, category: c.id } : s);
          closeTileMenu();
          await save();
        });
        wrap.append(pill);
      }
      nodes.push(sep1, cap, wrap);
    }

    const sep2 = el("div", "tm-sep");
    nodes.push(sep2);

    if (item.auto) {
      const dismissBtn = el("button", "tm-item");
      dismissBtn.type = "button";
      dismissBtn.textContent = t("dismissToday");
      dismissBtn.addEventListener("click", async () => {
        closeTileMenu();
        await removeSite(item, false);
      });
      nodes.push(dismissBtn);
    }

    const delBtn = el("button", "tm-item danger");
    delBtn.type = "button";
    delBtn.textContent = t("removeAndIgnore");
    delBtn.addEventListener("click", async () => {
      closeTileMenu();
      await removeSite(item, true);
    });
    nodes.push(delBtn);

    menu.replaceChildren(...nodes);
    positionTileMenu(btn);
  };

  const renderEdit = () => {
    const form = el("form", "tm-form");
    const l1 = el("label"), i1 = el("input");
    const l2 = el("label"), i2 = el("input");
    const err = el("p", "tm-err");
    const ops = el("div", "tm-ops");
    const cancel = el("button", "quiet"), ok = el("button", "primary");

    l1.textContent = t("siteName");
    i1.value = labelFor(item);
    i1.maxLength = 40;
    i1.required = true;
    l1.append(i1);

    l2.textContent = t("siteUrl");
    i2.value = item.url;
    i2.maxLength = 2048;
    i2.required = true;
    l2.append(i2);

    cancel.type = "button";
    cancel.textContent = t("cancel");
    cancel.addEventListener("click", () => renderMain());

    ok.type = "submit";
    ok.textContent = t("saveCategory");

    ops.append(cancel, ok);
    form.append(l1, l2, err, ops);

    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const u = safeURL(i2.value, true);
      if (!u) {
        err.textContent = t("invalidUrl");
        return;
      }
      u.hash = "";
      const nextLabel = i1.value.trim().slice(0, 40) || hostLabel(u.hostname);
      const nextHost = key(u.hostname);
      const oldUrl = safeURL(item.url)?.href;

      if (item.auto && u.href !== oldUrl) {
        // Convert edited auto-recommended item into a pinned custom item.
        const newId = "custom-" + nextHost + "-" + Date.now().toString(36);
        pinned = [...pinned, { id: newId, label: nextLabel, url: u.href, aliases: [nextHost], custom: true, category: siteCategory(item) }];
        siteOrder = siteOrder.map(e => e.id === item.id ? { ...e, id: newId } : e);
        if (categoryOverrides.has(item.id)) {
          categoryOverrides.set(newId, categoryOverrides.get(item.id));
          categoryOverrides.delete(item.id);
        }
        if (item.domain) hidden.add(item.domain);
      } else if (item.auto) {
        siteLabels.set(item.id, nextLabel);
      } else {
        siteLabels.set(item.id, nextLabel);
        pinned = pinned.map(s => s.id === item.id ? { ...s, label: nextLabel, url: u.href, aliases: [nextHost] } : s);
      }
      closeTileMenu();
      await save();
      if (u.href !== oldUrl) await refresh();
    });

    menu.replaceChildren(form);
    positionTileMenu(btn);
    i1.focus();
    i1.select();
  };

  renderMain();
}

function makeTile(item, index) {
  const li = el("li");
  const a = el("a");
  const circ = el("span", "bubble");
  const label = el("span", "label");
  const more = el("button", "tile-more");

  const display = labelFor(item);
  li.dataset.id = item.id;
  li.dataset.cat = siteCategory(item);
  li.draggable = true;

  a.href = item.url;
  a.referrerPolicy = "no-referrer";
  const todayTime = todayTotals.get(key(safeURL(item.url)?.hostname));
  a.title = display;
  a.draggable = false;

  const { initials, img } = makeIconNode(item);
  circ.append(initials, img);
  drawSiteIcon(item, img, initials, circ);

  if (index < 9) {
    const idx = String(index + 1);
    const kbd = el("span", "kbd");
    a.dataset.key = idx;
    kbd.textContent = idx;
    kbd.setAttribute("aria-hidden", "true");
    circ.append(kbd);
  }

  label.textContent = display;
  a.append(circ, label);

  const todayLabel = todayTime ? t("pc_today") + " " + todayTime : "";
  if (typeof item.count === "number") {
    const visits = t(item.count === 1 ? "visit" : "visits", fmt.format(item.count));
    const count = el("span", "count");
    const primary = el("span", "tile-visits");
    primary.textContent = visits;
    count.append(primary);
    if (todayLabel) {
      const extra = el("span", "tile-time");
      const compact = language === "zh-CN" ? todayTime.replace("小时", "时").replace("分钟", "分").replaceAll(" ", "") : todayTime;
      extra.textContent = "· " + compact;
      count.append(extra);
    }
    a.append(count);
    const verb = language === "zh-CN" ? "访问" : language === "zh-TW" ? "造訪" : "";
    a.title += " · " + t("period") + verb + " " + visits;
  }
  if (todayLabel) a.title += " · " + todayLabel;
  more.type = "button";
  more.title = t("moreFor", display);
  more.setAttribute("aria-label", t("moreFor", display));
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  for (const cy of [3, 8, 13]) {
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("cx", "8");
    c.setAttribute("cy", String(cy));
    c.setAttribute("r", "1.35");
    svg.append(c);
  }
  more.append(svg);
  more.addEventListener("click", ev => {
    ev.preventDefault();
    ev.stopPropagation();
    openTileMenu(item, more, li);
  });

  li.append(a, more);
  return li;
}

function show() {
  closeTileMenu();
  const ordered = rows().filter(s => safeURL(s.url));
  const groups = buildGroups(ordered);
  renderCats(groups);

  const columns = narrowGrid.matches ? 4 : MAX_PER_ROW;
  const grouped = groupCats && activeCat === "all" && categories.length > 0;
  let count = 0;

  if (grouped && groups.length) {
    const wrap = el("div", "groups");
    for (const g of groups.slice(0, rowLimit())) {
      const row = el("div", "group");
      const name = el("span", "group-name");
      const ul = el("ul", "grid");
      name.textContent = g.label;
      name.title = g.label;
      ul.dataset.cat = g.dropCat ?? g.id;
      for (const item of g.items.slice(0, columns)) {
        ul.append(makeTile(item, count++));
      }
      row.append(name, ul);
      wrap.append(row);
    }
    by("sites").replaceChildren(wrap);
  } else {
    const activeGroup = activeCat === "all" ? null : groups.find(g => g.id === activeCat);
    const items = activeGroup ? activeGroup.items : ordered;
    const ul = el("ul", "grid");
    for (const item of items.slice(0, columns * rowLimit())) ul.append(makeTile(item, count++));
    if (!count && ordered.length) {
      const empty = el("li", "empty");
      empty.textContent = t("emptyCategory");
      ul.append(empty);
    }
    by("sites").replaceChildren(ul);
  }

  const inStatsOnboard = onboardStep === 2;
  by("onboard").hidden = mode !== null;
  by("onboard-stats").hidden = !inStatsOnboard;
  const linksSection = document.querySelector(".links");
  if (linksSection) linksSection.hidden = mode === null || inStatsOnboard;
  by("manage").hidden = mode === null || inStatsOnboard;
  by("reset-order").hidden = !siteOrder.length;
  by("status").textContent = mode === null
    ? ""
    : mode === "manual"
      ? (count ? "" : t("empty"))
      : failed
        ? (aggregate ? t("stale") : t("noHistory"))
        : loading && !aggregate
          ? t("reading")
          : !count
            ? t("autoEmpty")
            : t("period");
}

async function refresh() {
  const token = ++revision;
  failed = false;
  loading = false;
  if (mode !== "auto") {
    show();
    edit();
    return;
  }
  // Cache renders immediately; silently recompute in background for real-time stats.
  loading = true;
  show();
  edit();
  try {
    const pages = new Map();
    const now = Date.now();
    const result = await recommend(chrome.history, now, pages, new Set(hidden));
    if (token !== revision || mode !== "auto") return;
    aggregate = result;
    iconPages = pages;
    await store.set({ recommendationCache: result }).catch(() => {});
  } catch {
    if (token === revision) failed = true;
  } finally {
    if (token === revision) {
      loading = false;
      show();
      edit();
    }
  }
}

function syncLayoutControls() {
  by("mode-group").setAttribute("aria-checked", String(groupCats));
  by("mode-flat").setAttribute("aria-checked", String(!groupCats));
  by("max-rows").value = String(groupCats ? maxRows.grouped : maxRows.flat);
  by("show-cats").checked = showCats;
  by("auto-mode").checked = mode === "auto";
}

function editIgnored() {
  const box = by("ignored-box");
  const list = [...hidden].sort();
  if (!list.length) {
    box.hidden = true;
    by("ignored-list").replaceChildren();
    return;
  }
  box.hidden = false;
  by("ignored-count").textContent = t("ignoredCount", fmt.format(list.length));
  const rowsNodes = [];
  for (const domain of list) {
    const li = el("li");
    const txt = el("span");
    const btn = el("button", "row-restore");
    txt.textContent = domain;
    btn.type = "button";
    btn.textContent = t("restoreOne");
    btn.setAttribute("aria-label", t("restoreDomain", domain));
    btn.addEventListener("click", async () => {
      hidden.delete(domain);
      dismissed.delete("auto-" + domain);
      if (aggregate) aggregate = { ...aggregate, savedAt: 0 };
      await save(t("restoredDomain", domain));
      if (mode === "auto") await refresh();
    });
    li.append(txt, btn);
    rowsNodes.push(li);
  }
  by("ignored-list").replaceChildren(...rowsNodes);
}

function editCats() {
  syncLayoutControls();
  editIgnored();
  const items = [];
  for (const cat of categories) {
    const li = el("li");
    const grip = el("span", "cat-grip");
    const inp = el("input", "cat-edit");
    const del = el("button", "cat-del");

    li.dataset.cid = cat.id;
    li.draggable = true;
    grip.textContent = "⋮⋮";
    grip.setAttribute("aria-hidden", "true");

    inp.value = cat.label;
    inp.maxLength = 20;
    inp.setAttribute("aria-label", t("editCategory", cat.label));
    inp.size = Math.max(3, Math.min(14, cat.label.length + 1));
    inp.addEventListener("focus", () => { li.draggable = false; });
    inp.addEventListener("blur", () => { li.draggable = true; });

    const commit = async () => {
      const next = inp.value.trim().slice(0, 20);
      if (!next) { inp.value = cat.label; return; }
      if (next === cat.label) return;
      if (categories.some(c => c.id !== cat.id && c.label === next)) {
        by("notice").textContent = t("categoryExists", next);
        inp.value = cat.label;
        return;
      }
      categories = categories.map(c => c.id === cat.id ? { ...c, label: next, renamed: next !== t("cat_" + c.id) } : c);
      await save(t("categoryRenamed", next));
    };
    inp.addEventListener("change", commit);
    inp.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); inp.blur(); } });

    del.type = "button";
    del.textContent = "×";
    del.setAttribute("aria-label", t("deleteCategory", cat.label));
    del.addEventListener("click", async () => {
      categories = categories.filter(c => c.id !== cat.id);
      if (!removedCatIds.includes(cat.id)) removedCatIds = [...removedCatIds, cat.id];
      for (const [sid, cid] of categoryOverrides) {
        if (cid === cat.id) categoryOverrides.delete(sid);
      }
      pinned = pinned.map(s => s.category === cat.id ? { ...s, category: undefined } : s);
      if (activeCat === cat.id) activeCat = "all";
      await save(t("categoryDeleted", cat.label));
    });

    li.append(grip, inp, del);
    items.push(li);
  }
  by("cat-list").replaceChildren(...items);
}

function edit() {
  editCats();
  const list = rows();
  const rowsNodes = [];
  for (const item of list) {
    const li = el("li");
    const main = el("span", "row-main");
    const ico = el("span", "mini-ico");
    const txt = el("span", "row-txt");
    const name = el("strong");
    const host = el("span", "host");
    const ops = el("span", "row-ops");
    const sel = el("select");
    const del = el("button", "row-del");

    const display = labelFor(item);
    const { initials, img } = makeIconNode(item);
    ico.append(initials, img);
    drawSiteIcon(item, img, initials, ico);

    name.textContent = display;
    host.textContent = safeURL(item.url)?.hostname ?? item.url;
    txt.append(name, host);
    main.append(ico, txt);

    const curCat = siteCategory(item);
    sel.setAttribute("aria-label", t("categoryFor", display));
    if (!curCat) {
      const none = el("option");
      none.value = "";
      none.textContent = t("uncategorized");
      none.selected = true;
      sel.append(none);
    }
    for (const c of categories) {
      const opt = el("option");
      opt.value = c.id;
      opt.textContent = c.label;
      if (c.id === curCat) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener("change", async () => {
      if (sel.value) categoryOverrides.set(item.id, sel.value);
      else categoryOverrides.delete(item.id);
      pinned = pinned.map(s => s.id === item.id ? { ...s, category: sel.value || undefined } : s);
      const label = categories.find(c => c.id === sel.value)?.label ?? t("uncategorized");
      await save(t("siteCategoryUpdated", display, label));
    });

    if (item.auto) {
      const pinBtn = el("button", "row-pin");
      pinBtn.type = "button";
      pinBtn.textContent = t("pin");
      pinBtn.setAttribute("aria-label", t("pinSite", display));
      pinBtn.addEventListener("click", async () => {
        const parsed = normalizeAdded(display, item.url, pinned);
        if (parsed.error) { by("notice").textContent = t(parsed.error); return; }
        parsed.item.category = siteCategory(item) || undefined;
        pinned = [...pinned, parsed.item];
        siteOrder = siteOrder.map(e => e.id === item.id ? { ...e, id: parsed.item.id } : e);
        if (categoryOverrides.has(item.id)) {
          categoryOverrides.set(parsed.item.id, categoryOverrides.get(item.id));
          categoryOverrides.delete(item.id);
        }
        if (item.domain) hidden.delete(item.domain);
        await save(t("pinned", display));
      });
      ops.append(pinBtn);
    }

    del.textContent = t("delete");
    del.type = "button";
    del.setAttribute("aria-label", t("deleteSite", display));
    del.addEventListener("click", () => removeSite(item, true));

    ops.append(sel, del);
    li.append(main, ops);
    rowsNodes.push(li);
  }
  by("edit-list").replaceChildren(...rowsNodes);
}

let syncEnabled = false;
let syncUpdatedAt = 0;

function syncableSnapshot() {
  return {
    shortcutMode: mode,
    pinnedSites: pinned,
    hiddenDomains: [...hidden],
    layout: groupCats ? "grouped" : "flat",
    theme: themeMode,
    maxRows: { ...maxRows },
    showFilters: showCats,
    siteOrder,
    categories,
    categoryOrderV2: true,
    removedCatIds,
    categoryOverrides: [...categoryOverrides],
    siteLabels: [...siteLabels],
    fixedLabels: [...fixedLabels].filter(([id]) => siteOrder.some(e => e.id === id))
  };
}

async function applySyncedSettings(s, updatedAt, noticeMsg = "") {
  const sites = readSites(s, t);
  const nextOrder = normalizePinnedOrder(s.siteOrder);
  const orderIds = new Set(nextOrder.map(({ id }) => id));
  const nextLabels = s.fixedLabels.filter(([id]) => orderIds.has(id)).slice(0, 500)
    .map(([id, label]) => [id, label.slice(0, 40)]);
  const snapshot = {
    ...s,
    pinnedSites: sites.pinned,
    hiddenDomains: [...new Set(s.hiddenDomains)].slice(0, 500),
    siteOrder: nextOrder,
    categories: sites.categories,
    removedCatIds: sites.removedCatIds,
    categoryOverrides: [...sites.categoryOverrides],
    siteLabels: [...sites.siteLabels],
    fixedLabels: nextLabels,
    syncUpdatedAt: updatedAt
  };
  await store.set(snapshot);
  syncUpdatedAt = updatedAt;
  siteOrder = snapshot.siteOrder;
  groupCats = snapshot.layout === "grouped";
  applyTheme(snapshot.theme);
  Object.assign(maxRows, snapshot.maxRows);
  showCats = snapshot.showFilters;
  activeCat = "all";
  ({ categories, removedCatIds, categoryOverrides, pinned, siteLabels } = sites);
  mode = snapshot.shortcutMode;
  hidden = new Set(snapshot.hiddenDomains);
  fixedLabels = new Map(snapshot.fixedLabels);
  if (noticeMsg) by("notice").textContent = noticeMsg;
  show();
  edit();
  if (mode === "auto") void refresh();
}

async function save(msg = "") {
  const now = Date.now();
  const base = syncableSnapshot();
  const snapshot = {
    ...base,
    dismissedSites: [...dismissed].filter(([, until]) => until > now),
    ...(syncEnabled ? { syncUpdatedAt: now } : {})
  };
  if (msg) by("notice").textContent = msg;
  show();
  edit();
  try {
    await store.set(snapshot);
    if (syncEnabled) {
      syncUpdatedAt = now;
      const res = await pushSync(base, now);
      if (!res.ok && res.reason === "quota") {
        by("notice").textContent = t("syncQuota");
      }
    }
  } catch {
    by("notice").textContent = t("notSaved");
  }
}

async function setMode(next, openDialog = false) {
  mode = next;
  ++revision;
  if (mode !== "auto") {
    aggregate = null;
    iconPages.clear();
    await store.remove("recommendationCache").catch(() => {});
  }
  await save(mode === "auto" ? t("autoEnabled") : t("autoDisabled"));
  const scanning = refresh();
  if (openDialog) openEditor("sites");
  await scanning;
}

// Onboarding & mode toggles
let onboardStep = 1;
for (const rule of t("pc_info").split("\n")) {
  const li = el("li");
  li.textContent = rule;
  by("onboard-rules").append(li);
}
by("onboard-rules-btn").addEventListener("click", () => {
  const box = by("onboard-rules");
  box.hidden = !box.hidden;
  by("onboard-rules-btn").setAttribute("aria-expanded", String(!box.hidden));
});
by("start-auto").addEventListener("click", async () => {
  const auto = by("start-auto"), manual = by("start-manual");
  if (mode !== null || auto.disabled) return;
  auto.disabled = manual.disabled = true;
  try {
    const prefs = await store.get("insights").catch(() => null);
    const ins = prefs?.insights;
    if (prefs && !ins?.enabled && !ins?.since) {
      onboardStep = 2;
      by("onboard-rules").hidden = true;
      by("onboard-rules-btn").setAttribute("aria-expanded", "false");
      by("onboard-stats-err").textContent = "";
    }
    await setMode("auto");
  } finally {
    auto.disabled = manual.disabled = false;
  }
});
by("start-manual").addEventListener("click", () => {
  onboardStep = 0;
  void setMode("manual", true);
});
by("start-stats").addEventListener("click", async () => {
  const btn = by("start-stats");
  const errEl = by("onboard-stats-err");
  btn.disabled = true;
  errEl.textContent = "";
  try {
    if (!await chrome.permissions.request({ permissions })) {
      errEl.textContent = t("pc_denied");
      return;
    }
    const r = await chrome.runtime.sendMessage({ type: "perch-stats", action: "start" });
    if (!r || r.error) throw Error();
    onboardStep = 0;
    show();
    void updateToday().catch(() => {});
  } catch {
    errEl.textContent = t("pc_error");
  } finally {
    btn.disabled = false;
  }
});
by("skip-stats").addEventListener("click", () => {
  onboardStep = 0;
  show();
});
by("auto-mode").addEventListener("change", () => setMode(by("auto-mode").checked ? "auto" : "manual"));

// Settings tabs & controls
function openEditor(tab = "layout") {
  setEditorTab(tab);
  by("editor").showModal();
}
const statsVisible = () => by("editor").open && !by("pc-panel").hidden;
function setEditorTab(tab) {
  for (const b of document.querySelectorAll(".seg-btn")) {
    b.setAttribute("aria-selected", String(b.dataset.tab === tab));
  }
  by("editor-title").textContent = t(tab === "stats" ? "pc_panel_title" : "settings");
  by("panel-sites").hidden = tab !== "sites";
  by("panel-layout").hidden = tab !== "layout";
  by("editor").classList.toggle("is-stats", tab === "stats");
  by("pc-panel").hidden = tab !== "stats";
  if (tab === "stats") insights.openStats();
}
for (const b of document.querySelectorAll(".seg-btn")) {
  b.addEventListener("click", () => setEditorTab(b.dataset.tab));
}

async function setGroupMode(grouped) {
  if (groupCats === grouped) return;
  groupCats = grouped;
  await save(groupCats ? t("layoutChangedGrouped") : t("layoutChangedFlat"));
}
by("mode-group").addEventListener("click", () => setGroupMode(true));
by("mode-flat").addEventListener("click", () => setGroupMode(false));

function applyTheme(next) {
  themeMode = next === "light" || next === "dark" ? next : "system";
  if (themeMode === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = themeMode;
  try { localStorage.setItem("perchTheme", themeMode); } catch {}
  for (const id of ["system", "light", "dark"]) {
    by("theme-" + id)?.setAttribute("aria-checked", String(themeMode === id));
  }
}
for (const id of ["system", "light", "dark"]) {
  by("theme-" + id)?.addEventListener("click", async () => {
    if (themeMode === id) return;
    applyTheme(id);
    await save();
  });
}

by("max-rows").addEventListener("change", async event => {
  maxRows[groupCats ? "grouped" : "flat"] = Number(event.target.value);
  await save();
});

by("show-cats").addEventListener("change", async () => {
  showCats = by("show-cats").checked;
  if (!showCats) activeCat = "all";
  await save(showCats ? t("filtersShown") : t("filtersHidden"));
});

by("sync-enabled")?.addEventListener("change", async () => {
  const toggle = by("sync-enabled");
  const next = toggle.checked;
  const prior = syncEnabled;
  // Stop this tab's settings sync immediately on opt-out. Persist the
  // preference and cloud cleanup intent together in the worker queue.
  if (!next) syncEnabled = false;
  toggle.disabled = true;
  let result;
  try {
    result = await chrome.runtime.sendMessage({ type: "perch-stats", action: next ? "sync-on" : "sync-off" });
  } catch {} finally {
    toggle.disabled = false;
  }
  if (!result?.ok) {
    const actual = await store.get(["syncEnabled", "activityRemovalPending"]).catch(() => ({
      syncEnabled: prior
    }));
    syncEnabled = toggle.checked = actual.syncEnabled === true;
    by("notice").textContent = t(!syncEnabled && actual.activityRemovalPending ? "syncDeletePending" : "syncFailed");
    return;
  }
  syncEnabled = next;
  if (!next) {
    by("notice").textContent = t(result.removed ? "syncDisabled" : "syncDeletePending");
    return;
  }
  const cloud = await pullSync();
  if (!syncEnabled) return;
  const localHasCustom = pinned.length > 0 || siteOrder.length > 0 || categoryOverrides.size > 0;
  if (cloud && cloud.updatedAt > syncUpdatedAt && (!localHasCustom || confirm(t("syncPullConfirm")))) {
    await applySyncedSettings(cloud.settings, cloud.updatedAt, t("syncPulled"));
    void chrome.runtime.sendMessage({ type: "perch-stats", action: "sync-now" }).catch(() => {});
    return;
  }
  const now = Date.now();
  const res = await pushSync(syncableSnapshot(), now);
  if (!syncEnabled) return;
  if (res.ok) {
    syncUpdatedAt = now;
    await store.set({ syncUpdatedAt }).catch(() => {});
    by("notice").textContent = t("syncEnabledNotice");
    void chrome.runtime.sendMessage({ type: "perch-stats", action: "sync-now" }).catch(() => {});
  } else {
    by("notice").textContent = res.reason === "quota" ? t("syncQuota") : t("syncFailed");
  }
});

// Backup & restore settings + optional local Activity stats (JSON, schema v2, v1 compatible)
by("export-settings")?.addEventListener("click", async () => {
  let activity = null;
  let statDays = 0;
  try {
    const res = await chrome.runtime.sendMessage({ type: "perch-stats", action: "export" });
    const days = res?.days ?? res?.data;
    const remoteDays = res?.remoteDays && typeof res.remoteDays === "object" ? res.remoteDays : {};
    if (res && !res.error && days && typeof days === "object") {
      statDays = new Set([...Object.keys(days), ...Object.keys(remoteDays)]).size;
      if (statDays > 0 || res.settings?.since || res.settings?.blocked?.length) {
        activity = {
          settings: {
            seconds: res.settings?.seconds ?? 180,
            blocked: Array.isArray(res.settings?.blocked) ? res.settings.blocked : [],
            since: res.settings?.since ?? null
          },
          days,
          ...(Object.keys(remoteDays).length ? { remoteDays } : {}),
          ...(typeof res.deviceId === "string" ? { deviceId: res.deviceId } : {})
        };
      }
    }
  } catch {}
  const payload = {
    app: "Perch",
    schemaVersion: backupSchemaVersion,
    exportedAt: new Date().toISOString(),
    settings: {
      shortcutMode: mode,
      pinnedSites: pinned,
      hiddenDomains: [...hidden],
      layout: groupCats ? "grouped" : "flat",
      theme: themeMode,
      maxRows: { ...maxRows },
      showFilters: showCats,
      siteOrder,
      categories,
      categoryOrderV2: true,
      removedCatIds,
      categoryOverrides: [...categoryOverrides],
      siteLabels: [...siteLabels],
      fixedLabels: [...fixedLabels].filter(([id]) => siteOrder.some(e => e.id === id))
    },
    ...(activity ? { activity } : {})
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Perch-backup-${dateKey(Date.now())}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  by("notice").textContent = statDays > 0
    ? t("exportDoneWithStats", String(pinned.length), String(statDays))
    : t("exportDone");
});

const importFile = by("import-file");
by("import-settings")?.addEventListener("click", () => {
  if (importFile) {
    importFile.value = "";
    importFile.click();
  }
});
importFile?.addEventListener("change", async () => {
  const file = importFile.files?.[0];
  importFile.value = "";
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    by("notice").textContent = t("importInvalid");
    return;
  }
  try {
    const parsed = readBackup(JSON.parse(await file.text()));
    const { activity, ...s } = parsed;
    // Only the last 365 local days are restored; count only those.
    const restorable = new Set(dates(Date.now()));
    const statDays = activity
      ? new Set([...Object.keys(activity.days), ...Object.keys(activity.remoteDays || {})]
        .filter(d => restorable.has(d))).size
      : 0;
    const sites = readSites(s, t);
    const nextOrder = normalizePinnedOrder(s.siteOrder);
    const orderIds = new Set(nextOrder.map(({ id }) => id));
    const nextLabels = s.fixedLabels.filter(([id]) => orderIds.has(id)).slice(0, 500)
      .map(([id, label]) => [id, label.slice(0, 40)]);
    const confirmMsg = statDays > 0
      ? t("importConfirmWithStats", String(statDays))
      : t("importConfirm");
    if (!confirm(confirmMsg)) return;
    const importNow = Math.max(Date.now(), syncUpdatedAt + 1);
    const snapshot = {
      ...s,
      pinnedSites: sites.pinned,
      hiddenDomains: [...new Set(s.hiddenDomains)].slice(0, 500),
      siteOrder: nextOrder,
      categories: sites.categories,
      removedCatIds: sites.removedCatIds,
      categoryOverrides: [...sites.categoryOverrides],
      siteLabels: [...sites.siteLabels],
      fixedLabels: nextLabels,
      ...(syncEnabled ? { syncUpdatedAt: importNow } : {})
    };
    try {
      await store.set(snapshot);
    } catch {
      by("notice").textContent = t("notSaved");
      return;
    }
    let statsRestored = false;
    let statsErr = "";
    if (activity) {
      try {
        const res = await chrome.runtime.sendMessage({ type: "perch-stats", action: "restore", value: { activity } });
        statsRestored = !!(res && !res.error);
        if (!statsRestored) statsErr = res?.detail || "restore failed";
      } catch (e) {
        statsErr = String(e?.message || e || "sendMessage failed");
      }
    }
    siteOrder = snapshot.siteOrder;
    groupCats = snapshot.layout === "grouped";
    applyTheme(snapshot.theme);
    Object.assign(maxRows, snapshot.maxRows);
    showCats = snapshot.showFilters;
    activeCat = "all";
    ({ categories, removedCatIds, categoryOverrides, pinned, siteLabels } = sites);
    mode = snapshot.shortcutMode;
    hidden = new Set(snapshot.hiddenDomains);
    fixedLabels = new Map(snapshot.fixedLabels);
    let syncQuotaHit = false;
    if (syncEnabled) {
      syncUpdatedAt = importNow;
      const syncRes = await pushSync(syncableSnapshot(), importNow);
      if (!syncRes.ok && syncRes.reason === "quota") syncQuotaHit = true;
    }
    by("notice").textContent = syncQuotaHit && !statsErr
      ? t("syncQuota")
      : statsRestored && statDays > 0
        ? t("importDoneWithStats", String(statDays))
        : statsErr
          ? `${t("importDone")} (${statsErr})`
          : t("importDone");
    show();
    edit();
    if (statsRestored) {
      insights.refresh();
      void updateToday().catch(() => {});
    }
    if (mode === "auto") void refresh();
  } catch (err) {
    console.error("Perch import failed:", err);
    by("notice").textContent = t("importInvalid");
  }
});

by("manage").addEventListener("click", () => {
  edit();
  by("notice").textContent = "";
  openEditor();
});
by("close").addEventListener("click", () => by("editor").close());
by("editor").addEventListener("click", ev => { if (ev.target === by("editor")) by("editor").close(); });

by("add").addEventListener("submit", async ev => {
  ev.preventDefault();
  const parsed = normalizeAdded(by("name").value, by("url").value, pinned);
  if (parsed.error) { by("notice").textContent = t(parsed.error); return; }
  if (mode === null) mode = "manual";
  pinned = [...pinned, parsed.item];
  for (const h of hostsOf(parsed.item)) {
    hidden.delete(h);
    hidden.delete("www." + h);
  }
  by("add").reset();
  await save(t("added", labelFor(parsed.item)));
});

by("add-cat").addEventListener("submit", async ev => {
  ev.preventDefault();
  const label = by("cat-name").value.trim().slice(0, 20);
  if (!label) return;
  if (categories.some(c => c.label === label)) {
    by("notice").textContent = t("categoryExists", label);
    return;
  }
  const id = "custom-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  categories = [...categories, { id, label }];
  by("add-cat").reset();
  await save(t("categoryAdded", label));
});

// Drag-and-drop reorder for category pills in Settings
const catList = by("cat-list");
let draggedCat = null, startCatOrder = [];
catList.addEventListener("dragstart", ev => {
  const li = ev.target.closest("li[data-cid]");
  if (!li || !li.draggable) return;
  draggedCat = li;
  startCatOrder = [...catList.children].map(n => n.dataset.cid);
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", li.dataset.cid);
  requestAnimationFrame(() => li.classList.add("dragging"));
});
catList.addEventListener("dragover", ev => {
  if (!draggedCat) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = "move";
  const target = ev.target.closest("li[data-cid]");
  if (!target || target === draggedCat) return;
  const list = [...catList.children];
  if (list.indexOf(draggedCat) < list.indexOf(target)) target.after(draggedCat);
  else target.before(draggedCat);
});
catList.addEventListener("drop", ev => { if (draggedCat) ev.preventDefault(); });
catList.addEventListener("dragend", async () => {
  if (!draggedCat) return;
  draggedCat.classList.remove("dragging");
  draggedCat = null;
  const nextOrder = [...catList.children].map(n => n.dataset.cid);
  if (nextOrder.join("\0") === startCatOrder.join("\0")) return;
  const map = new Map(categories.map(c => [c.id, c]));
  categories = nextOrder.map(id => map.get(id)).filter(Boolean);
  await save(t("categoryOrderUpdated"));
});

// Undo controls
by("undo-action").addEventListener("click", undoLast);
by("editor-undo").addEventListener("click", undoLast);
by("undo-dismiss").addEventListener("click", clearUndo);

// Search bar: Perch-style single pill selector ("Search" by default; click to pick another engine for this query).
const searchEngines = new Map([
  ["google", ["https://www.google.com/search", "q"]],
  ["bing", ["https://www.bing.com/search", "q"]],
  ["duckduckgo", ["https://duckduckgo.com/", "q"]],
  ["brave", ["https://search.brave.com/search", "q"]],
  ["yahoo", ["https://search.yahoo.com/search", "p"]],
  ["baidu", ["https://www.baidu.com/s", "wd"]]
]);
const engine = by("engine");
const query = by("query");
const searchStatus = by("search-status");
const quickList = by("quick-results");
let quickMatches = [];
let quickIndex = -1;
let quickHistoryTimer = 0;
let quickHistoryToken = 0;

const PINYIN_ALIASES = new Map([
  ["xiaohongshu.com", ["xhs", "xiaohongshu", "red"]],
  ["zhihu.com", ["zh", "zhihu"]],
  ["feishu.cn", ["fs", "feishu", "lark"]],
  ["dingtalk.com", ["dd", "dingding", "dingtalk"]],
  ["docs.dingtalk.com", ["dd", "ddwd", "dingtalk"]],
  ["baidu.com", ["bd", "baidu"]],
  ["taobao.com", ["tb", "taobao"]],
  ["tmall.com", ["tm", "tmall"]],
  ["jd.com", ["jd", "jingdong"]],
  ["bilibili.com", ["bl", "bz", "bili", "bilibili"]],
  ["douyin.com", ["dy", "douyin"]],
  ["weibo.com", ["wb", "weibo"]],
  ["yuque.com", ["yq", "yuque"]],
  ["doubao.com", ["db", "doubao"]],
  ["mp.weixin.qq.com", ["wx", "gzh", "weixin"]],
  ["music.163.com", ["wy", "wyy", "wangyi"]],
  ["github.com", ["gh", "github"]],
  ["chatgpt.com", ["cg", "gpt", "chatgpt"]],
  ["claude.ai", ["cl", "claude"]],
  ["gemini.google.com", ["gm", "gemini"]],
  ["mail.google.com", ["gm", "gmail", "mail"]],
  ["youtube.com", ["yt", "ytb", "youtube"]],
  ["figma.com", ["fg", "figma"]],
  ["notion.so", ["nt", "notion"]],
  ["notion.com", ["nt", "notion"]],
  ["deepseek.com", ["ds", "deepseek"]],
  ["kimi.moonshot.cn", ["km", "kimi"]],
  ["perplexity.ai", ["pp", "pplx", "perplexity"]]
]);

function closeQuick() {
  clearTimeout(quickHistoryTimer);
  ++quickHistoryToken;
  quickMatches = [];
  quickIndex = -1;
  if (quickList) {
    quickList.hidden = true;
    quickList.replaceChildren();
  }
}

function matchQuickSites(raw) {
  const needle = raw.trim().toLowerCase();
  if (!needle || mode === null) return [];
  const scored = [];
  for (const item of rows()) {
    const label = labelFor(item);
    const lowLabel = label.toLowerCase();
    const host = (safeURL(item.url)?.hostname || "").replace(/^www\./, "").toLowerCase();
    const aliases = PINYIN_ALIASES.get(host) || [];
    let score = 0;
    if (lowLabel === needle || host === needle || aliases.includes(needle)) score = 100;
    else if (lowLabel.startsWith(needle) || aliases.some(a => a.startsWith(needle))) score = 85;
    else if (host.startsWith(needle)) score = 70;
    else if (lowLabel.includes(needle)) score = 50;
    else if (host.includes(needle)) score = 40;
    else if (needle.length >= 2) {
      let pos = 0;
      for (const ch of lowLabel) {
        if (ch === needle[pos]) pos++;
        if (pos === needle.length) break;
      }
      if (pos === needle.length) score = 20;
    }
    if (score > 0) scored.push({ item, label, host, score, kind: "site" });
  }
  scored.sort((a, b) => b.score - a.score || (b.item.count || 0) - (a.item.count || 0));
  return scored.slice(0, 4);
}

async function fetchQuickHistoryPages(needle, existingUrls) {
  if (mode !== "auto" || needle.length < 2 || !chrome?.history?.search) return [];
  try {
    const hits = await chrome.history.search({
      text: needle,
      startTime: Date.now() - 30 * DAY,
      maxResults: 18
    });
    const out = [];
    const seen = new Set(existingUrls);
    for (const hit of hits) {
      if (!hit.url || !hit.title) continue;
      const domain = publicDomain(hit.url);
      if (!domain || excludedHost(domain, hidden)) continue;
      const u = safeURL(hit.url);
      if (!u || (u.pathname === "/" && !u.search)) continue;
      u.hash = "";
      const norm = u.href;
      if (seen.has(norm)) continue;
      seen.add(norm);
      const title = hit.title.trim().slice(0, 64);
      if (!title) continue;
      out.push({
        item: { id: "hist-" + norm, url: norm, label: title },
        label: title,
        host: key(u.hostname),
        score: (hit.visitCount || 1),
        kind: "history"
      });
      if (out.length >= 3) break;
    }
    return out;
  } catch {
    return [];
  }
}

function paintQuickList(items) {
  if (!quickList) return;
  quickMatches = items;
  quickIndex = -1;
  if (!quickMatches.length) {
    quickList.hidden = true;
    quickList.replaceChildren();
    return;
  }
  quickList.replaceChildren();
  let insertedHistorySep = false;
  quickMatches.forEach((m, i) => {
    if (m.kind === "history" && !insertedHistorySep && i > 0) {
      insertedHistorySep = true;
      const sep = document.createElement("li");
      sep.className = "quick-sep";
      sep.setAttribute("role", "presentation");
      sep.textContent = t("quickHistoryHeading");
      quickList.append(sep);
    }
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    const a = document.createElement("a");
    a.className = "quick-item";
    a.href = m.item.url;
    const ico = document.createElement("span");
    ico.className = "quick-ico";
    ico.textContent = (m.label[0] || "?").toUpperCase();
    const src = faviconURL(iconPages.get(m.item.id) || m.item.url);
    if (src) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = src;
      img.onload = () => { if (img.naturalWidth > 0) ico.replaceChildren(img); };
    }
    const meta = document.createElement("span");
    meta.className = "quick-meta";
    const strong = document.createElement("strong");
    strong.textContent = m.label;
    const small = document.createElement("small");
    small.textContent = m.host;
    meta.append(strong, small);
    a.append(ico, meta);
    const hint = document.createElement("span");
    hint.className = "quick-hint";
    hint.textContent = "↵";
    a.append(hint);
    a.addEventListener("mouseenter", () => setQuickActive(i));
    a.addEventListener("mousedown", ev => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      openQuickItem(m.item, ev.metaKey || ev.ctrlKey || ev.shiftKey);
    });
    li.append(a);
    quickList.append(li);
  });
  quickList.hidden = false;
}

function renderQuick() {
  if (!quickList) return;
  const needle = query.value.trim();
  const sites = matchQuickSites(needle);
  paintQuickList(sites);
  clearTimeout(quickHistoryTimer);
  const token = ++quickHistoryToken;
  if (mode === "auto" && needle.length >= 2) {
    quickHistoryTimer = setTimeout(async () => {
      const existing = sites.map(s => safeURL(s.item.url)?.href).filter(Boolean);
      const hist = await fetchQuickHistoryPages(needle, existing);
      if (token !== quickHistoryToken || query.value.trim() !== needle) return;
      if (hist.length) paintQuickList([...sites, ...hist]);
    }, 100);
  }
}

function setQuickActive(idx) {
  quickIndex = idx;
  if (!quickList) return;
  const items = quickList.querySelectorAll(".quick-item");
  items.forEach((el, i) => el.classList.toggle("active", i === quickIndex));
}

function openQuickItem(item, newTab = false) {
  closeQuick();
  if (newTab) window.open(item.url, "_blank", "noopener");
  else window.location.assign(item.url);
}

query.addEventListener("input", () => renderQuick());
query.addEventListener("keydown", ev => {
  if (!quickMatches.length || quickList?.hidden) return;
  if (ev.key === "ArrowDown") {
    ev.preventDefault();
    setQuickActive((quickIndex + 1) % quickMatches.length);
  } else if (ev.key === "ArrowUp") {
    ev.preventDefault();
    setQuickActive(quickIndex <= 0 ? -1 : quickIndex - 1);
  } else if (ev.key === "Escape") {
    ev.preventDefault();
    closeQuick();
  } else if (ev.key === "Enter" && quickIndex >= 0 && quickMatches[quickIndex]) {
    ev.preventDefault();
    openQuickItem(quickMatches[quickIndex].item, ev.metaKey || ev.ctrlKey || ev.shiftKey);
  }
});
document.addEventListener("click", ev => {
  if (!by("search").contains(ev.target)) closeQuick();
});

function chooseEngine(value) {
  engine.value = searchEngines.has(value) ? value : "";
  searchStatus.textContent = "";
}

async function runSearch(engineKey = engine.value) {
  closeQuick();
  const text = query.value.trim();
  if (!text) {
    query.focus();
    return;
  }
  const chosen = searchEngines.get(engineKey);
  chooseEngine("");
  try {
    if (chosen) {
      const url = new URL(chosen[0]);
      url.searchParams.set(chosen[1], text);
      window.location.assign(url);
    } else {
      await chrome.search.query({ text, disposition: "CURRENT_TAB" });
    }
  } catch {
    searchStatus.textContent = t("searchError");
  }
}

engine.addEventListener("change", () => {
  if (query.value.trim()) {
    void runSearch(engine.value);
  } else {
    searchStatus.textContent = "";
    query.focus();
  }
});

by("search").addEventListener("submit", ev => {
  ev.preventDefault();
  void runSearch(engine.value);
});

chooseEngine("");

// Keyboard shortcuts: hold Control -> show 1-9 badges; Ctrl+1~9 opens (Ctrl+Shift+1~9 new tab); / focuses search
const setHints = on => document.body.classList.toggle("show-hints", on && !by("editor").open);
window.addEventListener("keydown", ev => {
  if (by("editor").open) return;
  if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) {
    ev.preventDefault();
    query?.focus();
    return;
  }
  if (ev.key === "Control" && !ev.metaKey && !ev.altKey) {
    setHints(true);
    return;
  }
  if (ev.key === "Escape") {
    setHints(false);
    closeTileMenu();
    return;
  }
  if (ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    const m = /^Digit([1-9])$/.exec(ev.code);
    const d = m ? m[1] : (/^[1-9]$/.test(ev.key) ? ev.key : null);
    if (!d) return;
    const link = by("sites").querySelector(`a[data-key="${d}"]`);
    if (!link) return;
    ev.preventDefault();
    setHints(false);
    if (ev.shiftKey) window.open(link.href, "_blank", "noopener");
    else location.href = link.href;
  }
});
window.addEventListener("keyup", ev => { if (ev.key === "Control") setHints(false); });
window.addEventListener("blur", () => { setHints(false); closeTileMenu(); });
let lastVisibleRefresh = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    setHints(false);
    return;
  }
  if (by("editor").open || !by("tile-menu").hidden) return;
  const now = Date.now();
  if (now - lastVisibleRefresh < 1500) return;
  lastVisibleRefresh = now;
  void refresh();
});

// Close tile menu on outside clicks / resize / scroll
by("tile-menu").addEventListener("click", ev => ev.stopPropagation());
document.addEventListener("click", ev => {
  if (!by("tile-menu").hidden && !by("tile-menu").contains(ev.target) && !ev.target.closest(".tile-more")) {
    closeTileMenu();
  }
});
window.addEventListener("resize", closeTileMenu);
window.addEventListener("scroll", closeTileMenu, true);

// Drag-and-drop tiles (supports reordering AND cross-category dragging)
by("reset-order").addEventListener("click", async () => {
  siteOrder = [];
  await save();
});

const gridWrap = by("sites");
gridWrap.addEventListener("dragstart", ev => {
  closeTileMenu();
  const li = ev.target.closest("li[data-id]");
  if (!li) return;
  draggedEl = li;
  startOrder = [...gridWrap.querySelectorAll("li[data-id]")].map(n => n.dataset.id);
  startCat = li.closest("ul[data-cat]")?.dataset.cat ?? null;
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", li.dataset.id);
  requestAnimationFrame(() => li.classList.add("dragging"));
});
gridWrap.addEventListener("dragover", ev => {
  if (!draggedEl) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = "move";
  const target = ev.target.closest("li[data-id]");
  if (target && target !== draggedEl) {
    const list = [...gridWrap.querySelectorAll("li[data-id]")];
    if (list.indexOf(draggedEl) < list.indexOf(target)) target.after(draggedEl);
    else target.before(draggedEl);
    return;
  }
  const ul = ev.target.closest("ul.grid");
  if (ul && ul !== draggedEl.parentElement) ul.append(draggedEl);
});
gridWrap.addEventListener("drop", ev => { if (draggedEl) ev.preventDefault(); });
gridWrap.addEventListener("dragend", async () => {
  if (!draggedEl) return;
  const elMoved = draggedEl;
  elMoved.classList.remove("dragging");
  draggedEl = null;

  const newOrder = [...gridWrap.querySelectorAll("li[data-id]")].map(n => n.dataset.id);
  const newCat = elMoved.closest("ul[data-cat]")?.dataset.cat ?? null;
  const catChanged = newCat !== null && newCat !== startCat;
  const orderChanged = newOrder.join("\0") !== startOrder.join("\0");
  if (!orderChanged && !catChanged) return;

  const movedId = elMoved.dataset.id;
  if (catChanged) {
    if (newCat) categoryOverrides.set(movedId, newCat);
    else categoryOverrides.delete(movedId);
    pinned = pinned.map(s => s.id === movedId ? { ...s, category: newCat || undefined } : s);
  }
  if (orderChanged) {
    const all = rows();
    const visibleSet = new Set(newOrder);
    const scope = all.filter(r => visibleSet.has(r.id));
    const idx = newOrder.indexOf(movedId);
    const neighborId = newOrder[idx + 1] ?? newOrder[idx - 1];
    if (neighborId) {
      const targetId = idx === newOrder.length - 1 ? newOrder[idx - 1] : newOrder[idx + 1];
      const next = movePinnedSite(all, scope, siteOrder, movedId, targetId);
      if (next) {
        const src = all.find(r => r.id === movedId);
        if (src?.auto) fixedLabels.set(movedId, labelFor(src));
        siteOrder = next;
      } else {
        siteOrder = newOrder.map((id, i) => ({ id, index: i }));
      }
    }
  }
  await save();
});

// Hydrate state from chrome.storage.local (with seamless upgrade from 0.3/0.4)
const init = await store.get([
  ...siteKeys, "shortcutMode", "hiddenDomains", "recommendationCache",
  "siteOrder", "layout", "theme", "maxRows", "showFilters", "fixedLabels", "dismissedSites",
  "syncEnabled", "syncUpdatedAt", "activityRemovalPending"
]).catch(() => ({}));

syncEnabled = init.syncEnabled === true;
syncUpdatedAt = Number.isFinite(init.syncUpdatedAt) ? init.syncUpdatedAt : 0;
if (by("sync-enabled")) by("sync-enabled").checked = syncEnabled;
if (!syncEnabled && init.activityRemovalPending) by("notice").textContent = t("syncDeletePending");

siteOrder = normalizePinnedOrder(init.siteOrder);
groupCats = init.layout !== "flat";
applyTheme(init.theme);
for (const layout of Object.keys(maxRows)) {
  const n = init.maxRows?.[layout];
  if (Number.isInteger(n) && n >= 0 && n <= 6) maxRows[layout] = n;
}
showCats = init.showFilters === true;

({categories,removedCatIds,categoryOverrides,pinned,siteLabels} = readSites(init,t));

mode = init.shortcutMode === "auto" || init.shortcutMode === "manual"
  ? init.shortcutMode
  : Array.isArray(init.sites) ? "manual" : null;

hidden = new Set((init.hiddenDomains ?? []).filter(v => typeof v === "string"));

fixedLabels = new Map(
  Array.isArray(init.fixedLabels)
    ? init.fixedLabels.filter(v => Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string").slice(0, 500).map(([k, v]) => [k, v.slice(0, 40)])
    : []
);

dismissed = new Map(
  Array.isArray(init.dismissedSites)
    ? init.dismissedSites.filter(v => Array.isArray(v) && typeof v[0] === "string" && Number.isFinite(v[1]) && v[1] > Date.now()).slice(0, 500)
    : []
);

const todayTotals = new Map();
function updateTime(result,format){
  todayTotals.clear();
  if (result?.settings?.enabled) {
    for(const [host,hours] of Object.entries(result.data[dateKey(result.now)]||{})){
      todayTotals.set(host,format(Object.values(hours).reduce((n,row)=>n+row[0],0)));
    }
  }
  if(!draggedEl && !menuTileEl)show();
}
const insights=mount({
  t,lang:language,resolve:host=>resolveHost(host,{pinned,categoryOverrides,categories,siteLabels}),category:id=>categories.find(c=>c.id===id)?.label||t("cat_other"),
  icon:host=>faviconURL("https://"+host+"/"), onUpdate:updateTime
});
async function updateToday(){
  const ins=(await store.get("insights")).insights;
  if(ins?.enabled || ins?.since) {
    const r=await chrome.runtime.sendMessage({type:"perch-stats",action:"today"});
    if(!r?.error)updateTime(r,insights.duration);
  }else if(todayTotals.size)updateTime(null);
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden && !statsVisible())void updateToday().catch(()=>{})});
chrome.storage.session.onChanged.addListener(delta=>{
  if(!delta.perchCurrent?.oldValue || delta.perchCurrent.newValue || document.hidden)return;
  if(statsVisible())insights.refresh();
  else void updateToday().catch(()=>{});
});
void updateToday().catch(()=>{});
// One insight for the first page instance of the local day, not for reloads.
const FOOTER_TIP_DAYS = [1, 7, 14, 21, 30, 60];
let invalidated = false, dailyTimer = null, showingFooterTip = false;
const dailyVisible = ()=>!by("daily-insight").hidden;
function hideDaily(force = false) {
  if (!force && showingFooterTip) return;
  if (!showingFooterTip) invalidated = true;
  showingFooterTip = false;
  clearTimeout(dailyTimer);
  by("daily-insight").hidden = true;
  by("daily-copy").textContent = "";
  by("daily-more").removeAttribute("href");
  by("daily-more").hidden = false;
  by("daily-dismiss").hidden = true;
}
function keepDailyCurrent() {
  if (invalidated && !showingFooterTip) return false;
  const now=Date.now();
  if (!sameLocalDay(openedAt,now)) {
    hideDaily(true);
    return false;
  }
  clearTimeout(dailyTimer);
  dailyTimer=setTimeout(keepDailyCurrent,Math.max(1,nextLocalDay(now)-now));
  return true;
}
const checkVisibleDaily = ()=>{if(dailyVisible())keepDailyCurrent()};
for (const type of ["pageshow","focus"]) window.addEventListener(type,checkVisibleDaily);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkVisibleDaily()});
by("daily-more").addEventListener("click",ev=>{if(!keepDailyCurrent())ev.preventDefault()});
by("daily-dismiss").addEventListener("click",()=>{
  hideDaily(true);
  void store.get("footerTipState").then(({footerTipState})=>{
    const cur = footerTipState && typeof footerTipState === "object" ? footerTipState : {};
    return store.set({footerTipState: {...cur, dismissed: true}});
  }).catch(()=>{});
});
chrome.runtime.onMessage?.addListener(msg=>{
  if (msg?.type==="perch-report-invalidated" && ["pause","clear","block","restore"].includes(msg.action)) hideDaily();
});
chrome.storage?.onChanged?.addListener((delta,area)=>{
  if (area==="local" && (delta.hiddenDomains || delta.insights && !delta.insights.newValue?.enabled ||
      siteKeys.some(k=>k in delta))) hideDaily();
});
function localDayDiff(fromKey, toKey) {
  const a = new Date(fromKey + "T12:00:00");
  const b = new Date(toKey + "T12:00:00");
  if (Number.isNaN(+a) || Number.isNaN(+b)) return -1;
  return Math.round((b - a) / 86400000);
}
async function maybeShowFooterTip(insightShown) {
  if (!mode) return;
  const today = dateKey(openedAt);
  const { perchInstallDate, footerTipState } = await store.get(["perchInstallDate", "footerTipState"]);
  let installDate = typeof perchInstallDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(perchInstallDate) ? perchInstallDate : "";
  if (!installDate) {
    installDate = today;
    await store.set({ perchInstallDate: installDate });
  }
  const prev = footerTipState && typeof footerTipState === "object" ? footerTipState : {};
  const shown = Array.isArray(prev.shown) ? prev.shown.filter(n => Number.isInteger(n)) : [];
  const dismissed = Boolean(prev.dismissed);
  const opens = prev.day === today ? (Number(prev.opens) || 0) + 1 : 1;
  const nthDay = localDayDiff(installDate, today) + 1;
  const minOpens = nthDay === 1 ? 10 : 5;
  const shouldShow = !insightShown && !dismissed && opens >= minOpens && FOOTER_TIP_DAYS.includes(nthDay) && !shown.includes(nthDay);
  const nextShown = shouldShow ? [...shown, nthDay] : shown;
  await store.set({ footerTipState: { shown: nextShown, dismissed, day: today, opens } });
  if (!shouldShow || !sameLocalDay(openedAt, Date.now())) return;
  showingFooterTip = true;
  if (!keepDailyCurrent()) return;
  by("daily-copy").textContent = t("footerTip");
  by("daily-more").hidden = true;
  by("daily-dismiss").hidden = false;
  by("daily-insight").hidden = false;
}
async function dailyView() {
  let insightShown = false;
  try {
    const result = await chrome.runtime.sendMessage({type:"perch-stats",action:"daily",value:openedAt});
    if (!invalidated && result?.settings?.enabled && mode && sameLocalDay(openedAt,result.now)) {
      const resolver = reportHostResolver({pinned,categoryOverrides,categories,siteLabels});
      const [best] = dailyCandidates(result,resolver,hidden);
      if (best && keepDailyCurrent()) {
        by("daily-copy").textContent = formatDaily(best,t,language);
        by("daily-more").href = dailyReportURL(result.now);
        by("daily-more").hidden = false;
        by("daily-dismiss").hidden = true;
        by("daily-insight").hidden = false;
        insightShown = true;
      }
    }
  } catch {}
  await maybeShowFooterTip(insightShown);
}
void dailyView().catch(()=>{});

if (mode === "auto") aggregate = init.recommendationCache ?? null;
await refresh();

if (syncEnabled) {
  pullSync().then(cloud => {
    if (syncEnabled && cloud && cloud.updatedAt > syncUpdatedAt) {
      return applySyncedSettings(cloud.settings, cloud.updatedAt);
    }
  }).catch(() => {});
  void chrome.runtime.sendMessage({ type: "perch-stats", action: "sync-now" }).catch(() => {});
}
chrome.storage?.onChanged?.addListener((changes, areaName) => {
  if (areaName === "local") {
    if (changes.syncEnabled) {
      syncEnabled = changes.syncEnabled.newValue === true;
      if (by("sync-enabled")) by("sync-enabled").checked = syncEnabled;
    }
    if (!syncEnabled && changes.activityRemovalPending) {
      by("notice").textContent = t(changes.activityRemovalPending.newValue ? "syncDeletePending" : "syncDisabled");
    }
    return;
  }
  if (areaName !== "sync" || !syncEnabled) return;
  const meta = changes.perch_sync_meta?.newValue;
  if (!meta || !Number.isFinite(meta.updatedAt) || meta.updatedAt <= syncUpdatedAt) return;
  pullSync().then(cloud => {
    if (syncEnabled && cloud && cloud.updatedAt > syncUpdatedAt) {
      return applySyncedSettings(cloud.settings, cloud.updatedAt);
    }
  }).catch(() => {});
});

narrowGrid.addEventListener("change", () => show());
