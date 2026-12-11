# Silent Random Radio

One button. A random internet radio station, crossfaded silently.

A browser version of the Raspberry Pi radio's **Backspace** action: pick a
random music station, keep the old one playing at full level until the new
stream is confirmed live, then run a 5 s equal-power crossfade. Up to three
candidates are tried; if all fail, the old station keeps playing. No spoken
station name, no tuning static.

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

- `stations.json` holds the 19-station pool: music stations that sent an
  `Access-Control-Allow-Origin` header (required to route a stream through Web
  Audio). Talk stations are excluded exactly like on the Pi.
- `audio.js` owns two `<audio>` decks, each routed through a compressor, a
  soft-clip limiter and a gain node. Crossfades use scheduled equal-power
  curves on the gain params.
- `controller.js` owns the random selection, the 6 s readiness timeout, the
  endless retry sweep, and the generation counter that makes repeated presses
  safe. The current station keeps playing until a new one is confirmed live.
- `app.js` wires the button, the UI and Media Session metadata.

## Regenerate the station list

The list is derived from the Pi project so it cannot drift by typo:

```bash
python3 tools/make_stations.py
```

It reads `/home/opencode/radio/stations.json` by default; override with
`RADIO_SRC=/path/to/stations.json`.

## Known caveats

- Ogg stations (`cashmere`, `radio-calico`) may not play in Safari.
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
