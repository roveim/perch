import { safeURL } from "./ranking.mjs";
import { intervals } from "./clock.mjs";

export const backupSchemaVersion = 2;

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.trim().length > 0;
const listOf = (value, check) => Array.isArray(value) && value.every(check);
const pairs = value => listOf(value, pair => Array.isArray(pair) && pair.length === 2 && pair.every(text));
const rowCount = value => Number.isInteger(value) && value >= 0 && value <= 6;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const hourPattern = /^(?:[0-9]|1[0-9]|2[0-3])$/;

function readActivity(raw) {
  if (raw === undefined || raw === null) return null;
  if (!record(raw)) throw new Error("Invalid Perch activity backup");
  const { settings, days } = raw;
  if (!record(settings) || !record(days)) throw new Error("Invalid Perch activity backup");
  const { seconds, blocked, since } = settings;
  if (!intervals.includes(seconds) || !listOf(blocked, text)
    || !(since === null || since === undefined || (typeof since === "string" && datePattern.test(since)))) {
    throw new Error("Invalid Perch activity settings");
  }
  const cleanDays = {};
  const entries = Object.entries(days);
  if (entries.length > 400) throw new Error("Too many activity days in backup");
  for (const [date, hosts] of entries) {
    if (!datePattern.test(date) || !record(hosts)) throw new Error("Invalid activity day entry");
    const cleanHosts = {};
    for (const [host, hours] of Object.entries(hosts)) {
      if (!text(host) || !record(hours)) throw new Error("Invalid activity host entry");
      const cleanHours = {};
      for (const [hour, pair] of Object.entries(hours)) {
        if (!hourPattern.test(hour) || !Array.isArray(pair) || pair.length !== 2) {
          throw new Error("Invalid activity hour entry");
        }
        const [ms, n] = pair;
        if (!Number.isFinite(ms) || ms < 0 || ms > 3600000 || !Number.isInteger(n) || n < 0) {
          throw new Error("Invalid activity counters");
        }
        if (ms > 0 || n > 0) cleanHours[hour] = [Math.round(ms), n];
      }
      if (Object.keys(cleanHours).length) cleanHosts[host.trim().toLowerCase()] = cleanHours;
    }
    if (Object.keys(cleanHosts).length) cleanDays[date] = cleanHosts;
  }
  return {
    settings: {
      seconds,
      blocked: [...new Set(blocked.map(h => h.trim().toLowerCase()))].slice(0, 500),
      since: since || null
    },
    days: cleanDays
  };
}

export function readBackup(value) {
  if (!record(value) || value.app !== "Perch" || ![1, 2].includes(value.schemaVersion)) {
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

  const activity = value.schemaVersion >= 2 ? readActivity(value.activity) : null;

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
    categoryOrderV2, removedCatIds, categoryOverrides, siteLabels, fixedLabels,
    ...(activity ? { activity } : {})
  };
}
