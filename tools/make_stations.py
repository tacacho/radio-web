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
EXTRA = os.path.join(os.path.dirname(OUT), "stations-extra.json")
LOWDATA = os.path.join(os.path.dirname(OUT), "lowdata.json")

# Stations that answered with an Access-Control-Allow-Origin header.
KEEP = [
    "noods", "bloop1", "cashmere", "dublab", "dream-chimney",
    "rinse-france", "resonance", "nts-field", "netil", "nts1",
    "somafm-drone", "resonance-extra", "radio-calico", "soho", "refuge",
    "voices", "nts2", "vpn", "radio-relativa", "noiseblock",
]

# The Pi list uses http for NTS2; GitHub Pages is https-only.
# SomaFM's 32 kbps stream sounds crunchy on phone speakers; use 128 kbps MP3.
URL_OVERRIDES = {
    "nts2": "https://stream-relay-geo.ntslive.net/stream2",
    "somafm-drone": "https://ice2.somafm.com/dronezone-128-mp3",
}

NAME_OVERRIDES = {
    "somafm-drone": "SomaFM Drone Zone",
}


def main():
    with open(SRC) as handle:
        data = json.load(handle)
    by_id = {station["id"]: station for station in data["stations"]}
    stations = []
    for station_id in KEEP:
        station = by_id.get(station_id)
        if station is None:
            print("skip missing station: %s" % station_id)
            continue
        if station.get("talk"):
            continue
        stations.append({
            "id": station["id"],
            "name": NAME_OVERRIDES.get(station_id, station["name"]),
            "url": URL_OVERRIDES.get(station_id, station["url"]),
        })
    # Web-only stations live in stations-extra.json and lowdata.json.
    known = {station["id"] for station in stations}
    for path in (EXTRA, LOWDATA):
        if not os.path.exists(path):
            continue
        with open(path) as handle:
            extra = json.load(handle)
        for station in extra.get("stations", []):
            if station["id"] in known:
                continue
            entry = {
                "id": station["id"],
                "name": station["name"],
                "url": station["url"],
            }
            if station.get("hidden"):
                entry["hidden"] = True
            stations.append(entry)
            known.add(station["id"])
    payload = {"version": 1, "stations": stations}
    with open(OUT, "w") as handle:
        json.dump(payload, handle, indent=2)
        handle.write("\n")
    print("wrote %d stations to %s" % (len(stations), OUT))


if __name__ == "__main__":
    main()
