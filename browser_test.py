"""Optional Chromium smoke test. Run with a local CurbDash server."""
import os
from playwright.sync_api import sync_playwright, expect

url = os.getenv("CURBDASH_URL", "http://127.0.0.1:3217")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    rider = browser.new_page(viewport={"width": 375, "height": 812}, has_touch=True, reduced_motion="reduce")
    driver = browser.new_page(viewport={"width": 1280, "height": 820})
    errors = []
    driver.set_default_timeout(7000)
    rider.set_default_timeout(7000)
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

    for w in (320,390,768,820,1440):
        driver.set_viewport_size({"width":w,"height":820})
        assert driver.evaluate("document.body.scrollWidth<=innerWidth")
    driver.set_viewport_size({"width":1280,"height":820})
    print("Local navigation ms",driver.evaluate("Math.round(performance.getEntriesByType('navigation')[0].duration)"))
    driver.keyboard.press("Tab")
    expect(driver.locator("#help")).to_be_focused()
    driver.keyboard.press("Enter")
    expect(driver.get_by_role("dialog")).to_be_visible()
    driver.keyboard.press("Escape")
    expect(driver.locator("#help")).to_be_focused()
    click(driver, "How it works")
    click(driver, "Got it")
    driver.get_by_label("Pickup code").fill("00000000000000000000000000000000")
    click(driver, "Join")
    expect(driver.get_by_role("alert")).to_contain_text("not found")
    rider.get_by_role("button",name="Start a pickup").tap()
    title(rider, "Invite")
    rider.locator("#doorA").focus()
    rider.keyboard.press("Enter")
    expect(rider.locator("#doorA")).to_have_attribute("aria-pressed","true")
    driver.get_by_label("Pickup code").fill(rider.locator("#code").text_content())
    click(driver, "Join")
    click(driver, "East atrium")
    title(rider, "Different entrances")
    for width in (320, 375, 768, 820, 1280):
        driver.set_viewport_size({"width":width,"height":820})
        assert driver.evaluate("document.body.scrollWidth<=innerWidth")
    if os.getenv("PREVIEW"):
        driver.screenshot(path="home-mismatch.png",full_page=True)
        rider.screenshot(path="home-phone.png",full_page=True)
    expect(driver.locator("#action")).to_have_count(0)
    assert rider.evaluate("document.body.scrollWidth<=innerWidth")
    assert rider.locator(".halo").first.evaluate("n=>getComputedStyle(n).animationName")=="none"
    driver.once("dialog", lambda d: d.dismiss())
    click(driver,"Switch to A")
    title(driver,"Different entrances")
    driver.once("dialog", lambda d: d.accept())
    click(driver, "Switch to A")
    lost=[]
    def drop_once(route):
        if route.request.post_data_json["action"]=="park" and not lost:
            result=route.fetch()
            assert result.ok
            lost.append(True)
            route.abort()
        else:
            route.continue_()
    driver.route("**/room",drop_once)
    click(driver, "I’m parked")
    title(driver,"On rider’s screen")
    assert lost
    expect(driver.locator("#history li").filter(has_text="confirmed parking")).to_have_count(1)
    driver.unroute("**/room",drop_once)
    title(rider, "Driver parked")
    driver.context.set_offline(True)
    title(driver, "Connection lost")
    title(rider, "Driver disconnected")
    driver.context.set_offline(False)
    title(rider, "Wait inside")
    click(driver, "I’m parked")
    title(rider, "Driver parked")
    click(rider,"Garden wing")
    title(driver,"Different entrances")
    expect(rider.locator("#action")).to_have_count(0)
    driver.locator("#doorC").click()
    click(driver,"I’m parked")
    title(rider,"Driver parked at C")
    title(driver,"On rider’s screen")
    click(rider, "I’m heading")
    title(driver, "Rider on the way")
    title(rider, "Driver notified")
    if os.getenv("PREVIEW"):
        driver.locator("#log").click()
        driver.screenshot(path="home-ack.png",full_page=True)
    rider.reload()
    title(rider, "Driver notified")
    click(rider, "We’re together")
    title(driver, "Pickup complete")
    click(rider, "Close room")
    expect(driver.get_by_role("alert")).to_contain_text("ended")
    click(rider, "Start a pickup")
    with rider.expect_popup() as tab:
        rider.get_by_text("Open driver tab").click()
    tab.value.wait_for_load_state()
    assert "#" not in tab.value.url
    click(tab.value, "Join")
    title(rider, "Choose your entrance")
    rider.once("dialog",lambda d:d.accept())
    click(rider,"End for both")
    expect(tab.value.get_by_role("alert")).to_contain_text("ended")
    assert not errors, errors
    browser.close()
    print("Chromium pickup flows passed")
