import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CATEGORIES, restoreCategories } from "./categories.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const locales = readdirSync(new URL("./_locales/", import.meta.url)).filter(x => !x.startsWith("."));
const messages = locale => JSON.parse(read(`_locales/${locale}/messages.json`));
const english = messages("en");
const args = s => s.match(/\$\d/g)?.sort() ?? [];

test("the store has one description for every supported locale", () => {
  assert.equal(locales.length, 27);
  assert.equal(JSON.parse(read("manifest.json")).default_locale, "en");
  for (const locale of locales) {
    const description = read(`store-listings/${locale}.txt`);
    assert.ok(description.includes("Perch") && description.length < 16000, locale);
  }
});

for (const locale of locales) {
  test(`${locale} has complete strings, valid substitutions and localized category defaults`, () => {
    const d = messages(locale);
    assert.deepEqual(Object.keys(d).sort(), Object.keys(english).sort());
    assert.equal(d.languageTag.message, locale.replace("_", "-"));
    if (locale === "zh_CN") assert.equal(d.extName.message, "Perch");
    else assert.ok(d.extName.message.startsWith("Perch - ") && d.extName.message.length <= 75);
    assert.ok(d.description.message.length <= 132);
    for (const [key, value] of Object.entries(d)) {
      assert.ok(value.message.trim(), key);
      assert.deepEqual(args(value.message), args(english[key].message), key);
      assert.doesNotMatch(value.message.replace(key.startsWith("d_") ? /\$[123]/g : /\$[12]/g, ""), /\$|\uFFFD|US\$|\u200b/u, key);
    }
    const defaults = d => CATEGORIES.map(id => ({id, label: d["cat_"+id].message, renamed: false}));
    const saved = defaults(d);
    saved[0] = {...saved[0], renamed:true, label:"Studio"};
    const restored = restoreCategories(saved, defaults(english), [], true);
    assert.equal(restored[0].label, "Studio");
    assert.deepEqual(restored.slice(1), defaults(english).slice(1));
    assert.equal(new Set(defaults(d).map(row=>row.label)).size,CATEGORIES.length);
  });
}
