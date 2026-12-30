// Pure sort/filter logic for playlist items. No DOM; loaded as a content script and by Node tests.

const FINISHED_PCT = 90;

function timeLeft(item) {
  return item.seconds == null ? null : item.seconds * (1 - item.watchedPct / 100);
}

function status(item) {
  if (item.watchedPct >= FINISHED_PCT) return 2;
  return item.watchedPct > 0 ? 0 : 1;
}

const SORT_KEYS = [
  { key: "added", label: "Date added" },
  { key: "length", label: "Length" },
  { key: "watched", label: "Watched %" },
  { key: "timeLeft", label: "Time left" },
  { key: "status", label: "Status" },
  { key: "channel", label: "Channel" },
  { key: "title", label: "Title" },
  { key: "shuffle", label: "Shuffle" },
];

const KEY_OF = {
  added: i => i.index,
  length: i => i.seconds,
  watched: i => i.watchedPct,
  timeLeft,
  status,
  channel: i => i.channel || null,
  title: i => i.title || null,
};

// One collator for all comparisons; localeCompare with options rebuilds one per call.
const COLLATOR = new Intl.Collator(undefined, { sensitivity: "base" });

function sortItems(items, key, desc, random = Math.random) {
  const out = items.slice();
  if (key === "shuffle") {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  const keyOf = KEY_OF[key];
  return out.sort((a, b) => {
    const va = keyOf(a), vb = keyOf(b);
    // Missing values go last in both directions.
    if (va == null || vb == null) return (va == null) - (vb == null) || a.index - b.index;
    const c = typeof va === "string" ? COLLATOR.compare(va, vb) : va - vb;
    return (desc ? -c : c) || a.index - b.index;
  });
}

// query: every word must appear in the title or the channel name, in any order and case.
function filterItems(items, { hideFinished, minMin, maxMin, query }) {
  const words = (query || "").toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(i => {
    if (hideFinished && i.watchedPct >= FINISHED_PCT) return false;
    if (words.length) {
      const hay = `${i.title} ${i.channel}`.toLowerCase();
      if (!words.every(w => hay.includes(w))) return false;
    }
    if (minMin == null && maxMin == null) return true;
    if (i.seconds == null) return false;
    return (minMin == null || i.seconds >= minMin * 60) && (maxMin == null || i.seconds <= maxMin * 60);
  });
}

if (typeof module !== "undefined") {
  module.exports = { FINISHED_PCT, timeLeft, status, SORT_KEYS, sortItems, filterItems };
}
