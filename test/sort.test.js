const test = require("node:test");
const assert = require("node:assert/strict");
const { timeLeft, status, SORT_KEYS, sortItems, filterItems } = require("../sort.js");

const mk = (overrides) => ({
  id: "x", index: 0, title: "", channel: "", seconds: 60, watchedPct: 0,
  infoText: "", playable: true, ...overrides,
});

test("timeLeft and status", () => {
  assert.equal(timeLeft(mk({ seconds: 600, watchedPct: 25 })), 450);
  assert.equal(timeLeft(mk({ seconds: null, watchedPct: 40 })), null);
  assert.equal(status(mk({ watchedPct: 50 })), 0);
  assert.equal(status(mk({ watchedPct: 0 })), 1);
  assert.equal(status(mk({ watchedPct: 90 })), 2);
});

test("sort by length both directions, nulls last, ties by index", () => {
  const items = [mk({ index: 0, seconds: 300 }), mk({ index: 1, seconds: null }), mk({ index: 2, seconds: 100 }), mk({ index: 3, seconds: 100 })];
  assert.deepEqual(sortItems(items, "length", false).map(i => i.index), [2, 3, 0, 1]);
  assert.deepEqual(sortItems(items, "length", true).map(i => i.index), [0, 2, 3, 1]);
});

test("sort by status groups", () => {
  const items = [mk({ index: 0, watchedPct: 95 }), mk({ index: 1, watchedPct: 0 }), mk({ index: 2, watchedPct: 30 })];
  assert.deepEqual(sortItems(items, "status", false).map(i => i.index), [2, 1, 0]);
});

test("sort by channel is case-insensitive", () => {
  const items = [mk({ index: 0, channel: "beta" }), mk({ index: 1, channel: "Alpha" })];
  assert.deepEqual(sortItems(items, "channel", false).map(i => i.index), [1, 0]);
});

test("every SORT_KEYS key sorts without throwing", () => {
  for (const { key } of SORT_KEYS) assert.equal(sortItems([mk({ index: 0 }), mk({ index: 1 })], key, false).length, 2);
});

test("shuffle uses the given random and does not mutate input", () => {
  const items = [mk({ index: 0 }), mk({ index: 1 }), mk({ index: 2 })];
  const out = sortItems(items, "shuffle", false, () => 0);
  assert.deepEqual(items.map(i => i.index), [0, 1, 2]);
  assert.equal(out.length, 3);
});

test("filters", () => {
  const items = [mk({ index: 0, seconds: 120, watchedPct: 95 }), mk({ index: 1, seconds: 600 }), mk({ index: 2, seconds: null })];
  assert.deepEqual(filterItems(items, { hideFinished: true, minMin: null, maxMin: null }).map(i => i.index), [1, 2]);
  assert.deepEqual(filterItems(items, { hideFinished: false, minMin: 5, maxMin: null }).map(i => i.index), [1]);
  assert.deepEqual(filterItems(items, { hideFinished: false, minMin: 20, maxMin: 5 }), []);
  const named = [mk({ index: 0, title: "Rust in 100 Seconds", channel: "Fireship" }), mk({ index: 1, title: "Sourdough basics", channel: "Bake Rust-ic" })];
  const q = (query) => filterItems(named, { hideFinished: false, minMin: null, maxMin: null, query }).map(i => i.index);
  assert.deepEqual(q("rust"), [0, 1]);
  assert.deepEqual(q("  FIRESHIP rust "), [0]);
  assert.deepEqual(q("nothing"), []);
  // content.js filters a cached shuffle, so order must survive filtering.
  assert.deepEqual(filterItems(items.slice().reverse(), { hideFinished: false, minMin: null, maxMin: null }).map(i => i.index), [2, 1, 0]);
});
