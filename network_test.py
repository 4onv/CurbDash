"""Real loopback Chromium clients, fixed network emulation, no private data."""
import os
from statistics import median
from time import monotonic
from playwright.sync_api import sync_playwright, expect

URL = os.getenv("CURBDASH_URL", "http://127.0.0.1:3217")
profile = dict(offline=False, latency=300, downloadThroughput=125000,
               uploadThroughput=62500, connectionType="cellular3g")


def elapsed(start):
    return round((monotonic() - start) * 1000)


def heading(page, text):
    expect(page.locator("h1")).to_contain_text(text, timeout=18000)


def client(browser):
    # Isolate transport performance from the service-worker cache.
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True,
                            service_workers="block")
    page.set_default_timeout(15000)
    cdp = page.context.new_cdp_session(page)
    cdp.send("Network.enable")
    cdp.send("Network.emulateNetworkConditions", profile)
    page.goto(URL)
    page.wait_for_function("performance.getEntriesByType('navigation')[0].loadEventEnd > 0")
    load = page.evaluate("Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd)")
    return page, load


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    rider, first = client(browser)
    driver, second = client(browser)
    print("Cold load ms", first, second)
    rider.locator('[data-op=create]').tap()
    driver.get_by_label("Pickup code").fill(rider.locator("#code").text_content())
    driver.locator("#join button").tap()
    rider.locator("#digits").fill(driver.locator("#pin").inner_text())
    rider.locator("#verify button").tap()
    heading(driver, "Choose your entrance")
    driver.locator("#doorA").tap()
    expect(rider.locator("#doorA")).to_contain_text("Driver")
    rider.locator("#doorA").tap()
    heading(driver, "Same door confirmed")
    arrivals, receipts = [], []
    for index in range(5):
        start = monotonic()
        driver.locator("#action").tap()
        heading(rider, "Driver parked")
        arrivals.append(elapsed(start))
        heading(driver, "On rider’s screen")
        receipts.append(elapsed(start))
        if index < 4:
            driver.locator("#reset").tap()
            heading(rider, "Wait inside")
            heading(driver, "Same door confirmed")
    print("Tap to remote arrival ms", arrivals, "median", median(arrivals))
    print("Tap to device receipt ms", receipts, "median", median(receipts))
    start = monotonic()
    driver.context.set_offline(True)
    heading(driver, "Connection lost")
    heading(rider, "Driver disconnected")
    print("Drop to rider invalidation ms", elapsed(start))
    expect(rider.locator("#action")).to_have_count(0)
    start = monotonic()
    driver.context.set_offline(False)
    heading(driver, "Same door confirmed")
    heading(rider, "Wait inside")
    print("Reconnect to both current ms", elapsed(start))
    expect(rider.locator("#action")).to_have_count(0)
    rider.once("dialog", lambda dialog: dialog.accept())
    rider.locator("#end").tap()
    expect(driver.locator("#error")).to_contain_text("ended")
    browser.close()
