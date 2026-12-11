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

- [ ] **Low-data version.** A variant (or `?lowdata=1` mode) whose whole
  station pool is SomaFM 32 kbps streams, to minimise bandwidth on slow or
  metered connections. Needs a second station list; the current SomaFM entry
  already points at a 128 kbps stream.

- [ ] **Buffering diagnostics in the wild.** The debug panel is now on by
  default; keep collecting `rs/net/buf` values from Firefox Focus on low-end
  phones to decide whether the native path needs a shorter crossfade or a
  sequential handoff.

## To-do

- [ ] PWA service worker for the offline app shell (streams still need net).
- [ ] Optional remote station-list updater so URLs can be fixed without a
      redeploy.
- [ ] iOS Safari pass: Ogg stations (`cashmere`, `radio-calico`) and autoplay.
- [ ] Make the crossfade duration a named constant / optional query override.
