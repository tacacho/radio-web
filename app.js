import { createDecks } from "./audio.js?v=18";
import { RandomRadio } from "./controller.js?v=18";
import { resolveTheme } from "./themes.js?v=18";
import { openThemeMenu, closeThemeMenu } from "./themeMenu.js?v=18";
import { setupDebug } from "./debug.js?v=18";

const button = document.getElementById("random");
const stopButton = document.getElementById("stop");
const infoButton = document.getElementById("info");
const stationName = document.getElementById("station-name");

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
let taps = [];

function renderStationName() {
  // The box never collapses: it shows a placeholder unless the eye is on and
  // a station exists. Long names are truncated by CSS.
  const placeholder = "------";
  stationName.textContent =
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

function setupSixTaps() {
  document.addEventListener("click", (event) => {
    if (event.target.closest("button, a, #theme-menu")) return;
    const now = performance.now();
    taps = taps.filter((stamp) => now - stamp < TAP_WINDOW_MS);
    taps.push(now);
    if (taps.length >= TAPS_TO_OPEN) {
      taps = [];
      openThemeMenu(themes);
    }
  });
}

function setMediaSession() {
  // Deliberately generic: the station name must not leak into OS media UI.
  if (!("mediaSession" in navigator) || !("MediaMetadata" in window)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: "Silent Random Radio",
    artist: "Internet radio",
  });
}

async function setup() {
  button.disabled = true;
  stopButton.disabled = true;

  const elements = ["deck-a", "deck-b"].map((id) =>
    document.getElementById(id)
  );
  const built = createDecks(elements, { basic: useBasic });
  decks = built.decks;
  context = built.context;

  if (debug) {
    setupDebug({
      decks,
      useBasic,
      context,
      names: debugNames,
      getThemeTag: () => themeTag,
      getStationCount: () => (radio ? radio.stations.length : 0),
    });
  }

  try {
    const [stationData, themeData] = await Promise.all([
      loadJson("./stations.json"),
      loadJson("./themes.json").catch(() => ({ themes: {} })),
    ]);
    stations = Array.isArray(stationData.stations) ? stationData.stations : [];
    if (!stations.length) throw new Error("station list is empty");
    themes = themeData.themes || {};

    const resolved = resolveTheme(stations, themes, location.hash);
    themeTag = resolved.tag;
    radio = new RandomRadio(resolved.stations, decks, ui, { debug });
    if (debug) {
      window.__radio = { radio, decks, ui, context, useBasic, themes };
    }
    renderStationName();
    setMediaSession();
    button.disabled = false;
    stopButton.disabled = false;
  } catch (error) {
    console.error(error);
    button.dataset.state = "error";
  }
}

window.addEventListener("hashchange", () => {
  if (!radio) return;
  const resolved = resolveTheme(stations, themes, location.hash);
  themeTag = resolved.tag;
  radio.setStations(resolved.stations);
  closeThemeMenu();
});

infoButton.addEventListener("click", toggleStationName);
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

setupSixTaps();
setup();
