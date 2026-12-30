// Loads every item of a playlist from YouTube's InnerTube API, parses it into plain items, and removes items.

const ORIGIN = "https://www.youtube.com";
const CHANGED = "YouTube changed something, couldn't load";

const text = (t) => t?.simpleText ?? t?.runs?.map(r => r.text).join("") ?? "";

function toItem(r, index) {
  const info = text(r.videoInfo);
  const resume = r.thumbnailOverlays?.find(o => o.thumbnailOverlayResumePlaybackRenderer)
    ?.thumbnailOverlayResumePlaybackRenderer;
  return {
    id: r.videoId,
    setVideoId: r.setVideoId ?? null, // this entry in the playlist; the same video can be in it twice
    index,
    title: text(r.title),
    channel: r.shortBylineText?.runs?.[0]?.text ?? "",
    seconds: r.lengthSeconds == null ? null : Number(r.lengthSeconds),
    watchedPct: resume?.percentDurationWatched ?? 0,
    infoText: info,
    playable: r.isPlayable !== false,
  };
}

// Walks the whole response instead of fixed paths, since YouTube reshuffles the wrappers often.
function parseBrowse(json, startIndex) {
  const items = [];
  let continuation = null, editable = false;
  // Only a continuationItemRenderer holds the next page; the sort menu's tokens reload the same videos.
  (function walk(node, inNext) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(n => walk(n, inNext));
    for (const [k, v] of Object.entries(node)) {
      if (k === "playlistVideoRenderer") items.push(toItem(v, startIndex + items.length));
      else if (k === "continuationCommand") { if (inNext) continuation ??= v.token ?? null; }
      else if (k === "isEditable") editable ||= v === true;
      else walk(v, inNext || k === "continuationItemRenderer");
    }
  })(json, false);
  return { items, continuation, editable };
}

async function sapisidHash(sapisid, origin, ts) {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`${ts} ${sapisid} ${origin}`));
  return `${ts}_${[...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("")}`;
}

function cookie(name) {
  return document.cookie.split("; ").find(c => c.startsWith(name + "="))?.slice(name.length + 1) ?? null;
}

function browseHeaders(hash, cfg) {
  return {
    "Authorization": `SAPISIDHASH ${hash} SAPISID1PHASH ${hash} SAPISID3PHASH ${hash}`,
    "X-Origin": ORIGIN,
    "X-Goog-AuthUser": String(cfg.SESSION_INDEX ?? 0),
    // Brand-account sessions; without it YouTube answers for the main account's playlists.
    ...(cfg.DELEGATED_SESSION_ID && { "X-Goog-PageId": String(cfg.DELEGATED_SESSION_ID) }),
    "Content-Type": "application/json",
  };
}

// The signed-in session, read from the page. Plain copies only, so no page objects leak in.
function session() {
  const cfg = window.wrappedJSObject?.ytcfg?.data_;
  if (!cfg?.INNERTUBE_API_KEY || !cfg?.INNERTUBE_CONTEXT) throw new Error(CHANGED);
  const sapisid = cookie("SAPISID") || cookie("__Secure-3PAPISID");
  if (!sapisid) throw new Error("Sign in to YouTube");
  return {
    key: String(cfg.INNERTUBE_API_KEY),
    SESSION_INDEX: cfg.SESSION_INDEX,
    DELEGATED_SESSION_ID: cfg.DELEGATED_SESSION_ID,
    sapisid,
    context: JSON.parse(JSON.stringify(cfg.INNERTUBE_CONTEXT)),
  };
}

async function post(path, s, body) {
  const h = await sapisidHash(s.sapisid, ORIGIN, Math.floor(Date.now() / 1000));
  const init = {
    method: "POST", credentials: "include", headers: browseHeaders(h, s),
    body: JSON.stringify({ context: s.context, ...body }),
  };
  const url = `/youtubei/v1/${path}?key=${encodeURIComponent(s.key)}&prettyPrint=false`;
  // content.fetch sends the request as the page itself (same origin, page cookies) in Firefox.
  const res = typeof content !== "undefined" && content.fetch
    ? await content.fetch(url, typeof cloneInto === "function" ? cloneInto(init, window) : init)
    : await fetch(url, init);
  if (!res.ok) throw Object.assign(new Error(`YouTube answered HTTP ${res.status}`), { status: res.status });
  // Parse a string here so no page-compartment objects leak into the content script.
  return JSON.parse(await res.text());
}

// Tries again after network errors, HTTP 429 and 5xx; a long playlist is up to 50 requests in a row.
const RETRY_DELAYS = [1000, 3000];
async function withRetry(fn, delays = RETRY_DELAYS, sleep = (ms) => new Promise(r => setTimeout(r, ms))) {
  for (let n = 0; ; n++) {
    try {
      return await fn();
    } catch (err) {
      const transient = !err.status || err.status === 429 || err.status >= 500;
      if (!transient || n >= delays.length) throw err;
      await sleep(delays[n]);
    }
  }
}

// Resolves to {items, editable}; editable = the signed-in user may remove videos.
async function fetchPlaylist(listId, onProgress) {
  const s = session();
  return collectPages(
    (continuation) => withRetry(() => post("browse", s, continuation ? { continuation } : { browseId: "VL" + listId })),
    onProgress);
}

function removeBody(listId, item) {
  const action = item.setVideoId
    ? { action: "ACTION_REMOVE_VIDEO", setVideoId: item.setVideoId }
    : { action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID", removedVideoId: item.id };
  return { playlistId: listId, actions: [action] };
}

// Not retried: a request that got through but whose answer was lost must not be sent twice.
async function removeVideo(listId, item) {
  const json = await post("browse/edit_playlist", session(), removeBody(listId, item));
  if (json.status !== "STATUS_SUCCEEDED") throw new Error("YouTube refused to remove the video");
}

// Playlists cap at 5000 videos = 50 pages of 100; more pages means YouTube is looping on us.
const MAX_PAGES = 60;

// fetchPage(continuation | null) -> response JSON. Throwing from onProgress stops the loop.
async function collectPages(fetchPage, onProgress) {
  const items = [];
  let continuation = null, editable = false;
  for (let n = 0; n < MAX_PAGES; n++) {
    const json = await fetchPage(continuation);
    const page = parseBrowse(json, items.length);
    // Videos in the response that we could not parse mean a new renderer type, not an empty playlist.
    if (!page.items.length && (page.continuation || JSON.stringify(json).includes('"videoId"'))) throw new Error(CHANGED);
    items.push(...page.items);
    editable ||= page.editable;
    onProgress(items.length);
    if (!page.continuation) return { items, editable };
    continuation = page.continuation;
  }
  throw new Error(CHANGED);
}

if (typeof module !== "undefined") {
  module.exports = { parseBrowse, sapisidHash, browseHeaders, collectPages, withRetry, removeBody, fetchPlaylist };
}
