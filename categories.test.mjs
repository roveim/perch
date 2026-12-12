import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATEGORIES, categoryFor, currentCategory, restoreCategories } from "./categories.mjs";

function defaults(locale) {
  const messages = JSON.parse(readFileSync(new URL(`./_locales/${locale}/messages.json`, import.meta.url)));
  return CATEGORIES.map(id => ({ id, label: messages["cat_" + id].message, renamed: false }));
}

test("old defaults follow the UI language and merge video into media", () => {
  const old = [...defaults("zh_CN").map(({ id, label }) => ({ id, label })).reverse(), { id: "video", label: "影音" }];
  const rows = restoreCategories(old, defaults("en"), [], false);
  assert.deepEqual(rows.map(c => c.label), "AI Work Media Tools Design Dev Search Learn Shop Other".split(" "));
  assert.deepEqual(restoreCategories(rows.reverse(), defaults("zh_TW"), [], true), defaults("zh_TW").reverse());
});

test("respect custom names, removed categories and subsequent reordering", () => {
  const saved = [{id:"work", label:"Projects"}, {id:"custom", label:"媒体"}, {id:"ai", label:"AI"}];
  const rows = restoreCategories(saved, defaults("en"), ["shop"], true);
  assert.deepEqual(rows.slice(0, 3).map(c => c.label), ["Projects", "媒体", "AI"]);
  assert.ok(!rows.some(c => c.id === "shop"));
});

test("automatic and manually assigned video sites migrate to media", () => {
  assert.equal(currentCategory("video"), "media");
  for (const host of ["youtube.com", "bilibili.com", "spotify.com", "weibo.com"]) {
    assert.equal(categoryFor("https://" + host), "media");
  }
  assert.equal(categoryFor("https://google.com"), "search");
  assert.equal(categoryFor("https://dropbox.com"), "tool");
});
