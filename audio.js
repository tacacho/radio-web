// Two-deck Web Audio player for live radio streams.
//
// Each deck is an <audio> element routed through a compressor, a soft-clip
// limiter and a gain node. Crossfades are scheduled on the gain params with
// equal-power curves, so they are sample-accurate and never depend on a JS
// timer tick.

const XFADE_SECONDS = 5.0;
const FADE_IN_SECONDS = 2.0;
const EQ_POINTS = 101;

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

function softClipCurve(samples = 4096, drive = 1.5) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i += 1) {
    const x = (2 * i) / (samples - 1) - 1;
    curve[i] = Math.tanh(drive * x) / norm;
  }
  return curve;
}

export class Deck {
  constructor(element, context, destination) {
    this.el = element;
    this.ctx = context;
    this.station = null;

    this.el.crossOrigin = "anonymous";
    this.el.preload = "none";
    this.el.setAttribute("playsinline", "");

    this.source = context.createMediaElementSource(this.el);

    // Gentle level control: quiet stations and loud adverts end up closer
    // together, mirroring the Pi's dynaudnorm + acompressor intent.
    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 20;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.01;
    this.compressor.release.value = 0.25;

    this.makeup = context.createGain();
    this.makeup.gain.value = 1.3;

    // Soft clip catches peaks the compressor lets through.
    this.shaper = context.createWaveShaper();
    this.shaper.curve = softClipCurve();
    this.shaper.oversample = "4x";

    this.gain = context.createGain();
    this.gain.gain.value = 0;

    this.source.connect(this.compressor);
    this.compressor.connect(this.makeup);
    this.makeup.connect(this.shaper);
    this.shaper.connect(this.gain);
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

  isReady() {
    const el = this.el;
    return (
      !el.error &&
      el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
      !el.paused &&
      el.currentTime > 0
    );
  }

  waitUntilReady(timeoutMs) {
    return new Promise((resolve) => {
      const deadline = performance.now() + timeoutMs;
      const tick = () => {
        if (this.el.error) return resolve(false);
        if (this.isReady()) return resolve(true);
        if (performance.now() >= deadline) return resolve(false);
        setTimeout(tick, 100);
      };
      tick();
    });
  }

  // Hard reset an automated param: drop every scheduled event (including a
  // running setValueCurveAtTime, which cancelAndHoldAtTime leaves in place in
  // Firefox) and pin it to its current value. Never throws on curve overlap.
  reset(param) {
    const now = this.ctx.currentTime;
    const value = param.value;
    param.cancelScheduledValues(0);
    param.setValueAtTime(value, now);
    return now;
  }

  // Schedule a curve, falling back to a snap at the end value if the browser
  // rejects it because of an overlapping automation event.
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
    // Start just after the reset event so the curve cannot overlap it.
    this.curve(param, RISE, now + 0.02, seconds);
  }

  crossfadeTo(other, seconds = XFADE_SECONDS) {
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

  // Undo a half-finished fade: pin the current gain and ramp back to full.
  restoreGain() {
    const param = this.gain.gain;
    const now = this.reset(param);
    param.linearRampToValueAtTime(1, now + 0.15);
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

  debugLine() {
    const gain = this.gain.gain.value.toFixed(2);
    const station = (this.station ? this.station.id : "-").padEnd(16);
    return `${station} gain=${gain} paused=${this.el.paused} rs=${this.el.readyState} t=${this.el.currentTime.toFixed(1)}`;
  }
}

export { XFADE_SECONDS, FADE_IN_SECONDS };
