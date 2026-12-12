# To-do / ideas

## Ideas

- [ ] **Everyone hears the same station.** Make the station choice shared, so
  every visitor who tunes in at the same time gets the same stream.
  - **No-backend version (works on GitHub Pages):** derive the station from the
    clock, e.g. `station = pool[hash(floor(epoch / 300)) % pool.length]`, with a
    fixed 5-minute slot. Everyone in the same slot hears the same station and it
    switches together. No server, but no live control and no sample-accurate
    sync (each listener buffers independently).
  - **Backend version:** a tiny realtime store (Cloudflare Worker + KV/Durable
    Object, Supabase or Firebase) holds the current station ID and the switch
    timestamp. Clients poll or subscribe and follow it. This allows a "vote" or
    "next" control shared by everyone, but needs a hosted service.
  - **True sync:** align playback to a shared clock using HLS/DASH segment
    timestamps or WebRTC. Much bigger job; not an MVP.
  - GitHub Pages alone cannot provide the live shared-control version; the
    clock-schedule version is the only serverless option.

- [ ] **Themed URLs.** Let a shared link select a station subset, e.g.
  `tacacho.github.io/radio-web/#reggae` plays only reggae stations.
  - A `themes.json` maps a tag to station IDs; the master `stations.json`
    stays the single source of truth for names and URLs.
  - Normalise the hash (trim, URL-decode, lowercase). Unknown or empty tags
    fall back to the full pool.
  - Listen for `hashchange`; the new theme applies to the next press, not to
    the stream already playing.
  - A single-station theme replays that station; missing station IDs are
    ignored.
  - STOP/PLAY resumes the remembered station only if it is still in the
    active theme.
  - The user supplies each theme's station list.
  - Optional in-page theme switcher (a small menu or a hidden gesture) versus
    hash-only URLs. Hash-only keeps the icon-only UI and is enough for
    sharing. Themes are not truly secret: `themes.json` is public and tags
    like `#reggae` are guessable, so treat the URL as convenience, not
    security.
  - Remember the last theme in `localStorage`, so a friend who opens the
    reggae link stays in reggae across reloads and PWA launches (the manifest
    `start_url` loses the hash otherwise).
  - Provide an explicit "all stations" tag (or empty hash) to get back to the
    full pool.
  - The point is sharing: send `#reggae` to friends who like reggae so they
    never hear dance music.
  - Could also expose `#lowdata` as the 32 kbps pool.

- [ ] **Low-data version.** A variant (or `?lowdata=1` mode) whose whole
  station pool is SomaFM 32 kbps streams, to minimise bandwidth on slow or
  metered connections. Needs a second station list; the current SomaFM entry
  already points at a 128 kbps stream.

- [ ] **Buffering diagnostics in the wild.** The debug panel (`?debug=1`) gives
  `rs/net/buf` values; keep collecting them from Firefox Focus on low-end
  phones to decide whether the native path needs a shorter crossfade or a
  sequential handoff.

## To-do

- [ ] PWA service worker for the offline app shell (streams still need net).
- [ ] Optional remote station-list updater so URLs can be fixed without a
      redeploy.
- [ ] iOS Safari pass: Ogg stations (`cashmere`, `radio-calico`) and autoplay.
- [ ] Make the crossfade duration a named constant / optional query override.
