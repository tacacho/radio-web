#!/usr/bin/env python3
"""Set one cache-busting version in every asset URL.

Updates index.html and every JavaScript file in the project root.

Usage: python3 tools/bump_version.py [N]   (default: current + 1)
"""

import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, "index.html")


def main():
    with open(INDEX) as handle:
        index = handle.read()

    match = re.search(r"style\.css\?v=(\d+)", index)
    if not match:
        sys.exit("no style.css?v= tag found in index.html")
    current = int(match.group(1))
    version = int(sys.argv[1]) if len(sys.argv) > 1 else current + 1

    paths = [INDEX] + sorted(glob.glob(os.path.join(ROOT, "*.js")))
    total = 0
    updates = []
    for path in paths:
        with open(path) as handle:
            text = handle.read()
        updated, count = re.subn(r"(\?v=)\d+", r"\g<1>%d" % version, text)
        if count:
            updates.append((path, updated))
            total += count

    if total < 4:
        sys.exit("expected at least 4 version tags, replaced %d" % total)

    for path, updated in updates:
        with open(path, "w") as handle:
            handle.write(updated)
    print("assets now at v=%d (%d tags)" % (version, total))


if __name__ == "__main__":
    main()
