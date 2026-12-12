// Optional debug panel (?debug=1). Never part of the normal UI.

export function setupDebug(options) {
  const { decks, useBasic, context, getThemeTag, getStationCount, names } =
    options;
  const el = document.createElement("pre");
  el.id = "debug";
  document.body.appendChild(el);

  setInterval(() => {
    const lines = decks.map(
      (deck, index) => `${index ? "B" : "A"} ${deck.debugLine(names)}`
    );
    lines.push(
      `mode: ${useBasic ? "basic" : "hifi"}` + (names ? " + names" : "")
    );
    lines.push(`theme: ${getThemeTag() || "all"} (${getStationCount()})`);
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
    el.textContent = lines.join("\n");
  }, 250);
}
