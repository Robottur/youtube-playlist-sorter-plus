// Panel and own sortable list on youtube.com/playlist pages. Uses globals from sort.js and youtube.js.

// YouTube keeps old pages in the DOM as hidden <ytd-browse>; only the visible one is ours.
const YT_LIST = "ytd-browse:not([hidden]) ytd-playlist-video-list-renderer";

let loadToken = 0;
let ui = null; // {listId, observer, nodes: Element[], ytList}

// Remembered between pages (browser.storage.local). The search text is not kept.
const RM_LABEL = "✕ Remove", RM_CONFIRM = "Click again to remove";
const prefs = { on: false, sort: "added", desc: false, hideFinished: false, min: "", max: "" };
function savePrefs(patch) {
  Object.assign(prefs, patch);
  browser.storage.local.set({ prefs }).catch(() => {});
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function fmtTime(s) {
  if (s == null) return "–";
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

// "3 h 05 min" of watch time.
function fmtLeft(s) {
  const m = Math.round(s / 60), h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}

function route() {
  const listId = location.pathname === "/playlist" && new URLSearchParams(location.search).get("list");
  if (listId) mount(listId);
  else unmount();
}

function unmount() {
  loadToken++;
  if (!ui) return;
  ui.observer?.disconnect();
  ui.nodes?.forEach(n => n.remove());
  ui.ytList?.classList.remove("ypls-hidden");
  ui = null;
}

function mount(listId) {
  // Same playlist again: keep the panel, unless YouTube re-rendered the page and dropped it.
  if (ui?.listId === listId && ui.nodes?.[0].isConnected !== false) return;
  unmount();
  const token = loadToken;
  ui = { listId };
  const found = document.querySelector(YT_LIST);
  if (found) return build(token, listId, found);
  ui.observer = new MutationObserver(() => {
    const ytList = document.querySelector(YT_LIST);
    if (!ytList) return;
    ui.observer.disconnect();
    build(token, listId, ytList);
  });
  ui.observer.observe(document.body, { childList: true, subtree: true });
  // Missing/private playlists never render the list; stop watching every DOM change.
  const { observer } = ui;
  setTimeout(() => observer.disconnect(), 20000);
}

function makeRow(item, listId, editable) {
  const href = `/watch?v=${encodeURIComponent(item.id)}&list=${encodeURIComponent(listId)}`;
  const li = el("li", item.playable ? "ypls-row" : "ypls-row ypls-dim");

  const thumb = el("a", "ypls-thumb");
  thumb.href = href;
  const img = el("img");
  img.loading = "lazy";
  img.alt = "";
  img.src = `https://i.ytimg.com/vi/${encodeURIComponent(item.id)}/mqdefault.jpg`;
  const bar = el("span", "ypls-bar");
  const fill = el("span");
  fill.style.width = `${item.watchedPct}%`;
  bar.append(fill);
  thumb.append(img, el("span", "ypls-len", fmtTime(item.seconds)), bar);

  const meta = el("div", "ypls-meta");
  const title = el("a", "ypls-title", item.title);
  title.href = href;
  const sub = [item.channel, item.infoText, item.watchedPct ? `${item.watchedPct}% watched` : ""].filter(Boolean).join(" · ");
  meta.append(title, el("div", "ypls-sub", sub));

  li.append(thumb, meta);
  if (editable) {
    const rm = el("button", "ypls-btn ypls-rm", RM_LABEL);
    rm.type = "button";
    rm.title = "Remove from playlist";
    rm.setAttribute("aria-label", `Remove "${item.title}" from playlist`);
    rm.dataset.index = item.index;
    li.append(rm);
  }
  return li;
}

function build(token, listId, ytList) {
  const panel = el("div", "ypls-panel");
  const btn = (text, cls = "ypls-btn") => {
    const b = el("button", cls, text);
    b.type = "button";
    return b;
  };
  const sortSel = el("select");
  for (const { key, label } of SORT_KEYS) sortSel.append(new Option(label, key));
  const dirBtn = btn("");
  dirBtn.title = "Ascending / descending (re-shuffles when sorting by Shuffle)";
  const search = el("input", "ypls-search");
  search.type = "search";
  search.placeholder = "Search title or channel";
  search.setAttribute("aria-label", "Search title or channel");
  const hide = el("input");
  hide.type = "checkbox";
  const num = (ph) => {
    const i = el("input", "ypls-num");
    i.type = "number";
    i.min = "0";
    i.placeholder = ph;
    i.setAttribute("aria-label", `${ph} length in minutes`);
    return i;
  };
  const minIn = num("min"), maxIn = num("max");
  const toggleBtn = btn("");
  const statusEl = el("span", "ypls-status");
  statusEl.setAttribute("role", "status");
  const retryBtn = btn("Retry");
  retryBtn.hidden = true;
  const purgeBtn = btn("");
  purgeBtn.hidden = true;

  const sortLabel = el("label", null, "Sort ");
  sortLabel.append(sortSel);
  const hideLabel = el("label");
  hideLabel.append(hide, " Hide finished");
  const lenLabel = el("label", null, "Length ");
  lenLabel.append(minIn, "–", maxIn, " min");
  const controls = el("div", "ypls-controls");
  controls.append(sortLabel, dirBtn, search, hideLabel, lenLabel, purgeBtn, statusEl, retryBtn);
  panel.append(toggleBtn, controls);

  const list = el("ol", "ypls-list");
  ytList.before(panel, list);
  Object.assign(ui, { nodes: [panel, list], ytList });

  // items: null until the playlist has loaded.
  // shuffled: kept between renders so filter edits don't reshuffle; cleared to reshuffle.
  let items = null, rows = new Map(), shuffled = null, started = false, on = false, editable = false;
  let desc = prefs.desc;
  if (SORT_KEYS.some(k => k.key === prefs.sort)) sortSel.value = prefs.sort;
  hide.checked = prefs.hideFinished;
  minIn.value = prefs.min;
  maxIn.value = prefs.max;
  function showDir() {
    dirBtn.textContent = desc ? "↓" : "↑";
    dirBtn.setAttribute("aria-label", desc ? "Descending" : "Ascending");
  }
  showDir();

  const minutes = (i) => (i.value === "" ? null : Number(i.value));
  const finished = () => items.filter(i => i.watchedPct >= FINISHED_PCT);
  function render() {
    if (!items) return;
    const filter = { hideFinished: hide.checked, minMin: minutes(minIn), maxMin: minutes(maxIn), query: search.value };
    const key = sortSel.value;
    if (key === "shuffle") shuffled ??= sortItems(items, key, false);
    const shown = key === "shuffle" ? filterItems(shuffled, filter) : sortItems(filterItems(items, filter), key, desc);
    list.replaceChildren(...shown.map(i => rows.get(i.index)));
    const left = shown.reduce((sum, i) => sum + (timeLeft(i) ?? 0), 0);
    statusEl.textContent = items.length
      ? `${items.length} loaded · ${shown.length} shown · ${fmtLeft(left)} left`
      : "0 videos";
    if (!purgeBtn.disabled) {
      const n = editable ? finished().length : 0;
      purgeBtn.hidden = !n;
      purgeBtn.textContent = `Remove finished (${n})`;
    }
  }

  sortSel.addEventListener("change", () => {
    shuffled = null;
    savePrefs({ sort: sortSel.value });
    render();
  });
  search.addEventListener("input", render);
  hide.addEventListener("change", () => {
    savePrefs({ hideFinished: hide.checked });
    render();
  });
  for (const i of [minIn, maxIn]) {
    i.addEventListener("input", () => {
      savePrefs({ min: minIn.value, max: maxIn.value });
      render();
    });
  }
  dirBtn.addEventListener("click", () => {
    desc = !desc;
    shuffled = null;
    savePrefs({ desc });
    showDir();
    render();
  });

  function load() {
    retryBtn.hidden = true;
    statusEl.textContent = "Loading… 0";
    fetchPlaylist(listId, (n) => {
      // Throwing stops the request loop once the user has left this playlist.
      if (token !== loadToken) throw new Error("stale");
      statusEl.textContent = `Loading… ${n}`;
    }).then((loaded) => {
      if (token !== loadToken) return;
      items = loaded.items;
      editable = loaded.editable;
      rows = new Map(items.map(i => [i.index, makeRow(i, listId, editable)]));
      render();
    }).catch((err) => {
      if (token !== loadToken) return;
      statusEl.textContent = err.message;
      retryBtn.hidden = false;
    });
  }

  // Removes on YouTube first, then from our list. Resolves to false when YouTube said no.
  async function removeItem(item) {
    try {
      await removeVideo(listId, item);
    } catch (err) {
      if (token === loadToken) statusEl.textContent = `Couldn't remove "${item.title}": ${err.message}`;
      return false;
    }
    items = items.filter(i => i !== item);
    shuffled = shuffled?.filter(i => i !== item) ?? null;
    rows.get(item.index)?.remove();
    rows.delete(item.index);
    return true;
  }

  // Row buttons: the first click arms ("Click again to remove"), the second one removes. Moving away disarms.
  list.addEventListener("click", async (e) => {
    const rm = e.target.closest?.(".ypls-rm");
    if (!rm) return;
    const disarm = () => {
      rm.classList.remove("ypls-armed");
      rm.textContent = RM_LABEL;
    };
    if (!rm.classList.contains("ypls-armed")) {
      rm.classList.add("ypls-armed");
      rm.textContent = RM_CONFIRM;
      rm.addEventListener("mouseleave", disarm, { once: true });
      rm.addEventListener("blur", disarm, { once: true });
      return;
    }
    const item = items.find(i => i.index === Number(rm.dataset.index));
    if (!item) return;
    rm.disabled = true;
    const ok = await removeItem(item);
    if (token !== loadToken) return;
    if (ok) return render();
    rm.disabled = false;
    disarm();
  });

  purgeBtn.addEventListener("click", async () => {
    const targets = finished();
    if (!confirm(`Remove ${targets.length} finished videos from this playlist on YouTube? This cannot be undone.`)) return;
    purgeBtn.disabled = true;
    let done = 0, failed = false;
    for (const item of targets) {
      purgeBtn.textContent = `Removing… ${done}/${targets.length}`;
      // Stop at the first refusal instead of hammering YouTube with requests that will fail too.
      if (token !== loadToken || !(await removeItem(item))) {
        failed = true;
        break;
      }
      done++;
    }
    if (token !== loadToken) return;
    const error = failed ? statusEl.textContent : "";
    purgeBtn.disabled = false;
    render();
    if (error) statusEl.textContent = `Removed ${done} of ${targets.length}. ${error}`;
  });

  // Off unless the user left it on last time: YouTube's own list stays, and nothing is requested.
  function setOn(v) {
    on = v;
    controls.classList.toggle("ypls-hidden", !on);
    list.classList.toggle("ypls-hidden", !on);
    ytList.classList.toggle("ypls-hidden", on);
    toggleBtn.textContent = on ? "Show YouTube's list" : "Sort this playlist";
    if (on && !started) {
      started = true;
      load();
    }
  }
  toggleBtn.addEventListener("click", () => {
    setOn(!on);
    savePrefs({ on });
  });
  retryBtn.addEventListener("click", load);
  setOn(prefs.on);
}

// Read the saved settings once, then start; route() looks at the current URL, so no navigation is missed.
browser.storage.local.get("prefs").then(s => Object.assign(prefs, s.prefs), () => {}).then(() => {
  document.addEventListener("yt-navigate-finish", route);
  route();
});
