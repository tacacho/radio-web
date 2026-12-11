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

## To-do

- [ ] PWA service worker for the offline app shell (streams still need net).
- [ ] Optional remote station-list updater so URLs can be fixed without a
      redeploy.
- [ ] iOS Safari pass: Ogg stations (`cashmere`, `radio-calico`) and autoplay.
- [ ] Make the crossfade duration a named constant / optional query override.
