import { Deck, ElementDeck } from "./audio.js?v=8";
import { RandomRadio } from "./controller.js?v=8";

const button = document.getElementById("random");
const stopButton = document.getElementById("stop");
const infoButton = document.getElementById("info");
const stationLabel = document.getElementById("station");
const statusLabel = document.getElementById("status");

const params = new URLSearchParams(location.search);
const debugParam = params.get("debug");
// Debug is on by default now; ?debug=0 hides it, ?debug=names shows station IDs.
const debug = debugParam === null ? true : debugParam !== "0";
const debugNames = debugParam === "names";
// The native audio path is the default. ?hifi=1 brings back the Web Audio graph.
const useBasic = !params.has("hifi");

let context = null;
let radio = null;
let decks = [];
let currentStation = null;
let debugEl = null;

function hideStationName() {
  stationLabel.classList.remove("show");
  infoButton.setAttribute("aria-expanded", "false");
  infoButton.setAttribute("aria-label", "Show station name");
}

function toggleStationName() {
  if (stationLabel.classList.contains("show")) {
    hideStationName();
    return;
  }
  stationLabel.textContent = currentStation
    ? currentStation.name
    : "Nothing playing yet";
  stationLabel.classList.add("show");
  infoButton.setAttribute("aria-expanded", "true");
  infoButton.setAttribute("aria-label", "Hide station name");
}

infoButton.addEventListener("click", toggleStationName);

const ui = {
  station(station) {
    currentStation = station;
    stationLabel.textContent = station ? station.name : "";
    // A new station always hides the name again: the ? button is the only
    // way to reveal it.
    hideStationName();
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = station ? "playing" : "none";
    }
  },
  status(text) {
    statusLabel.textContent = text;
  },
  state(state) {
    button.dataset.state = state;
  },
};

function updateMediaSession() {
  // Deliberately generic: the station name must not leak into OS media UI.
  if (!("mediaSession" in navigator) || !("MediaMetadata" in window)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: "Silent Random Radio",
    artist: "One button radio",
    album: "Live internet radio",
  });
}

function start() {
  if (!radio) return;
  if (context && context.state !== "running") context.resume();
  radio.press().catch((error) => {
    console.error(error);
    statusLabel.textContent = "Audio error";
    button.dataset.state = "error";
  });
}

async function loadStations() {
  const response = await fetch("./stations.json", { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`stations.json: HTTP ${response.status}`);
  }
  const data = await response.json();
  const stations = Array.isArray(data.stations) ? data.stations : [];
  if (!stations.length) throw new Error("station list is empty");
  return stations;
}

function setupDebug() {
  if (!debug) return;
  debugEl = document.createElement("pre");
  debugEl.id = "debug";
  document.body.appendChild(debugEl);
  setInterval(() => {
    const lines = decks.map(
      (deck, index) => `${index ? "B" : "A"} ${deck.debugLine(debugNames)}`
    );
    lines.push(`status: ${statusLabel.textContent || "-"}`);
    lines.push(
      `mode: ${useBasic ? "basic (native)" : "hifi (web audio)"}` +
      (debugNames ? " + names" : "")
    );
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
    const stations = await loadStations();
    radio = new RandomRadio(stations, decks, ui);
    if (debug) window.__radio = { radio, decks, ui, context, useBasic };
    stationLabel.textContent = "";
    statusLabel.textContent = "Tap to start";
    updateMediaSession();
    button.disabled = false;
  } catch (error) {
    console.error(error);
    stationLabel.textContent = "Could not load stations";
    stationLabel.classList.add("show");
    statusLabel.textContent = String(error.message || error);
  }
}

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
