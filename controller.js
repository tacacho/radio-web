// Silent random station switching.
//
// Picks a random station, keeps the old one playing at full level until the
// new stream is confirmed live, then runs a short equal-power crossfade.
// Failed candidates are retried in endless sweeps. No speech, no static.

import {
  ATTEMPTS,
  READY_TIMEOUT_MS,
  XFADE_SECONDS,
  FADE_IN_SECONDS,
  PRESS_DEBOUNCE_MS,
} from "./config.js?v=18";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function shuffle(items) {
  const list = items.slice();
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export class RandomRadio {
  constructor(stations, decks, ui, options = {}) {
    this.stations = stations;
    this.decks = decks;
    this.ui = ui;
    this.debug = Boolean(options.debug);
    this.active = 0; // index of the deck holding the committed station
    this.current = null;
    this.resumeStation = null; // remembered across STOP
    this.generation = 0;
    this._lastPress = 0;
    this._abort = null;
  }

  log(...args) {
    if (this.debug) console.info("[radio]", ...args);
  }

  setStations(stations) {
    this.stations = stations;
    // A remembered station from another theme must not leak into this one.
    if (this.resumeStation &&
        !stations.some((station) => station.id === this.resumeStation.id)) {
      this.resumeStation = null;
    }
  }

  stale(gen) {
    return gen !== this.generation;
  }

  pool() {
    let pool = this.stations.filter(
      (station) => !this.current || station.id !== this.current.id
    );
    // A theme with a single station should replay it, not fail.
    if (!pool.length) pool = this.stations.slice();
    return pool;
  }

  async tryCandidate(deck, station, signal) {
    deck.load(station);
    let playError = null;
    deck.play().catch((error) => {
      playError = error;
    });
    const ready = await deck.waitUntilReady(READY_TIMEOUT_MS, signal);
    if (ready) return "ready";
    if (playError && playError.name === "NotAllowedError") return "blocked";
    return "failed";
  }

  async commit(active, idle, station, gen) {
    if (this.current) {
      active.crossfadeTo(idle, XFADE_SECONDS);
      await sleep(XFADE_SECONDS * 1000 + 100);
    } else {
      idle.fadeIn(FADE_IN_SECONDS);
      await sleep(FADE_IN_SECONDS * 1000 + 100);
    }
    if (this.stale(gen)) return false;

    active.stop();
    this.active = 1 - this.active;
    this.current = station;
    this.resumeStation = null;
    this.ui.station(station);
    this.ui.state("playing");
    this.log("playing", station.id);
    return true;
  }

  async press() {
    const now = performance.now();
    if (now - this._lastPress < PRESS_DEBOUNCE_MS) return;
    this._lastPress = now;
    if (this._abort) this._abort.abort();

    const gen = (this.generation += 1);
    const active = this.decks[this.active];
    const idle = this.decks[1 - this.active];

    // A press during a crossfade cancels it: bring the old station back to
    // full level and drop the half-faded candidate.
    active.restoreGain();
    idle.stop();

    const pool = this.pool();
    if (!pool.length) {
      this.ui.state("error");
      console.warn("[radio] no stations available");
      return;
    }

    this.ui.state("tuning");

    let preferred = this.resumeStation &&
      this.stations.some((station) => station.id === this.resumeStation.id)
      ? this.resumeStation
      : null;
    let round = 0;

    try {
      while (!this.stale(gen)) {
        let list = shuffle(pool).slice(0, ATTEMPTS);
        if (preferred) {
          // After STOP, the next press replays the station that was playing.
          list = [preferred, ...list.filter((s) => s.id !== preferred.id)]
            .slice(0, ATTEMPTS);
          preferred = null;
        }

        for (const station of list) {
          if (this.stale(gen)) return;
          const abort = new AbortController();
          this._abort = abort;
          const result = await this.tryCandidate(idle, station, abort.signal);
          if (this.stale(gen)) return;

          if (result === "ready") {
            await this.commit(active, idle, station, gen);
            return;
          }
          if (result === "blocked") {
            this.ui.state("error");
            console.warn("[radio] playback blocked; tap again");
            idle.stop();
            return;
          }
          idle.stop();
        }

        round += 1;
        // Short backoff between full sweeps; capped so it keeps trying.
        await sleep(Math.min(2000 * round, 10000));
      }
    } catch (error) {
      // Never leave the UI stuck in the tuning colour if an audio call throws.
      console.error("[radio] switch failed", error);
      this.ui.state("error");
    }
  }

  stop() {
    this.generation += 1;
    if (this._abort) this._abort.abort();
    for (const deck of this.decks) deck.stop();
    // Remember what was on so the next press can resume it.
    if (this.current) this.resumeStation = this.current;
    this.current = null;
    this.active = 0;
    this.ui.station(null);
    this.ui.state("idle");
    this.log("stopped");
  }
}
