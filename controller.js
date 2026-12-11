// Silent random station switching.
//
// Mirrors the Pi's Backspace action: pick a random music station, keep the old
// one playing at full level until the new stream is confirmed live, then run a
// long equal-power crossfade. Retry up to three candidates; if all fail, keep
// the old station. No speech, no static.

const ATTEMPTS = 3;
const READY_TIMEOUT_MS = 6000;
const XFADE_SECONDS = 2.5;
const FADE_IN_SECONDS = 2.0;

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
  constructor(stations, decks, ui) {
    this.stations = stations;
    this.decks = decks;
    this.ui = ui;
    this.active = 0; // index of the deck holding the committed station
    this.current = null;
    this.generation = 0;
    this.starting = false;
  }

  candidates(count) {
    const pool = this.stations.filter(
      (station) => !this.current || station.id !== this.current.id
    );
    return shuffle(pool).slice(0, count);
  }

  async press() {
    if (this.starting) return;

    const first = this.current === null;
    if (first) this.starting = true;
    const gen = (this.generation += 1);

    const active = this.decks[this.active];
    const idle = this.decks[1 - this.active];

    // A press during a crossfade cancels it: bring the old station back to
    // full level and drop the half-faded candidate.
    active.restoreGain();
    idle.stop();

    const pool = this.stations.filter(
      (station) => !this.current || station.id !== this.current.id
    );
    if (!pool.length) {
      this.starting = false;
      this.ui.state("error");
      this.ui.status("No other stations available");
      return;
    }

    this.ui.status("");
    this.ui.state("tuning");

    try {
      // Keep trying until a new station actually plays. The current station
      // stays audible the whole time.
      let round = 0;
      while (gen === this.generation) {
        const list = shuffle(pool).slice(0, ATTEMPTS);

        for (const station of list) {
          if (gen !== this.generation) return;

          idle.load(station);

          let playError = null;
          idle.play().catch((error) => {
            playError = error;
          });
          const ready = await idle.waitUntilReady(READY_TIMEOUT_MS);

          if (gen !== this.generation) return;
          if (!ready) {
            if (playError && playError.name === "NotAllowedError") {
              // Retrying cannot help until the user interacts again.
              this.ui.state("error");
              this.ui.status("Tap the button again to allow audio");
              this.starting = false;
              idle.stop();
              return;
            }
            idle.stop();
            continue;
          }

          if (this.current) {
            active.crossfadeTo(idle, XFADE_SECONDS);
            await sleep(XFADE_SECONDS * 1000 + 100);
            if (gen !== this.generation) return;
          } else {
            idle.fadeIn(FADE_IN_SECONDS);
            await sleep(FADE_IN_SECONDS * 1000 + 100);
            if (gen !== this.generation) return;
          }

          active.stop();
          this.active = 1 - this.active;
          this.current = station;
          this.starting = false;
          this.ui.station(station);
          this.ui.status("");
          this.ui.state("playing");
          console.info("[radio] playing", station.id);
          return;
        }

        round += 1;
        // Short backoff between full sweeps; capped so it keeps trying.
        await sleep(Math.min(2000 * round, 10000));
      }
    } catch (error) {
      // Never leave the UI stuck in the tuning colour if an audio call throws.
      console.error("[radio] switch failed", error);
      this.starting = false;
      this.ui.state("error");
      this.ui.status("Audio error");
      return;
    }
  }

  stop() {
    this.generation += 1;
    this.starting = false;
    for (const deck of this.decks) deck.stop();
    this.current = null;
    this.active = 0;
    this.ui.station(null);
    this.ui.state("idle");
    this.ui.status("");
    console.info("[radio] stopped");
  }
}

export { ATTEMPTS, READY_TIMEOUT_MS, XFADE_SECONDS, FADE_IN_SECONDS };
