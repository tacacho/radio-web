#!/usr/bin/env python3
"""Regenerate the 32 kbps low-data pool.

Sources:
- every SomaFM channel's 32 kbps AAC stream,
- every 32 kbps station in jcorporation/webradiodb that is https and not HLS.

Writes lowdata.json (marked hidden, so it never enters the default pool) and
updates the `lowdata` entry in themes.json. Manual theme entries such as
`bbc-ws` are preserved.
"""

import hashlib
import os
import re
from concurrent.futures import ThreadPoolExecutor

from common import fetch_json, load_json, probe, write_json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "lowdata.json")
THEMES = os.path.join(ROOT, "themes.json")
SOMAFM_CHANNELS = "https://somafm.com/channels.json"
WEBRADIODB = ("https://raw.githubusercontent.com/jcorporation/webradiodb/"
              "master/docs/db/index/webradiodb-combined.min.json")
SOMAFM_HOSTS = ("ice5", "ice2", "ice6")
GENERATED_PREFIXES = ("somafm32-", "wrdb-")


def somafm_stations():
    channels = fetch_json(SOMAFM_CHANNELS)["channels"]

    def one(channel):
        for host in SOMAFM_HOSTS:
            url = "https://%s.somafm.com/%s-32-aac" % (host, channel["id"])
            if probe(url):
                return {
                    "id": "somafm32-" + channel["id"],
                    "name": channel["title"] + " 32",
                    "url": url,
                    "hidden": True,
                }
        return None

    with ThreadPoolExecutor(max_workers=10) as pool:
        return [station for station in pool.map(one, channels) if station]


def webradiodb_stations():
    radios = fetch_json(WEBRADIODB)["webradios"]
    picks = []
    for key, station in radios.items():
        url = station.get("StreamUri", "")
        if station.get("Bitrate") != 32:
            continue
        # GitHub Pages is https-only and plain <audio> cannot play HLS.
        if not url.startswith("https://") or ".m3u8" in url.lower():
            continue
        slug = re.sub(r"[^a-z0-9]+", "-", station.get("Name", "").lower())
        slug = slug.strip("-")[:32] or "station"
        digest = hashlib.sha1(key.encode()).hexdigest()[:6]
        picks.append({
            "id": "wrdb-%s-%s" % (slug, digest),
            "name": station.get("Name") or "Webradio",
            "url": url,
            "hidden": True,
        })

    with ThreadPoolExecutor(max_workers=8) as pool:
        alive = list(pool.map(lambda station: probe(station["url"]), picks))
    return [station for station, ok in zip(picks, alive) if ok]


def main():
    stations = somafm_stations() + webradiodb_stations()

    seen = set()
    unique = []
    for station in stations:
        if station["url"] in seen:
            continue
        seen.add(station["url"])
        unique.append(station)

    write_json(OUT, {"stations": unique})

    themes = load_json(THEMES, {})
    entries = themes.setdefault("themes", {})
    existing = entries.get("lowdata", {}).get("stations", [])
    manual = [sid for sid in existing
              if not sid.startswith(GENERATED_PREFIXES)]
    entries["lowdata"] = {
        "stations": manual + [station["id"] for station in unique],
    }
    write_json(THEMES, themes)

    print("wrote %d low-data stations (%d manual theme entries)"
          % (len(unique), len(manual)))


if __name__ == "__main__":
    main()
