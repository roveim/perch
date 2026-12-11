import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePinnedOrder, applyPinnedOrder, movePinnedSite } from "./pinned-order.mjs";

const rows = (...ids) => ids.map(id => ({ id }));
const ids = items => items.map(row => row.id);

test("one moved site keeps its slot while remaining sites rerank", () => {
  const natural = rows("a", "b", "c", "d");
  const saved = movePinnedSite(natural, natural, [], "d", "b");
  assert.deepEqual(saved, [{ id: "d", index: 1 }]);
  assert.deepEqual(ids(applyPinnedOrder(natural, saved)), ["a", "d", "b", "c"]);
  assert.deepEqual(ids(applyPinnedOrder(rows("c", "b", "a", "d"), saved)), ["c", "d", "b", "a"]);
});

test("legacy stored order is preserved", () => {
  const saved = normalizePinnedOrder(["c", "c", "b", "a"]);
  assert.deepEqual(ids(applyPinnedOrder(rows("a", "b", "c", "d"), saved)), ["c", "b", "a", "d"]);
  assert.deepEqual(ids(applyPinnedOrder(rows("d", "c"), ["a", "b", "c", "d"])), ["c", "d"]);
});

test("filtered drag uses the target's global slot", () => {
  const natural = rows("a", "b", "c", "d");
  assert.deepEqual(movePinnedSite(natural, rows("b", "d"), [], "d", "b"), [{ id: "d", index: 1 }]);
  assert.equal(movePinnedSite(natural, rows("a"), [], "a", "b"), null);
});

test("an unavailable pin does not block the layout and returns to its saved slot", () => {
  const saved = [{ id: "b", index: 1 }, { id: "c", index: 3 }];
  assert.deepEqual(ids(applyPinnedOrder(rows("a", "c"), saved)), ["a", "c"]);
  assert.deepEqual(ids(applyPinnedOrder(rows("d", "c", "a", "b"), saved)), ["d", "b", "a", "c"]);
});

test("a subsequent drag updates shifted pins without pinning others", () => {
  const natural = rows("a", "b", "c", "d");
  const saved = [{ id: "b", index: 1 }];
  const next = movePinnedSite(natural, natural, saved, "d", "a");
  assert.deepEqual(next, [{ id: "d", index: 0 }, { id: "b", index: 2 }]);
  assert.deepEqual(ids(applyPinnedOrder(natural, next)), ["d", "a", "b", "c"]);
});
