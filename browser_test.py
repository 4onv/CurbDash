"""Optional Chromium smoke test. Run with a local CurbDash server."""
import os
from playwright.sync_api import sync_playwright, expect

url = os.getenv("CURBDASH_URL", "http://127.0.0.1:3217")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    rider = browser.new_page(viewport={"width": 375, "height": 812}, has_touch=True)
    driver = browser.new_page(viewport={"width": 1280, "height": 820})
    errors = []
    for page in (rider, driver):
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.goto(url)
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
        if os.getenv("PREVIEW"):
            page.screenshot(path=f"home{page.viewport_size['width']}.png",full_page=True)

    def click(page, name):
        page.get_by_role("button", name=name).first.click()
    def title(page, text):
        expect(page.locator("h1")).to_contain_text(text, timeout=14000)

    click(driver, "How it works")
    click(driver, "Got it")
    driver.get_by_label("Pickup code").fill("0000000000")
    click(driver, "Join")
    expect(driver.get_by_role("alert")).to_contain_text("not found")
    click(rider, "Start a pickup")
    title(rider, "Invite")
    click(rider, "Main lobby")
    expect(rider.locator("#doorA")).to_have_attribute("aria-pressed","true")
    driver.get_by_label("Pickup code").fill(rider.locator("#code").inner_text())
    click(driver, "Join")
    click(driver, "East atrium")
    title(rider, "Different entrances")
    expect(driver.get_by_text("I’m parked")).to_have_count(0)
    assert rider.evaluate("document.body.scrollWidth<=innerWidth")
    click(driver, "Main lobby")
    click(driver, "I’m parked")
    title(rider, "Driver parked")
    driver.context.set_offline(True)
    title(driver, "Connection lost")
    title(rider, "Driver disconnected")
    driver.context.set_offline(False)
    title(rider, "Wait inside")
    click(driver, "I’m parked")
    title(rider, "Driver parked")
    click(rider, "I’m heading")
    title(driver, "Rider on the way")
    rider.reload()
    title(rider, "Driver notified")
    click(rider, "We’re together")
    title(driver, "Pickup complete")
    click(rider, "Close room")
    expect(driver.get_by_role("alert")).to_contain_text("ended")
    click(rider, "Start a pickup")
    with rider.expect_popup() as tab:
        rider.get_by_text("Open driver tab").click()
    click(tab.value, "Join")
    title(rider, "Choose your entrance")
    assert not errors, errors
    browser.close()
    print("Chromium pickup flows passed")
