"""Entry-point test with two simultaneous private pickups and live operator changes."""
import os
import socket
import subprocess
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import expect, sync_playwright

expect.set_options(timeout=16000)


def title(page, text):
    expect(page.locator("h1")).to_contain_text(text)


def preview(page, name):
    if os.getenv("PREVIEW"):
        page.screenshot(path=f"home-{name}.png")


def app(db, port):
    env = dict(os.environ, CURBDASH_DB=str(db), CURBDASH_ACCESS="passes",
               PORT=str(port), HOST="127.0.0.1", CURBDASH_ORIGIN="")
    proc = subprocess.Popen(["node", "server.js"], env=env, stdout=subprocess.PIPE)
    assert proc.stdout.readline().startswith(b"CurbDash")
    return proc


def operator(*args):
    return subprocess.run(["node", "venue.js", *args], check=True,
                          env=dict(os.environ, CURBDASH_DB=str(db)), capture_output=True)


def page(width=390, height=844):
    p = browser.new_page(viewport={"width":width, "height":height}, has_touch=True)
    p.set_default_timeout(16000)
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.goto(url)
    return p


def match(a,b,code,left,right):
    a.locator("#pass").fill(code)
    a.locator("#start").tap()
    title(a,"Invite your driver")
    assert not a.evaluate("JSON.stringify(sessionStorage).includes('pass')")
    b.goto(url+"#"+a.locator("#code").text_content())
    expect(b.locator(".invite-note")).to_be_visible()
    assert "#" not in b.url
    b.locator("#join button").tap()
    title(b,"Your pairing number")
    title(a,"Check your driver")
    a.locator("#digits").fill(b.locator("#pin").inner_text())
    a.locator("#verify button").tap()
    title(b,"Choose your entrance")
    a.locator("#door"+left).tap()
    expect(b.locator("#door"+left)).to_contain_text("Rider")
    b.locator("#pin"+right).tap()
    title(b,"Different entrances" if left!=right else "Same door confirmed")
    title(a,"Different entrances" if left!=right else "Wait inside")


def check_layout(p, width, height):
    p.set_viewport_size({"width":width,"height":height})
    p.evaluate("scrollTo(0,0)")
    p.wait_for_function("scrollY===0")
    assert p.evaluate("document.body.scrollWidth<=innerWidth"),width
    geom=p.evaluate("""()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect()
      const dock=box('.actionDock'),pin=box('#pinB .target'),map=box('.atlas')
      return [map.top,map.bottom,dock.top,dock.bottom,pin.width,box('#match').height]
    }""")
    top,bottom,dock,edge,target,button=geom
    print("map/action bounds",width,height,[round(n) for n in geom])
    assert top<height and target>=44 and button>=44
    if width>=650 and height<530:
        assert bottom<=height and edge<=height,geom
    if height>=530 and width<=800:
        assert edge<=height+1 and bottom<=dock+1, (width, geom)
        p.locator("#doorC").focus()
        p.locator("#doorC").scroll_into_view_if_needed()
        # Tab to map and door controls. Focus must be reachable above the dock.
        p.keyboard.press("Shift+Tab")
        p.wait_for_timeout(150)
        assert p.evaluate("""()=>{
          const b=document.activeElement.getBoundingClientRect()
          const mid=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)
          return mid && document.activeElement.contains(mid)
        }"""),width
        p.evaluate("scrollTo(0,document.body.scrollHeight)")
        assert p.locator("#match").bounding_box()["y"]<height


with TemporaryDirectory() as folder, sync_playwright() as pw:
    with closing(socket.socket()) as s:
        s.bind(("127.0.0.1",0))
        port=s.getsockname()[1]
    db=Path(folder)/"test.sqlite"
    out=Path(folder)/"passes.private"
    operator("issue","4",str(out))
    first,second,third,_=out.read_text().splitlines()
    server=app(db,port)
    url=f"http://127.0.0.1:{port}/"
    errors=[]
    try:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        a,b=page(),page()
        c,d=page(1280,900),page(1280,900)
        a.locator("#pass").fill("0"*32)
        a.locator("#start").tap()
        expect(a.locator("#error")).to_contain_text("fresh rider pass")
        match(a,b,first,"A","B")
        title(a,"Different entrances")
        preview(a,"mobile-rider")
        preview(b,"mobile-driver")
        for size in [(390,844),(375,667),(320,568),(430,932),(768,1024),(800,600),(844,390),(667,375)]:
            check_layout(b,*size)
        b.set_viewport_size({"width":390,"height":844})
        b.evaluate("scrollTo(0,0)")
        b.once("dialog",lambda dlg:dlg.accept())
        b.locator("#match").tap()
        title(b,"Same door confirmed")
        match(c,d,second,"C","C")
        b.locator("#action").tap()
        d.locator("#action").click()
        title(a,"Driver parked at A")
        title(c,"Driver parked at C")
        # Close A *after* the user taps but before the server receives the
        # acknowledgment. Never replay their choice against a newer revision.
        intercepted=[]
        def close_on_ack(route):
            if route.request.post_data_json["action"]=="ack":
                operator("close","A")
                intercepted.append(True)
            route.continue_()
        a.route("**/room",close_on_ack)
        a.locator("#action").tap()
        title(a,"Entrance A closed")
        a.unroute("**/room",close_on_ack)
        assert len(intercepted)==1
        expect(a.locator("#error")).to_contain_text("not applied")
        expect(a.locator("#error")).to_be_focused()
        title(b,"Entrance A closed")
        expect(a.locator("#action")).to_have_count(0)
        expect(b.locator("#pinA")).to_have_count(0)
        expect(a.locator("#doorA")).to_be_disabled()
        title(c,"Driver parked at C")
        expect(c.locator("#action")).to_be_enabled()
        preview(b,"mobile-closure")
        preview(c,"desktop-active")
        operator("close","B")
        operator("close","C")
        for p in (a,b,c,d):
            title(p,"All entrances closed")
            expect(p.locator(".mapPin")).to_have_count(0)
        operator("open","B")
        expect(a.locator("#doorB")).to_be_enabled()
        a.locator("#doorB").tap()
        expect(b.locator("#doorB")).to_contain_text("Rider")
        b.locator("#doorB").tap()
        title(b,"Same door confirmed")
        b.locator("#action").tap()
        title(a,"Driver parked at B")
        server.kill()
        server.wait(timeout=10)
        title(a,"Connection lost")
        title(b,"Connection lost")
        server=app(db,port)
        title(a,"Wait inside")
        title(b,"Same door confirmed")
        expect(a.locator("#doorA")).to_be_disabled()
        expect(a.locator("#action")).to_have_count(0)
        a.reload()
        b.reload()
        title(b,"Same door confirmed")
        b.locator("#action").tap()
        title(a,"Driver parked at B")
        a.locator("#action").tap()
        title(b,"Rider on the way")
        a.once("dialog",lambda dlg:dlg.accept())
        a.locator("#finish").tap()
        title(b,"Pickup complete")
        for p,q in ((a,b),(c,d)):
            p.once("dialog",lambda dlg:dlg.accept())
            p.locator("#end").click()
            expect(q.locator("#error")).to_contain_text("ended")
            for tab in (p,q):
                assert tab.evaluate("sessionStorage.getItem('pickup-v2')===null")
        a.locator("#pass").fill(first)
        a.locator("#start").tap()
        expect(a.locator("#error")).to_contain_text("fresh rider pass")
        operator("open","A")
        operator("open","C")
        match(a,b,third,"B","B")
        expect(a.locator("#history")).not_to_contain_text("confirmed pickup")
        b.locator("#action").tap()
        title(a,"Driver parked at B")
        # Simulate a rate-limited upstream, independently of the server
        # limiter tests. No stale parking action during the backoff.
        attempts=[]
        def throttle(route):
            from time import monotonic
            attempts.append(monotonic())
            if len(attempts)==1:
                route.fulfill(status=429,headers={"Retry-After":"3"},json={"error":"throttled"})
            else:
                route.continue_()
        a.route("**/room", throttle)
        title(a,"Updates paused")
        expect(a.locator("#action")).to_have_count(0)
        title(a,"Driver parked at B")
        assert attempts[1]-attempts[0]>=2.95
        a.unroute("**/room",throttle)
        a.once("dialog",lambda dlg:dlg.accept())
        a.locator("#end").tap()
        expect(b.locator("#error")).to_contain_text("ended")
        assert not errors,errors
        browser.close()
        print("Private four-context venue and restart flow passed")
    finally:
        if server.poll() is None:
            server.terminate()
            server.wait(timeout=12)
