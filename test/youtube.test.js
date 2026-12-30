const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { parseBrowse, sapisidHash, browseHeaders, collectPages, withRetry, removeBody } = require("../youtube.js");
const fixture = require("./fixtures/browse-page.json");

test("parseBrowse reads items and continuation", () => {
  const { items, continuation } = parseBrowse(fixture, 100);
  assert.equal(continuation, "TOKEN_NEXT");
  assert.equal(items.length, 4);
  assert.deepEqual(items[0], {
    id: "vid00000001", setVideoId: null, index: 100, title: "Plain video", channel: "Channel A", seconds: 754, watchedPct: 0,
    infoText: "1.2M views • 3 years ago", playable: true,
  });
  assert.equal(items[1].title, "Half watched");
  assert.equal(items[1].watchedPct, 45);
  assert.equal(items[2].seconds, null);
  assert.equal(items[2].playable, false);
  assert.equal(items[2].channel, "");
  assert.equal(items[3].index, 103); // duplicate id kept as its own row
});

test("parseBrowse on last page has no continuation", () => {
  assert.deepEqual(parseBrowse({ contents: {} }, 0), { items: [], continuation: null, editable: false });
});

test("sapisidHash matches SHA-1 of '<ts> <sapisid> <origin>'", async () => {
  const want = createHash("sha1").update("1700000000 abc https://www.youtube.com").digest("hex");
  assert.equal(await sapisidHash("abc", "https://www.youtube.com", 1700000000), `1700000000_${want}`);
});

test("browseHeaders sends X-Goog-PageId only for a brand-account session", () => {
  assert.equal(browseHeaders("h", { SESSION_INDEX: 0 })["X-Goog-PageId"], undefined);
  const brand = browseHeaders("h", { SESSION_INDEX: 1, DELEGATED_SESSION_ID: "123" });
  assert.equal(brand["X-Goog-PageId"], "123");
  assert.equal(brand["X-Goog-AuthUser"], "1");
  assert.equal(brand.Authorization, "SAPISIDHASH h SAPISID1PHASH h SAPISID3PHASH h");
});

const page = (n, token) => ({ items: [{ playlistVideoRenderer: { videoId: `v${n}` } }], ...(token && { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token } } } }) });

test("parseBrowse ignores continuation tokens outside a continuationItemRenderer (sort menu)", () => {
  const json = { ...page(1, null), sortFilterSubMenuRenderer: { subMenuItems: [{ serviceEndpoint: { continuationCommand: { token: "SORT" } } }] } };
  assert.equal(parseBrowse(json, 0).continuation, null);
});

test("collectPages follows continuations until the last page", async () => {
  const sent = [];
  const { items, editable } = await collectPages(async (cont) => {
    sent.push(cont);
    return sent.length < 3 ? page(sent.length, `T${sent.length}`) : page(3, null);
  }, () => {});
  assert.deepEqual(sent, [null, "T1", "T2"]);
  assert.deepEqual(items.map(i => i.index), [0, 1, 2]);
  assert.equal(editable, false);
});

test("collectPages reports an editable playlist from the first page", async () => {
  const first = { playlistVideoListRenderer: { ...page(1, "T1"), isEditable: true } };
  const { editable } = await collectPages(async (cont) => (cont ? page(2, null) : first), () => {});
  assert.equal(editable, true);
});

test("withRetry retries network and server errors, not client errors", async () => {
  const http = (status) => Object.assign(new Error("http"), { status });
  const noSleep = async () => {};
  let calls = 0;
  assert.equal(await withRetry(async () => { if (++calls < 3) throw calls === 1 ? new TypeError("net") : http(503); return "ok"; }, [1, 1], noSleep), "ok");
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withRetry(async () => { calls++; throw http(403); }, [1, 1], noSleep), /http/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(withRetry(async () => { calls++; throw http(500); }, [1, 1], noSleep), /http/);
  assert.equal(calls, 3);
});

test("removeBody removes by playlist entry, or by video id when the entry id is missing", () => {
  assert.deepEqual(removeBody("WL", { id: "v1", setVideoId: "S1" }),
    { playlistId: "WL", actions: [{ action: "ACTION_REMOVE_VIDEO", setVideoId: "S1" }] });
  assert.deepEqual(removeBody("WL", { id: "v1", setVideoId: null }),
    { playlistId: "WL", actions: [{ action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID", removedVideoId: "v1" }] });
});

test("collectPages gives up instead of looping forever", async () => {
  let calls = 0;
  await assert.rejects(
    collectPages(async () => page(++calls, calls % 2 ? "A" : "B"), () => {}),
    /YouTube changed something/);
  assert.equal(calls, 60);
});

test("collectPages stops requesting once onProgress throws (user left the page)", async () => {
  let calls = 0;
  await assert.rejects(
    collectPages(async () => page(++calls, `T${calls}`), () => { throw new Error("stale"); }),
    /stale/);
  assert.equal(calls, 1);
});
