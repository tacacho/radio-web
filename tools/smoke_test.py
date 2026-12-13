#!/usr/bin/env python3
"""Headless browser smoke test for radio-web.

Starts a local HTTP server and a throwaway headless Firefox, drives the page
over Marionette, and checks the behaviour that is hard to verify by reading
code. No third-party Python packages are needed.

Run: python3 tools/smoke_test.py
"""

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIREFOX = shutil.which("firefox")
FIREFOX_PREFS = (
    'user_pref("media.autoplay.default", 0);\n'
    'user_pref("media.autoplay.blocking_policy", 0);\n'
)

failures = []
passes = 0


def check(name, condition, detail=""):
    global passes
    if condition:
        passes += 1
        print("ok   %s" % name)
    else:
        failures.append(name)
        print("FAIL %s %s" % (name, detail))


def free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


def wait_for_port(port, timeout=20):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            socket.create_connection(("127.0.0.1", port), timeout=1).close()
            return True
        except OSError:
            time.sleep(0.2)
    return False


class Marionette:
    def __init__(self, port):
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=60)
        self.sock.settimeout(60)
        self.next_id = 1
        self._recv()  # handshake

    def _recv(self):
        length = b""
        while True:
            byte = self.sock.recv(1)
            if byte == b":":
                break
            length += byte
        remaining = int(length)
        data = b""
        while len(data) < remaining:
            data += self.sock.recv(remaining - len(data))
        return json.loads(data)

    def cmd(self, name, params=None):
        rid = self.next_id
        self.next_id += 1
        payload = json.dumps([0, rid, name, params or {}]).encode()
        self.sock.sendall(str(len(payload)).encode() + b":" + payload)
        while True:
            reply = self._recv()
            if reply[1] == rid:
                if reply[2]:
                    raise RuntimeError("%s: %s" % (name, reply[2]))
                return reply[3]

    def script(self, source):
        result = self.cmd("WebDriver:ExecuteScript",
                          {"script": source, "args": []})
        return result.get("value")


def load_json(name):
    with open(os.path.join(ROOT, name)) as handle:
        return json.load(handle)


def main():
    if not FIREFOX:
        sys.exit("firefox not found")

    http_port = free_port()
    marionette_port = free_port()
    profile = tempfile.mkdtemp(prefix="radio-web-smoke-")
    server = None
    firefox = None
    client = None

    try:
        server = subprocess.Popen(
            [sys.executable, "-m", "http.server", str(http_port),
             "--bind", "127.0.0.1"],
            cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if not wait_for_port(http_port):
            sys.exit("local HTTP server did not start")

        with open(os.path.join(profile, "user.js"), "w") as handle:
            handle.write(FIREFOX_PREFS)
            handle.write('user_pref("marionette.port", %d);\n' % marionette_port)

        firefox = subprocess.Popen(
            [FIREFOX, "--headless", "--no-remote", "--marionette",
             "--profile", profile, "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if not wait_for_port(marionette_port):
            sys.exit("headless Firefox did not start")

        client = Marionette(marionette_port)
        client.cmd("WebDriver:NewSession", {"capabilities": {}})
        base = "http://127.0.0.1:%d/" % http_port

        def nav(path):
            client.cmd("WebDriver:Navigate", {"url": base + path})
            time.sleep(2)

        def install_errors():
            client.script("""
                window.__errs = [];
                window.addEventListener('error',
                    (e) => window.__errs.push('error: ' + e.message));
                window.addEventListener('unhandledrejection',
                    (e) => window.__errs.push('rejection: ' + String(e.reason)));
                return 1;
            """)

        def errors():
            return json.loads(client.script(
                "return JSON.stringify(window.__errs || []);"))

        def pool():
            return json.loads(client.script("""
                return JSON.stringify(
                    window.__radio.radio.stations.map((s) => s.id));
            """))

        def state():
            return client.script(
                "return document.getElementById('random').dataset.state;")

        def wait_state(expected, timeout=30):
            deadline = time.time() + timeout
            while time.time() < deadline:
                if state() == expected:
                    return True
                time.sleep(0.5)
            return False

        stations = load_json("stations.json")["stations"]
        themes = load_json("themes.json")["themes"]
        visible = [s["id"] for s in stations if not s.get("hidden")]
        all_ids = {s["id"] for s in stations}

        # --- pool resolution -------------------------------------------
        nav("?debug=1")
        install_errors()
        check("default pool is the visible stations",
              sorted(pool()) == sorted(visible), pool())
        check("default pool hides low-data stations",
              not any(sid.startswith(("somafm32-", "wrdb-")) or
                      sid == "bbc-ws" for sid in pool()))

        nav("?debug=1#reggae")
        check("reggae theme resolves",
              sorted(pool()) == sorted(themes["reggae"]["stations"]), pool())

        nav("?debug=1#lowdata")
        check("lowdata theme resolves",
              sorted(pool()) == sorted(themes["lowdata"]["stations"]),
              len(pool()))
        check("lowdata contains BBC World Service", "bbc-ws" in pool())

        nav("?debug=1#nope")
        check("unknown tag falls back", sorted(pool()) == sorted(visible))

        nav("?debug=1#%E0%A4%A")
        check("malformed tag falls back", sorted(pool()) == sorted(visible))
        check("malformed tag leaves buttons enabled",
              client.script(
                  "return !document.getElementById('random').disabled;"))

        nav("?debug=1")
        install_errors()
        client.script("location.hash = '#%E0%A4%A'; return 1;")
        time.sleep(0.6)
        check("malformed hashchange is handled",
              sorted(pool()) == sorted(visible) and not errors(), errors())

        # --- styling ----------------------------------------------------
        nav("?debug=1")
        style = json.loads(client.script("""
            const cs = getComputedStyle(document.getElementById('random'));
            const dot = document.querySelector('.tuning-icon .dot');
            return JSON.stringify({
                transition: cs.transitionDuration,
                buttonAnimation: cs.animationName,
                dotAnimation: dot ? getComputedStyle(dot).animationName : null,
            });
        """))
        check("no transitions", style["transition"] == "0s", style)
        check("no button animations", style["buttonAnimation"] == "none", style)
        check("tuning dots animate opacity only",
              style["dotAnimation"] == "dot-fade", style)

        # --- eye toggle and truncation --------------------------------
        long_name = "A very long station name that should truncate inside the box"
        client.script("window.__radio.ui.station({id: 'test', name: %s}); return 1;"
                      % json.dumps(long_name))
        width_before = client.script(
            "return document.getElementById('station').clientWidth;")
        client.script("document.getElementById('info').click(); return 1;")
        time.sleep(0.2)
        eye = json.loads(client.script("""
            const box = document.getElementById('station');
            const text = box.querySelector('span') || box;
            return JSON.stringify({
                text: text.textContent,
                boxWidth: box.clientWidth,
                clipped: text.scrollWidth > text.clientWidth,
                ellipsis: getComputedStyle(text).textOverflow,
            });
        """))
        check("eye shows the station name", eye["text"] == long_name, eye)
        check("station box does not resize",
              eye["boxWidth"] == width_before, (eye["boxWidth"], width_before))
        check("long station name is clipped", eye["clipped"])
        check("clipped name uses an ellipsis", eye["ellipsis"] == "ellipsis",
              eye)
        client.script("document.getElementById('info').click(); return 1;")
        time.sleep(0.2)
        check("eye hides the name again",
              client.script(
                  "return (document.querySelector('#station span') || "
                  "document.getElementById('station')).textContent;") == "------")

        # --- hidden theme menu ------------------------------------------
        nav("?debug=1")
        client.script(
            "for (let i = 0; i < 6; i += 1) document.body.click(); return 1;")
        time.sleep(0.2)
        links = json.loads(client.script("""
            const menu = document.getElementById('theme-menu');
            return JSON.stringify(menu
                ? [...menu.querySelectorAll('a')].map((a) => a.textContent)
                : []);
        """))
        check("six taps open the theme menu",
              links == ["#all", "#reggae", "#lowdata"], links)

        # --- playback, stop and resume ---------------------------------
        nav("?debug=1")
        install_errors()
        client.script("""
            document.querySelectorAll('audio').forEach((a) => { a.muted = true; });
            return 1;
        """)
        client.script("document.getElementById('random').click(); return 1;")
        check("first press reaches playing", wait_state("playing"), state())
        first = client.script(
            "return window.__radio.radio.current && window.__radio.radio.current.id;")
        check("first station committed", bool(first), first)

        client.script("document.getElementById('stop').click(); return 1;")
        time.sleep(0.3)
        stopped = json.loads(client.script("""
            return JSON.stringify({
                state: document.getElementById('random').dataset.state,
                playing: [...document.querySelectorAll('audio')]
                    .filter((a) => !a.paused).length,
            });
        """))
        check("stop returns to idle", stopped["state"] == "idle", stopped)
        check("stop pauses every deck", stopped["playing"] == 0, stopped)

        client.script("document.getElementById('random').click(); return 1;")
        check("press after stop reaches playing", wait_state("playing"))
        resumed = client.script(
            "return window.__radio.radio.current && window.__radio.radio.current.id;")
        check("press after stop resumes the same station",
              resumed == first, (first, resumed))

        playing = client.script("""
            return [...document.querySelectorAll('audio')]
                .filter((a) => !a.paused).length;
        """)
        check("exactly one deck is audible after a switch", playing == 1,
              playing)
        check("no console errors during playback", not errors(), errors())

    finally:
        if client is not None:
            try:
                client.cmd("WebDriver:DeleteSession")
            except Exception:
                pass
        if firefox is not None and firefox.poll() is None:
            firefox.terminate()
            try:
                firefox.wait(timeout=5)
            except subprocess.TimeoutExpired:
                firefox.kill()
        if server is not None and server.poll() is None:
            server.terminate()
        shutil.rmtree(profile, ignore_errors=True)

    print("\n%d passed, %d failed" % (passes, len(failures)))
    if failures:
        print("failed:", ", ".join(failures))
        sys.exit(1)


if __name__ == "__main__":
    main()
