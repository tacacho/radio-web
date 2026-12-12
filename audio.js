// Audio decks for live radio streams.
//
// ElementDeck is the simple, mobile-friendly path: plain <audio> elements,
// native decoding, fades done with element volume. It is the default.
//
// Deck is the "hifi" path: each element routed through a compressor and a
// gain node with scheduled equal-power crossfades. Enabled with ?hifi=1.

import { FADE_IN_SECONDS, RESTORE_SECONDS, TICK_MS } from "./config.js?v=18";

const EQ_POINTS = 101;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function equalPowerCurves(points = EQ_POINTS) {
  const fadeOut = new Float32Array(points);
  const fadeIn = new Float32Array(points);
  for (let i = 0; i < points; i += 1) {
    const angle = ((i / (points - 1)) * Math.PI) / 2;
    fadeOut[i] = Math.cos(angle);
    fadeIn[i] = Math.sin(angle);
  }
  return { fadeOut, fadeIn };
}

function risingCurve(points = EQ_POINTS) {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i += 1) {
    curve[i] = Math.sin(((i / (points - 1)) * Math.PI) / 2);
  }
  return curve;
}

const EQ = equalPowerCurves();
const RISE = risingCurve();

function bufferedAhead(el) {
  try {
    const ranges = el.buffered;
    if (!ranges.length) return 0;
    return Math.max(0, ranges.end(ranges.length - 1) - el.currentTime);
  } catch (error) {
    return 0;
  }
}

// Ready means playing *and* actually advancing, so we never fade into a
// stream that stalls the moment it starts.
async function waitForAdvancingPlayback(el, timeoutMs, signal) {
  const deadline = performance.now() + timeoutMs;
  let firstTime = null;
  while (performance.now() < deadline) {
    if (signal && signal.aborted) return false;
    if (el.error) return false;
    if (el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !el.paused) {
      if (firstTime === null || el.currentTime < firstTime) {
        firstTime = el.currentTime;
      } else if (el.currentTime - firstTime >= 0.3) {
        return true;
      }
    } else {
      firstTime = null;
    }
    await sleep(100);
  }
  return false;
}

function describe(el, extra) {
  return `${extra} paused=${el.paused} rs=${el.readyState} ` +
    `net=${el.networkState} t=${el.currentTime.toFixed(1)} ` +
    `buf=${bufferedAhead(el).toFixed(1)}`;
}

// ---------------------------------------------------------------------------
// Default path: native <audio>, no Web Audio graph at all.

export class ElementDeck {
  constructor(element) {
    this.el = element;
    this.el.preload = "none";
    this.el.setAttribute("playsinline", "");
    this.station = null;
    this._timer = null;
  }

  get error() {
    return this.el.error;
  }

  load(station) {
    this._cancel();
    this.station = station;
    this.el.volume = 0;
    this.el.src = station.url;
    this.el.load();
  }

  play() {
    return this.el.play();
  }

  waitUntilReady(timeoutMs, signal) {
    return waitForAdvancingPlayback(this.el, timeoutMs, signal);
  }

  _cancel() {
    if (this._timer !== null) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  // One timer-driven fade used by both the ramp and the crossfade. A timer is
  // deliberate: requestAnimationFrame stops in a background tab and could
  // leave both stations playing.
  _fade(step, seconds, partner = null) {
    this._cancel();
    if (partner) partner._cancel();
    const steps = Math.max(1, Math.round((seconds * 1000) / TICK_MS));
    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      step(i / steps);
      if (i >= steps) {
        clearInterval(timer);
        if (this._timer === timer) this._timer = null;
        if (partner && partner._timer === timer) partner._timer = null;
      }
    }, TICK_MS);
    this._timer = timer;
    if (partner) partner._timer = timer;
  }

  _rampTo(target, seconds) {
    const from = this.el.volume;
    this._fade((fraction) => {
      const value = from + (target - from) * fraction;
      this.el.volume = Math.min(1, Math.max(0, value));
    }, seconds);
  }

  fadeIn(seconds = FADE_IN_SECONDS) {
    this._rampTo(1, seconds);
  }

  crossfadeTo(other, seconds) {
    const outStart = this.el.volume;
    const inStart = other.el.volume;
    this._fade((fraction) => {
      const angle = fraction * (Math.PI / 2);
      this.el.volume = Math.min(1, outStart * Math.cos(angle));
      other.el.volume = Math.min(
        1, inStart + (1 - inStart) * Math.sin(angle)
      );
    }, seconds, other);
  }

  restoreGain() {
    this._rampTo(1, RESTORE_SECONDS);
  }

  stop() {
    this._cancel();
    this.el.pause();
    this.el.removeAttribute("src");
    this.el.load();
    this.el.volume = 0;
    this.station = null;
  }

  debugLine(showName = false) {
    const name = showName && this.station ? this.station.id : "-";
    return describe(
      this.el,
      `${name.padEnd(16)} mode=basic vol=${this.el.volume.toFixed(2)}`
    );
  }
}

// ---------------------------------------------------------------------------
// Hifi path: Web Audio compressor + scheduled equal-power gain curves.

export class Deck {
  constructor(element, context, destination) {
    this.el = element;
    this.ctx = context;
    this.station = null;

    this.el.crossOrigin = "anonymous";
    this.el.preload = "none";
    this.el.setAttribute("playsinline", "");

    this.source = context.createMediaElementSource(this.el);

    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -20;
    this.compressor.knee.value = 20;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.01;
    this.compressor.release.value = 0.25;

    this.gain = context.createGain();
    this.gain.gain.value = 0;

    this.source.connect(this.compressor);
    this.compressor.connect(this.gain);
    this.gain.connect(destination);
  }

  get error() {
    return this.el.error;
  }

  load(station) {
    this.station = station;
    this.el.src = station.url;
    this.el.load();
  }

  play() {
    return this.el.play();
  }

  waitUntilReady(timeoutMs, signal) {
    return waitForAdvancingPlayback(this.el, timeoutMs, signal);
  }

  // Hard reset an automated param: drop every scheduled event (including a
  // running setValueCurveAtTime) and pin it to its current value.
  reset(param) {
    const now = this.ctx.currentTime;
    const value = param.value;
    param.cancelScheduledValues(0);
    param.setValueAtTime(value, now);
    return now;
  }

  curve(param, values, start, seconds) {
    try {
      param.setValueCurveAtTime(values, start, seconds);
    } catch (error) {
      console.warn("gain curve rejected; snapping to end value", error);
      try {
        param.setValueAtTime(values[values.length - 1], start + seconds + 0.05);
      } catch (inner) {
        console.warn("gain snap rejected too", inner);
      }
    }
  }

  fadeIn(seconds = FADE_IN_SECONDS) {
    const param = this.gain.gain;
    const now = this.reset(param);
    this.curve(param, RISE, now + 0.02, seconds);
  }

  crossfadeTo(other, seconds) {
    const out = this.gain.gain;
    const inn = other.gain.gain;
    const outValue = out.value;
    const inValue = inn.value;

    const outCurve = new Float32Array(EQ_POINTS);
    const inCurve = new Float32Array(EQ_POINTS);
    for (let i = 0; i < EQ_POINTS; i += 1) {
      outCurve[i] = outValue * EQ.fadeOut[i];
      inCurve[i] = inValue + (1 - inValue) * EQ.fadeIn[i];
    }

    const now = this.reset(out);
    other.reset(inn);
    this.curve(out, outCurve, now + 0.02, seconds);
    other.curve(inn, inCurve, now + 0.02, seconds);
  }

  restoreGain() {
    const param = this.gain.gain;
    const now = this.reset(param);
    param.linearRampToValueAtTime(1, now + RESTORE_SECONDS);
  }

  stop() {
    // Pause first: even if a gain operation misbehaves, no audio may leak.
    this.el.pause();
    this.el.removeAttribute("src");
    this.el.load();
    this.station = null;
    try {
      const param = this.gain.gain;
      const now = this.reset(param);
      param.setValueAtTime(0, now + 0.02);
    } catch (error) {
      console.warn("could not zero deck gain", error);
    }
  }

  debugLine(showName = false) {
    const name = showName && this.station ? this.station.id : "-";
    return describe(
      this.el,
      `${name.padEnd(16)} mode=hifi gain=${this.gain.gain.value.toFixed(2)}`
    );
  }
}

// Build the deck pair in the mode the UI asked for.
export function createDecks(elements, options = {}) {
  if (options.basic !== false) {
    return {
      decks: elements.map((element) => new ElementDeck(element)),
      context: null,
    };
  }

  const context = new AudioContext({ latencyHint: "playback" });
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

  return {
    decks: elements.map((element) => new Deck(element, context, master)),
    context,
  };
}
