"""Optional one-hour, unaccelerated expiration test, local Chromium only."""
import os
import socket
import sqlite3
import subprocess
import tempfile
from pathlib import Path
from time import monotonic, sleep
from playwright.sync_api import expect, sync_playwright

expect.set_options(timeout=15000)


def heading(page, text, timeout=15000):
    expect(page.locator("h1")).to_contain_text(text, timeout=timeout)


def pair(passcode):
    rider.locator("#pass").fill(passcode)
    rider.locator("#start").tap()
    heading(rider, "Invite")
    driver.locator("#join input").fill(rider.locator("#code").text_content())
    driver.locator("#join button").click()
    heading(driver, "Your pairing number")
    rider.locator("#digits").fill(driver.locator("#pin").inner_text())
    rider.locator("#verify button").tap()
    heading(driver, "Choose your entrance")
    rider.locator("#pinB").tap()
    expect(driver.locator("#doorB")).to_contain_text("Rider")
    driver.locator("#doorB").click()
    heading(driver, "Same door confirmed")
    heading(rider, "Wait inside")


def expired():
    for tab in (rider,driver):
        expect(tab.locator("#error")).to_contain_text("expired", timeout=1220000)
        assert tab.evaluate("sessionStorage.getItem('pickup-v2')===null")


def counts():
    db=sqlite3.connect(f"{path.as_uri()}?mode=ro",uri=True)
    try:
        return db.execute("SELECT (SELECT count(*) FROM rooms), (SELECT count(*) FROM passes)").fetchone()
    finally:
        db.close()


def report(label, base):
    print(label,round(monotonic()-base,2),"seconds",flush=True)


with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    path=Path(folder).resolve()/"duration.sqlite"
    output=path.with_suffix(".private")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    env=dict(os.environ,CURBDASH_DB=str(path),CURBDASH_ACCESS="passes",
             HOST="127.0.0.1",PORT=str(port),CURBDASH_ORIGIN="")
    start=monotonic()
    subprocess.run(["node","venue.js","issue","3",str(output)],env=env,check=True)
    first,second,unused=output.read_text().splitlines()
    output.unlink()
    service=subprocess.Popen(["node","server.js"],env=env,stdout=subprocess.PIPE)
    try:
        assert service.stdout.readline().startswith(b"CurbDash")
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        rider=browser.new_page(viewport={"width":375,"height":812},has_touch=True)
        driver=browser.new_page(viewport={"width":1200,"height":820})
        for page in (rider,driver):
            page.goto(f"http://127.0.0.1:{port}/")
        pair(first)
        before=monotonic()
        driver.locator("#action").click()
        heading(rider,"Driver parked")
        heading(rider,"Wait inside",105000)
        assert 89<=monotonic()-before<=106
        expect(rider.locator("#action")).to_have_count(0)
        expect(rider.locator("#history")).to_contain_text("Signal expired")
        report("First parking report expired",before)
        heading(driver,"Same door confirmed")
        driver.locator("#action").click()
        heading(rider,"Driver parked")
        rider.locator("#action").tap()
        heading(driver,"Rider on the way")
        before=monotonic()
        rider.once("dialog",lambda dialog:dialog.accept())
        rider.locator("#finish").tap()
        heading(driver,"Pickup complete")
        expired()
        assert 119<=monotonic()-before<=135
        assert counts()==(0,2)
        report("Completed pickup expired on both screens",before)
        before=monotonic()
        pair(second)
        expired()
        assert 1199<=monotonic()-before<=1225
        assert counts()==(0,1)
        report("Active room expired despite continued polling",before)
        sleep(max(0,3610-(monotonic()-start)))
        assert counts()==(0,0)
        rider.locator("#pass").fill(unused)
        rider.locator("#start").tap()
        expect(rider.locator("#error")).to_contain_text("fresh rider pass")
        assert counts()==(0,0)
        report("Unused rider pass expired and purged",start)
        browser.close()
    finally:
        service.terminate()
        service.wait(timeout=12)
