import { Deck } from "./audio.js?v=4";
import { RandomRadio } from "./controller.js?v=4";

const button = document.getElementById("random");
const infoButton = document.getElementById("info");
const stationLabel = document.getElementById("station");
const statusLabel = document.getElementById("status");
const debug = new URLSearchParams(location.search).has("debug");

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
    stationLabel.textContent = station.name;
    // A new station always hides the name again: the ? button is the only
    // way to reveal it.
    hideStationName();
  },
  status(text) {
    statusLabel.textContent = text;
  },
  playing(on) {
    button.classList.toggle("is-playing", on);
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
  if (context.state !== "running") context.resume();
  radio.press().catch((error) => {
    console.error(error);
    statusLabel.textContent = "Audio error";
    button.classList.remove("is-playing");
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
      (deck, index) => `${index ? "B" : "A"} ${deck.debugLine()}`
    );
    lines.push(`status: ${statusLabel.textContent || "-"}`);
    debugEl.textContent = lines.join("\n");
  }, 250);
}

async function setup() {
  button.disabled = true;

  context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0.9;
  master.connect(context.destination);

  decks = ["deck-a", "deck-b"].map(
    (id) => new Deck(document.getElementById(id), context, master)
  );
  setupDebug();

  try {
    const stations = await loadStations();
    radio = new RandomRadio(stations, decks, ui);
    if (debug) window.__radio = { radio, decks, context, ui };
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

if ("mediaSession" in navigator) {
  try {
    navigator.mediaSession.setActionHandler("nexttrack", start);
  } catch (error) {
    console.warn("nexttrack action not supported", error);
  }
}

setup();
