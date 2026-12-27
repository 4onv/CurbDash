"""Local CI entry point. No external account, network service or existing DB."""
import http.client
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile


def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def launch(cmd, env):
    proc = subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE)
    if not proc.stdout.readline().startswith(b"CurbDash"):
        raise RuntimeError("Local server did not start")
    return proc


def stop(proc):
    proc.terminate()
    proc.wait(timeout=15)


def proxy_check(folder):
    # Test the HTTP boundary behind a reverse proxy, without DNS or TLS.
    number = port()
    origin = "https://pickup.example"
    env = dict(os.environ, PORT=str(number), CURBDASH_ORIGIN=origin,
               CURBDASH_DB=str(folder / "private.sqlite"))
    passes = folder / "single.private"
    subprocess.run(["node", "venue.js", "issue", "1", str(passes)],
                   env=env, check=True)
    proc = launch(["sh", "deploy/run.sh"], env)
    try:
        conn = http.client.HTTPConnection("127.0.0.1", number, timeout=5)
        headers = {"Host":"pickup.example", "Content-Type":"application/json"}
        for expected, extra in [(403, {}), (403, {"Origin":"https://wrong.example"}),
                                (401, {"Origin":origin}), (200, {"Origin":origin})]:
            body = dict(action="create", key=os.urandom(32).hex())
            if expected == 200:
                body["pass"] = passes.read_text().strip()
            conn.request("POST", "/room", json.dumps(body), {**headers, **extra})
            res = conn.getresponse()
            assert res.status == expected, res.status
            res.read()
        conn.close()
        assert (folder / "private.sqlite").stat().st_mode & 0o077 == 0
        print("Managed launcher, origin boundary and database permissions passed")
    finally:
        stop(proc)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Enable Python assertions")
    subprocess.run(["node","--test"], check=True)
    subprocess.run(["node","stress.js"], check=True)
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp).resolve()
        number = port()
        env = dict(os.environ, HOST="127.0.0.1", PORT=str(number),
                   CURBDASH_DB=str(folder / "local.sqlite"),
                   CURBDASH_ACCESS="local", CURBDASH_ORIGIN="",
                   CURBDASH_URL=f"http://127.0.0.1:{number}")
        proxy_check(folder)
        proc = launch(["node","server.js"], env)
        try:
            for script in ("browser_test.py", "benchmark.py", "network_test.py"):
                subprocess.run([sys.executable,"-u",script],env=env,check=True)
        finally:
            stop(proc)
        for script in ("restart_test.py","managed_test.py"):
            subprocess.run([sys.executable,"-u",script],env=env,check=True)
    print("CurbDash verification passed")
