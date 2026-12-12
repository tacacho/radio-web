import { Deck, ElementDeck } from "./audio.js?v=17";
import { RandomRadio } from "./controller.js?v=17";

const button = document.getElementById("random");
const stopButton = document.getElementById("stop");
const infoButton = document.getElementById("info");
const stationLabel = document.getElementById("station");

const params = new URLSearchParams(location.search);
// Debug is opt-in: the normal page is icon-only.
const debug = params.has("debug");
const debugNames = params.get("debug") === "names";
// The native audio path is the default. ?hifi=1 brings back the Web Audio graph.
const useBasic = !params.has("hifi");

const TAP_WINDOW_MS = 2000;
const TAPS_TO_OPEN = 6;

let context = null;
let radio = null;
let decks = [];
let stations = [];
let themes = {};
let themeTag = null;
let currentStation = null;
let revealStation = false;
let debugEl = null;
let taps = [];

function normaliseTag(hash) {
  return decodeURIComponent(hash.replace(/^#/, "")).trim().toLowerCase();
}

function defaultPool() {
  return stations.filter((station) => !station.hidden);
}

function resolveTheme() {
  const tag = normaliseTag(location.hash);
  if (!tag || tag === "all") return { tag: tag || null, stations: defaultPool() };
  const theme = themes[tag];
  if (!theme || !Array.isArray(theme.stations)) {
    return { tag: null, stations: defaultPool() };
  }
  const ids = new Set(theme.stations);
  const pool = stations.filter((station) => ids.has(station.id));
  if (!pool.length) return { tag: null, stations: defaultPool() };
  return { tag, stations: pool };
}

function renderStationName() {
  // The box never collapses: it shows a placeholder unless the eye is on and
  // a station exists. Long names are truncated by CSS.
  const placeholder = "------";
  stationLabel.textContent =
    revealStation && currentStation ? currentStation.name : placeholder;
  infoButton.dataset.visible = String(revealStation);
  infoButton.setAttribute("aria-expanded", String(revealStation));
  infoButton.setAttribute("aria-pressed", String(revealStation));
  infoButton.setAttribute(
    "aria-label",
    revealStation ? "Hide station name" : "Show station name"
  );
}

function toggleStationName() {
  revealStation = !revealStation;
  renderStationName();
}

infoButton.addEventListener("click", toggleStationName);

const ui = {
  station(station) {
    currentStation = station;
    // If the eye is on, the new station stays visible; if it is off, the
    // name never appears.
    renderStationName();
  },
  state(state) {
    button.dataset.state = state;
  },
};

function start() {
  if (!radio) return;
  if (context && context.state !== "running") context.resume();
  radio.press().catch((error) => {
    console.error(error);
    button.dataset.state = "error";
  });
}

async function loadJson(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}`);
  }
  return response.json();
}

// Hidden theme menu: six quick taps on the background.
function openThemeMenu() {
  let menu = document.getElementById("theme-menu");
  if (menu) {
    menu.hidden = false;
    return;
  }

  menu = document.createElement("div");
  menu.id = "theme-menu";
  menu.className = "theme-menu";

  const list = document.createElement("div");
  list.className = "theme-list";

  const tags = ["all", ...Object.keys(themes)];
  for (const tag of tags) {
    const link = document.createElement("a");
    link.className = "chunky theme-link";
    link.href = `#${encodeURIComponent(tag)}`;
    link.textContent = `#${tag}`;
    list.appendChild(link);
  }

  const close = document.createElement("button");
  close.className = "chunky theme-close";
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.innerHTML = "<span>×</span>";
  close.addEventListener("click", () => {
    menu.hidden = true;
  });

  menu.append(list, close);
  document.body.appendChild(menu);
}

document.addEventListener("click", (event) => {
  if (event.target.closest("button, a, #theme-menu")) return;
  const now = performance.now();
  taps = taps.filter((stamp) => now - stamp < TAP_WINDOW_MS);
  taps.push(now);
  if (taps.length >= TAPS_TO_OPEN) {
    taps = [];
    openThemeMenu();
  }
});

function setupDebug() {
  if (!debug) return;
  debugEl = document.createElement("pre");
  debugEl.id = "debug";
  document.body.appendChild(debugEl);
  setInterval(() => {
    const lines = decks.map(
      (deck, index) => `${index ? "B" : "A"} ${deck.debugLine(debugNames)}`
    );
    lines.push(
      `mode: ${useBasic ? "basic" : "hifi"}` + (debugNames ? " + names" : "")
    );
    lines.push(`theme: ${themeTag || "all"} (${radio ? radio.stations.length : 0})`);
    if (context) {
      lines.push(
        `ctx: ${context.state} ${context.sampleRate}Hz ` +
        `base=${(context.baseLatency || 0).toFixed(3)}s ` +
        `out=${(context.outputLatency || 0).toFixed(3)}s`
      );
    }
    const conn = navigator.connection || {};
    lines.push(
      `net: ${navigator.onLine ? "online" : "offline"} ` +
      `${conn.effectiveType || "?"} ${conn.downlink || "?"}Mb/s ` +
      `dpr=${window.devicePixelRatio || 1}`
    );
    debugEl.textContent = lines.join("\n");
  }, 250);
}

async function setup() {
  button.disabled = true;
  stopButton.disabled = true;

  const ids = ["deck-a", "deck-b"];
  if (useBasic) {
    decks = ids.map((id) => new ElementDeck(document.getElementById(id)));
  } else {
    context = new AudioContext({ latencyHint: "playback" });
    const master = context.createGain();
    master.gain.value = 0.8;

    // Master limiter: during a crossfade two full-scale streams sum, so the
    // output would otherwise clip and sound crunchy on phones.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.2;
    master.connect(limiter);
    limiter.connect(context.destination);

    decks = ids.map(
      (id) => new Deck(document.getElementById(id), context, master)
    );
  }
  setupDebug();

  try {
    const [stationData, themeData] = await Promise.all([
      loadJson("./stations.json"),
      loadJson("./themes.json").catch(() => ({ themes: {} })),
    ]);
    stations = Array.isArray(stationData.stations) ? stationData.stations : [];
    if (!stations.length) throw new Error("station list is empty");
    themes = themeData.themes || {};

    const resolved = resolveTheme();
    themeTag = resolved.tag;
    radio = new RandomRadio(resolved.stations, decks, ui);
    if (debug) {
      window.__radio = { radio, decks, ui, context, useBasic, themes };
    }
    renderStationName();
    button.disabled = false;
    stopButton.disabled = false;
  } catch (error) {
    console.error(error);
    button.dataset.state = "error";
  }
}

window.addEventListener("hashchange", () => {
  if (!radio) return;
  const resolved = resolveTheme();
  themeTag = resolved.tag;
  radio.setStations(resolved.stations);
  const menu = document.getElementById("theme-menu");
  if (menu) menu.hidden = true;
});

button.addEventListener("click", start);
stopButton.addEventListener("click", () => {
  if (radio) radio.stop();
});

if ("mediaSession" in navigator) {
  try {
    navigator.mediaSession.setActionHandler("nexttrack", start);
  } catch (error) {
    console.warn("nexttrack action not supported", error);
  }
}

setup();
