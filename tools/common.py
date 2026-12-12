"""Small shared helpers for the data-generation scripts."""

import json
import urllib.request

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")


def fetch_json(url, timeout=40):
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def probe(url, timeout=8):
    """Return True when a stream URL answers with audio data."""
    request = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Origin": "https://tacacho.github.io",
        "Range": "bytes=0-0",
    })
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            response.read(1)
            return True
    except Exception:
        return False


def load_json(path, fallback=None):
    try:
        with open(path) as handle:
            return json.load(handle)
    except FileNotFoundError:
        return fallback


def write_json(path, data):
    with open(path, "w") as handle:
        json.dump(data, handle, indent=2)
        handle.write("\n")
