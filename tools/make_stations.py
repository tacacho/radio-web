#!/usr/bin/env python3
"""Regenerate radio-web/stations.json from the Pi radio project.

Only stations that support CORS are kept, so every station can run through the
Web Audio graph. Talk stations are dropped, exactly like the Pi's random pool.
"""

import json
import os

SRC = os.environ.get("RADIO_SRC", "/home/opencode/radio/stations.json")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                   "stations.json")

# Stations that answered with an Access-Control-Allow-Origin header.
KEEP = [
    "noods", "bloop1", "cashmere", "dublab", "dream-chimney",
    "rinse-france", "resonance", "nts-field", "netil", "wnyc", "nts1",
    "somafm-drone", "resonance-extra", "radio-calico", "soho", "refuge",
    "voices", "nts2", "vpn",
]

# The Pi list uses http for NTS2; GitHub Pages is https-only.
URL_OVERRIDES = {
    "nts2": "https://stream-relay-geo.ntslive.net/stream2",
}


def main():
    with open(SRC) as handle:
        data = json.load(handle)
    by_id = {station["id"]: station for station in data["stations"]}
    stations = []
    for station_id in KEEP:
        station = by_id[station_id]
        if station.get("talk"):
            continue
        stations.append({
            "id": station["id"],
            "name": station["name"],
            "url": URL_OVERRIDES.get(station_id, station["url"]),
        })
    payload = {"version": 1, "stations": stations}
    with open(OUT, "w") as handle:
        json.dump(payload, handle, indent=2)
        handle.write("\n")
    print("wrote %d stations to %s" % (len(stations), OUT))


if __name__ == "__main__":
    main()
