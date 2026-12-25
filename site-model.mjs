import { categoryFor, currentCategory, restoreCategories, CATEGORIES } from "./categories.mjs";
import { hostLabel } from "./site-names.mjs";
import { key, safeURL } from "./ranking.mjs";
import { publicDomain } from "./recommendations.mjs";

export const siteKeys = ["categories","categoryOrderV2","removedCatIds","categoryOverrides","customCategories","pinnedSites","sites","siteLabels"];
export function readSites(init, t) {
  const defaultsCatList = CATEGORIES.map(id => ({ id, label: t("cat_" + id), renamed: false }));
  let categories = defaultsCatList, removedCatIds = [];
  if (Array.isArray(init.removedCatIds)) {
    removedCatIds = init.removedCatIds.filter(id => typeof id === "string" && id);
  }

  if (Array.isArray(init.categories)) {
    categories = restoreCategories(init.categories, defaultsCatList, removedCatIds, init.categoryOrderV2);
  } else if (Array.isArray(init.customCategories)) {
    const legacyCustom = init.customCategories
      .filter(v => Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string" && v[1].trim())
      .map(([id, label]) => ({ id, label: label.trim().slice(0, 20) }));
    const otherIdx = defaultsCatList.findIndex(c => c.id === "other");
    categories = otherIdx >= 0
      ? [...defaultsCatList.slice(0, otherIdx), ...legacyCustom, ...defaultsCatList.slice(otherIdx)]
      : [...defaultsCatList, ...legacyCustom];
  }

  const validCatIds = new Set(categories.map(c => c.id));
  const categoryOverrides = new Map(
    Array.isArray(init.categoryOverrides)
      ? init.categoryOverrides.filter(v => Array.isArray(v) && typeof v[0] === "string")
        .map(([site, id]) => [site, currentCategory(id)])
        .filter(([, id]) => validCatIds.has(id)).slice(0, 500)
      : []
  );

  const pinned = (init.pinnedSites ?? init.sites ?? [])
    .filter(s => s?.label && typeof s.id === "string" && Array.isArray(s.aliases) && safeURL(s.url))
    .map(({ icon, ...s }) => ({ ...s, category: currentCategory(s.category) }));

  const siteLabels = new Map(
    Array.isArray(init.siteLabels)
      ? init.siteLabels.filter(v => Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string" && v[1].trim()).slice(0, 500).map(([k, v]) => [k, v.trim().slice(0, 40)])
      : []
  );

  return {categories, removedCatIds, categoryOverrides, pinned, siteLabels};
}

export function hostsOf(item) {
  const set = new Set((item.aliases ?? []).map(key));
  const u = safeURL(item.url);
  if (u) set.add(key(u.hostname));
  const pub = publicDomain(item.url);
  if (pub) set.add(pub);
  return [...set].filter(Boolean);
}

export function classify(item, categories, categoryOverrides, label) {
  const valid = new Set(categories.map(c => c.id));
  const over = categoryOverrides.get(item.id);
  if (over && valid.has(over)) return over;
  if (item.category && valid.has(item.category)) return item.category;
  return categoryFor(item.url, label, categories);
}

export function resolveHost(host, {pinned, categoryOverrides, categories, siteLabels}) {
  // Statistics drop "www."; what was set for a suggested site may be under either name.
  const auto = saved => saved.has("auto-www."+host) ? "auto-www."+host : "auto-"+host;
  const own = pinned.find(v=>hostsOf(v).includes(host));
  const item = own || {id:auto(categoryOverrides),url:"https://"+host+"/",label:hostLabel(host)};
  const label = siteLabels.get(own ? own.id : auto(siteLabels)) || item.customLabel || item.label;
  const cat = classify(item,categories,categoryOverrides,label) || "other";
  return {label, cat};
}
export function reportHostResolver(model) {
  const labels = new Map(model.categories.map(c=>[c.id,c]));
  const assigned = new Set([...model.categoryOverrides.values(),
    ...model.pinned.map(item=>model.categoryOverrides.get(item.id)||item.category)]);
  const resolved = new Map();
  return host => {
    if (resolved.has(host)) return resolved.get(host);
    const { label, cat } = resolveHost(host,model);
    const group = labels.get(cat);
    const result = { label, cat, categoryLabel:group?.label,
      customCategory:!!group && (group.renamed===true || !CATEGORIES.includes(cat) || assigned.has(cat)) };
    resolved.set(host,result);
    return result;
  };
}
export function faviconURL(page) {
  if (!chrome?.runtime?.getURL) return "";
  try {
    const u = new URL(chrome.runtime.getURL("/_favicon/"));
    u.searchParams.set("pageUrl", page);
    u.searchParams.set("size", "64");
    return u.href;
  } catch {
    return "";
  }
}
