# Silent Random Radio

One button. A random internet radio station, crossfaded silently.

A browser version of the Raspberry Pi radio's **Backspace** action: pick a
random music station, keep the old one playing at full level until the new
stream is confirmed live, then run a 2.5 s equal-power crossfade. Failed
candidates are retried in endless sweeps; the old station keeps playing until
a new one is confirmed. No spoken station name, no tuning static.

## Run locally

```bash
cd radio-web
python3 -m http.server 8000
```

Open <http://localhost:8000/> and press the button. Some stations take a few
seconds to buffer; the first press needs a real click because browsers block
autoplay.

Add `?debug=1` to the URL to show a live readout of both decks (station, gain,
paused state, buffer time). The interface is icon-only: the station box shows
`------` until you toggle the eye, and the eye stays on across station changes.
Long station names are truncated. STOP remembers the station, so the next press
of the play button resumes it.

## Deploy to GitHub Pages

1. Create a public repo (for example `radio-web`).
2. Push this folder:
   ```bash
   git init -b main
   git add .
   git commit -m "Silent random radio web MVP"
   git remote add origin git@github.com:<USER>/radio-web.git
   git push -u origin main
   ```
3. On GitHub: **Settings -> Pages -> Build and deployment**
   - Source: **Deploy from a branch**
   - Branch: **main**, folder: **/ (root)**
4. Open `https://<USER>.github.io/radio-web/`.

Everything is static, so no build step or GitHub Actions workflow is needed.
All paths are relative, so the app works from a subpath.

## How it works

- `stations.json` holds the station pool: music stations from the Pi list plus
  web-only additions from `stations-extra.json` and the low-data pool. Talk
  stations are excluded exactly like on the Pi.
- `themes.json` maps a URL tag (for example `reggae`) to a subset of station
  IDs.
- `config.js` holds the shared timing and retry constants.
- `audio.js` owns two `<audio>` decks and builds them with `createDecks()`.
  The default native path uses plain elements and volume fades; `?hifi=1`
  routes them through a compressor and scheduled equal-power gain curves.
- `controller.js` owns the random selection, the 6 s readiness timeout, the
  endless retry sweep, and the generation counter that makes repeated presses
  safe. The current station keeps playing until a new one is confirmed live.
- `themes.js` resolves the URL hash to a station pool, `themeMenu.js` builds
  the hidden six-tap menu, `debug.js` renders the optional debug panel, and
  `app.js` wires everything together.

## Themes

Open `https://<USER>.github.io/radio-web/#reggae` to restrict the random pool
to the reggae stations. An unknown or empty tag falls back to all stations.
`#all` always means the full pool.

The theme menu is hidden: tap the page background six times quickly to show
the list of theme links. To add a theme, add its station IDs to `themes.json`
(and the stations themselves to `stations-extra.json` if they are not in the
Pi list).

## Regenerate the station list

The list is derived from the Pi project so it cannot drift by typo:

```bash
python3 tools/make_stations.py
```

It reads `/home/opencode/radio/stations.json` by default; override with
`RADIO_SRC=/path/to/stations.json`.

## Known caveats

- Ogg stations (`cashmere`, `radio-calico`) may not play in Safari.
- Stations without a CORS header (currently Feel Jah FM) play in the default
  mode but are silent with `?hifi=1`.
- iOS Safari autoplay and background audio are more restrictive than Chrome or
  Firefox. Desktop and Android Chrome are the target.
- Streams can go offline or change URL. The app retries and keeps the current
  station, but the bundled list may eventually need updating.

## AI disclosure

This is entirely AI and vibecoded. The code, design and copy were produced by
an AI assistant through conversational iteration, with human direction and
review.

## Credits

Atkinson Hyperlegible is © Braille Institute of America, Inc., licensed under
the SIL Open Font License 1.1. The license text is in `fonts/OFL.txt`.
