// Theme resolution: pure functions, no DOM.

export function normaliseTag(hash) {
  const raw = hash.replace(/^#/, "");
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch (error) {
    // A malformed escape (e.g. "#%E0%A4%A") must not break the app.
    decoded = raw;
  }
  return decoded.trim().toLowerCase();
}

export function defaultPool(stations) {
  return stations.filter((station) => !station.hidden);
}

export function resolveTheme(stations, themes, hash) {
  const tag = normaliseTag(hash);
  if (!tag || tag === "all") {
    return { tag: tag || null, stations: defaultPool(stations) };
  }
  const theme = themes[tag];
  if (!theme || !Array.isArray(theme.stations)) {
    return { tag: null, stations: defaultPool(stations) };
  }
  const ids = new Set(theme.stations);
  const pool = stations.filter((station) => ids.has(station.id));
  if (!pool.length) {
    return { tag: null, stations: defaultPool(stations) };
  }
  return { tag, stations: pool };
}
