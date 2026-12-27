"""Private HTTPS rehearsal. Run from the checkout with npm run smoke."""
import http.client
import json
import os
from pathlib import Path
import secrets
import sqlite3
import ssl
import subprocess
from tempfile import TemporaryDirectory
import time

from verify import launch, port, stop


class Venue:
    """Only ephemeral files and loopback listeners, including the proxy."""

    def __init__(self, folder):
        self.db = folder / "test.sqlite"
        self.port = port()
        upstream = port()
        while upstream == self.port:
            upstream = port()
        self.origin = f"https://localhost:{self.port}"
        self.env = dict(os.environ, CURBDASH_DB=str(self.db), PORT=str(upstream),
                        CURBDASH_ORIGIN=self.origin)
        self.node = self.proxy = None
        self.folder = folder

    def operator(self, *args):
        subprocess.run(["node", "venue.js", *args], env=self.env, check=True,
                       stdout=subprocess.DEVNULL)

    def start(self):
        self.node = launch(["sh", "deploy/run.sh"], self.env)

    def __enter__(self):
        key = self.folder / "key.pem"
        cert = self.folder / "cert.pem"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                        "-days", "1", "-subj", "/CN=localhost", "-addext",
                        "subjectAltName=DNS:localhost", "-keyout", str(key),
                        "-out", str(cert)], check=True, capture_output=True)
        self.tls = ssl.create_default_context(cafile=str(cert))
        proxy_env = dict(self.env, CURBDASH_CERT=str(cert), CURBDASH_CERT_KEY=str(key),
                         CURBDASH_BIND="127.0.0.1", XDG_DATA_HOME=str(self.folder),
                         XDG_CONFIG_HOME=str(self.folder))
        caddy = os.getenv("CADDY_PATH", "caddy")
        config = ["--config", "deploy/Caddyfile", "--adapter", "caddyfile"]
        subprocess.run([caddy, "validate", *config], env=proxy_env, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        try:
            self.start()
            self.proxy = subprocess.Popen([caddy, "run", *config], env=proxy_env,
                                          stderr=subprocess.DEVNULL)
            for _ in range(80):
                if self.proxy.poll() is not None:
                    raise RuntimeError("Local Caddy failed to start")
                try:
                    with self.request() as res:
                        assert res.status == 200 and b"data-restricted" in res.read()
                        assert "frame-ancestors 'none'" in res.getheader("Content-Security-Policy")
                        return self
                except ConnectionRefusedError:
                    time.sleep(.05)
            raise TimeoutError("HTTPS listener unavailable")
        except BaseException:
            self.close()
            raise

    def close(self):
        for proc in (self.proxy, self.node):
            if proc is not None and proc.poll() is None:
                stop(proc)

    def __exit__(self, *args):
        self.close()

    def request(self, data=None, **headers):
        client = http.client.HTTPSConnection("localhost", self.port, context=self.tls, timeout=5)
        headers = {"Content-Type": "application/json", "Origin": self.origin,
                   "Connection": "close", **headers}
        if data is None:
            client.request("GET", "/", headers=headers)
        else:
            client.request("POST", "/room", json.dumps(data), headers)
        return client.getresponse()

    def post(self, data, expected=200, **headers):
        with self.request(data, **headers) as res:
            assert res.status == expected, (data["action"], res.status, expected)
            assert res.getheader("Cache-Control") == "no-store"
            return json.load(res)

    def check_deleted(self):
        assert self.db.stat().st_mode & 0o077 == 0
        db = sqlite3.connect(self.db)
        try:
            assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
            assert db.execute("SELECT count(*) FROM rooms").fetchone() == (0,)
        finally:
            db.close()


def exercise(venue):
    passes = venue.folder / "rider.private"
    venue.operator("issue", "1", str(passes))
    rider = dict(key=secrets.token_hex(32))
    driver = dict(key=secrets.token_hex(32))
    post = venue.post
    create = dict(action="create", **rider)
    post(create, 403, Origin="https://other.invalid")
    post(create, 401)
    opening = {**create, "pass": passes.read_text().strip()}
    room = post(opening)
    post(dict(opening, key=secrets.token_hex(32)), 401)
    invite = post(dict(driver, id=room["invite"], action="join"))
    assert "doors" not in invite
    rider["id"] = driver["id"] = room["id"]

    def command(who, action, snapshot, **extra):
        return dict(who, action=action, version=snapshot["version"],
                    nonce=secrets.token_hex(16), **extra)

    def poll(who):
        return post(dict(who, action="poll"))

    paired = post(command(rider, "approve", poll(rider), pin=invite["challenge"]))
    a = post(command(rider, "door", paired, door="A"))
    b = post(command(driver, "door", a, door="B"))
    post(command(driver, "park", b), 409)
    print("HTTPS, origin rejection, single-use pass, pairing and mismatch passed")
    match = post(command(driver, "door", b, door="A"))
    delayed = command(driver, "park", match)
    parked = post(command(driver, "park", match))
    assert parked["stage"] == "parked"
    venue.operator("close", "A")
    closed = poll(rider)
    assert closed["stage"] == "waiting" and not any(closed["doors"].values())
    assert closed["unavailable"] == ["A"]
    c = post(command(rider, "door", closed, door="C"))
    matched = post(command(driver, "door", c, door="C"))
    post(command(driver, "park", matched))
    venue.node.kill()
    venue.node.wait(timeout=5)
    venue.start()
    poll(rider)
    restored = poll(driver)
    assert restored["online"] and restored["stage"] == "waiting"
    assert restored["unavailable"] == ["A"]
    assert restored["doors"] == dict(rider="C", driver="C")
    assert post(delayed, 409)["error"] == "changed"
    assert poll(rider)["stage"] == "waiting"
    print("Closure, crash recovery, persisted C choices and stale parking rejection passed")
    park = command(driver, "park", restored)
    current = post(park)
    assert post(park)["duplicate"]
    seen = post(dict(rider, action="poll", received=current["version"]))
    assert seen["delivered"] and seen["stage"] == "parked"
    ack = post(command(rider, "ack", seen))
    done = post(command(rider, "finish", ack))
    assert done["stage"] == "done"
    assert post(command(rider, "end", done))["closed"]
    post(dict(driver, action="poll"), 410)
    venue.check_deleted()
    print("Retry, receipt, acknowledgment, completion, deletion and SQLite integrity passed")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Enable Python assertions")
    with TemporaryDirectory() as tmp, Venue(Path(tmp).resolve()) as demo:
        exercise(demo)
