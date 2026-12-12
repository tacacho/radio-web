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

- [ ] **Remember the last theme.** Store the active tag in `localStorage`, so a
  friend who opens the reggae link stays in reggae across reloads and PWA
  launches (the manifest `start_url` loses the hash otherwise). Themes are not
  secret: `themes.json` is public and tags are guessable, so the URL is
  convenience, not security.

- [ ] **Auto low-data.** If `navigator.connection.saveData` is on, or
  `effectiveType` is `2g`/`slow-2g`, start in the `#lowdata` pool automatically.
  The user can still switch themes from the six-tap menu.

- [ ] **Failure-aware pool.** Remember which stations failed in this session and
  deprioritise or skip them for a while, so the endless retry sweep does not keep
  landing on the same dead stream.

- [ ] **Cross-tab guard.** Use `BroadcastChannel` so only one tab of the site
  plays at a time; a second tab pauses itself. Useful on phones where a
  background tab keeps audio alive.

- [ ] **Buffering diagnostics in the wild.** The debug panel (`?debug=1`) gives
  `rs/net/buf` values; keep collecting them from Firefox Focus on low-end
  phones to decide whether the native path needs a shorter crossfade or a
  sequential handoff.

- [ ] **Pick up 32 kbps alternative streams from webradiodb.** The low-data
  generator only looks at each station's primary bitrate; stations that offer a
  32 kbps alternative stream are skipped.

## To-do

- [ ] PWA service worker for the offline app shell (streams still need net).
- [ ] Optional remote station-list updater so URLs can be fixed without a
      redeploy.
- [ ] iOS Safari pass: Ogg stations (`cashmere`, `radio-calico`) and autoplay.
- [ ] Make the crossfade duration a query override (it is now a named constant
      in `config.js`).

## Done

- [x] **Themed URLs.** `#reggae`, `#lowdata`, `#all`; unknown or malformed tags
  fall back to the default pool. A hidden six-tap menu lists the themes, and the
  links can be shared.
- [x] **Low-data version.** `#lowdata` holds the SomaFM 32 kbps pool, the usable
  32 kbps webradiodb stations and BBC World Service. It is hidden from the
  default pool.
