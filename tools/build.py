#!/usr/bin/env python3
"""Rebuild every generated data file in one go."""

import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")

for name in ("make_lowdata.py", "make_stations.py"):
    print("==>", name)
    subprocess.run([sys.executable, os.path.join(TOOLS, name)],
                   cwd=ROOT, check=True)
