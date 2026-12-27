"""Measure a local CurbDash entry point using fresh Chromium contexts."""
import os
from statistics import median
from playwright.sync_api import sync_playwright

url = os.getenv("CURBDASH_URL", "http://127.0.0.1:3217")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for width, height, preference in [(1440, 960, "no-preference"), (390, 844, "reduce")]:
        samples = []
        for _ in range(5):
            with browser.new_context(viewport={"width": width, "height": height},
                                     reduced_motion=preference) as context:
                page = context.new_page()
                page.goto(url)
                page.get_by_role("button", name="Start a pickup").wait_for()
                page.wait_for_function("performance.getEntriesByType('navigation')[0].loadEventEnd>0")
                timing = page.evaluate("""()=>{
                    const nav=performance.getEntriesByType('navigation')[0]
                    const button=document.querySelector('button.primary')
                    return [nav.loadEventEnd, getComputedStyle(button).transitionDuration]
                }""")
                if preference == "reduce":
                    assert timing[1] == "0s"
                samples.append(round(timing[0]))
        print(width, preference, "load ms", samples, "median", median(samples),
              "button transition", timing[1])
    browser.close()
