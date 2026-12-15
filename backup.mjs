import { safeURL } from "./ranking.mjs";

export const backupSchemaVersion = 1;

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.trim().length > 0;
const listOf = (value, check) => Array.isArray(value) && value.every(check);
const pairs = value => listOf(value, pair => Array.isArray(pair) && pair.length === 2 && pair.every(text));
const rowCount = value => Number.isInteger(value) && value >= 0 && value <= 6;

export function readBackup(value) {
  if (!record(value) || value.app !== "Perch" || value.schemaVersion !== backupSchemaVersion) {
    throw new Error("Unsupported Perch backup");
  }
  const settings = value.settings;
  if (!record(settings)) throw new Error("Missing Perch settings");
  const { shortcutMode, pinnedSites, hiddenDomains, layout, theme, maxRows, showFilters,
    siteOrder, categories, categoryOrderV2, removedCatIds, categoryOverrides, siteLabels, fixedLabels } = settings;

  const validSite = site => record(site) && text(site.id) && text(site.label) && text(site.url)
    && !!safeURL(site.url) && listOf(site.aliases, text)
    && (site.category === undefined || text(site.category));
  const validCategory = category => record(category) && text(category.id) && text(category.label)
    && (category.renamed === undefined || typeof category.renamed === "boolean");
  const validOrder = item => record(item) && text(item.id) && Number.isSafeInteger(item.index) && item.index >= 0;

  if (![null, "auto", "manual"].includes(shortcutMode) || !listOf(pinnedSites, validSite)
    || !listOf(hiddenDomains, text) || !["flat", "grouped"].includes(layout)
    || !["system", "light", "dark"].includes(theme) || !record(maxRows)
    || !rowCount(maxRows.flat) || !rowCount(maxRows.grouped) || typeof showFilters !== "boolean"
    || !listOf(siteOrder, validOrder) || !listOf(categories, validCategory) || categoryOrderV2 !== true
    || !listOf(removedCatIds, text) || !pairs(categoryOverrides) || !pairs(siteLabels) || !pairs(fixedLabels)) {
    throw new Error("Invalid Perch settings");
  }

  return {
    shortcutMode,
    pinnedSites: pinnedSites.map(({ id, label, url, aliases, category, custom, prefix }) => ({
      id, label, url, aliases,
      ...(category === undefined ? {} : { category }),
      ...(typeof custom === "boolean" ? { custom } : {}),
      ...(typeof prefix === "boolean" ? { prefix } : {})
    })),
    hiddenDomains,
    layout, theme,
    maxRows: { flat: maxRows.flat, grouped: maxRows.grouped },
    showFilters,
    siteOrder: siteOrder.map(({ id, index }) => ({ id, index })),
    categories: categories.map(({ id, label, renamed }) => ({ id, label, ...(renamed === undefined ? {} : { renamed }) })),
    categoryOrderV2, removedCatIds, categoryOverrides, siteLabels, fixedLabels
  };
}
