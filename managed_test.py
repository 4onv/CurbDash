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
    # Keep fault injection on the browser transport. The installed offline
    # shell is covered independently in browser_test.py.
    p = browser.new_page(viewport={"width":width, "height":height}, has_touch=True,
                         service_workers="block")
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
    pin=b.locator("#pin")
    expect(pin).to_have_accessible_name("Pairing digits "+" ".join(pin.inner_text()))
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
    if width==568 or width==320:
        preview(p,"width-"+str(width))
    assert top<height and target>=44 and button>=44
    if width>=560 and height<530:
        assert bottom<=height and edge<=height,geom
    if height>=530 and width<=800:
        assert edge<=height+1 and bottom<=height+1 and edge<=top, (width, geom)
    # Every door must remain reachable with the keyboard and hit testing
    # across its entire height, even on screens shorter than the diagram.
    for selector in ("#match","#doorA","#doorB","#doorC","#mapMode","#pinB"):
        control=p.locator(selector)
        control.focus()
        control.scroll_into_view_if_needed()
        expect(control).to_be_focused()
        assert control.evaluate("""node=>{
            const b=node.getBoundingClientRect()
            const dock=document.querySelector('.actionDock').getBoundingClientRect()
            if(node.id.startsWith("door") && dock.bottom>b.top && dock.top<b.bottom)return false
            if(b.top<0 || b.bottom>innerHeight+1)return false
            return [0.2,0.5,0.8].every(f=>node.contains(document.elementFromPoint(
                b.x+b.width/2,b.y+b.height*f)))
        }"""),(width,selector)
    p.locator("#doorB").focus()
    p.keyboard.press("Tab")
    expect(p.locator("#doorC")).to_be_focused()
    p.keyboard.press("Shift+Tab")
    expect(p.locator("#doorB")).to_be_focused()
    p.evaluate("scrollTo(0,0)")


def poll_snapshot(page):
    # Observe a normal response without altering request routing.
    with page.expect_response(lambda res: res.url.endswith("/room") and
                              res.request.post_data_json["action"]=="poll") as event:
        pass
    return event.value.json()


def deliver_old_poll(page,snapshot,expected):
    # Inject an older successful response from this test's first pickup.
    # Check mutations so even a brief redisplay of an old arrival fails.
    page.evaluate("""()=>{window.seen=[];
        window.watch=new MutationObserver(()=>{
            const t=document.querySelector("h1")?.textContent;
            if(t)window.seen.push(t)
        });window.watch.observe(document.querySelector('main'),{subtree:true,childList:true})}""")
    delivered=[]
    def replay(route):
        assert route.request.post_data_json["action"]=="poll"
        route.fulfill(status=200,json=snapshot)
        delivered.append(True)
    page.route("**/room",replay)
    for _ in range(50):
        page.wait_for_timeout(100)
        if delivered: break
    assert delivered
    page.unroute("**/room",replay)
    page.wait_for_timeout(350)
    assert page.locator("h1").inner_text()==expected
    headings=page.evaluate("()=>{window.watch.disconnect();return window.seen}")
    assert all(text==expected for text in headings),headings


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
        for screen,selector in ((a,"#pass"),(b,"#join input")):
            if screen==b:
                b.locator(selector).fill("0"*32)
                b.locator("#join button").tap()
                expect(b.locator("#error")).to_contain_text("fresh link")
            field=screen.locator(selector)
            expect(field).to_be_focused()
            expect(field).to_have_attribute("aria-invalid","true")
            expect(field).to_have_attribute("aria-describedby","error")
            for item in (field,screen.locator("#error")):
                expect(item).to_be_in_viewport(ratio=1)
            field.fill("1")
            expect(screen.locator("#error")).to_be_empty()
            expect(field).not_to_have_attribute("aria-invalid","true")
        match(a,b,first,"A","B")
        expect(b.locator("#announce")).to_contain_text("Parking blocked")
        expect(b.locator("#match")).to_contain_text("Clock tower")
        title(a,"Different entrances")
        preview(a,"mobile-rider")
        preview(b,"mobile-driver")
        b.locator("#mapMode").focus()
        b.keyboard.press("Enter")
        expect(b.locator("#diagram")).to_be_hidden()
        expect(b.locator("#mapMode")).to_have_attribute("aria-expanded","false")
        expect(b.locator("#doorB")).to_contain_text("Glass canopy")
        b.evaluate("scrollTo(0,0)")
        preview(b,"large-list")
        b.keyboard.press("Enter")
        expect(b.locator("#diagram")).to_be_visible()
        for size in [(390,844),(375,667),(320,568),(430,932),(768,1024),(800,600),(844,390),(667,375),(568,320),(360,640)]:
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
        title(b,"On rider’s screen")
        old=poll_snapshot(a)
        assert old["stage"]=="parked" and old["doors"]["rider"]=="A"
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
        for screen in (a,b):
            expect(screen.locator(".alternatives")).to_contain_text("B · Glass canopy")
            expect(screen.locator(".alternatives")).to_contain_text("C · Pine courtyard")
            expect(screen.locator("#announce")).to_contain_text("Open entrances")
            expect(screen.locator("#announce")).to_contain_text("No active arrival")
        deliver_old_poll(a,old,"Entrance A closed")
        expect(a.locator("#doorA")).to_be_disabled()
        expect(a.locator("#action")).to_have_count(0)
        b.evaluate("scrollTo(0,0)")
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
        deliver_old_poll(a,old,"Wait inside")
        expect(a.locator("#action")).to_have_count(0)
        b.locator("#action").tap()
        title(a,"Driver parked at B")
        title(b,"On rider’s screen")
        expect(a.locator("#announce")).to_contain_text("glass canopy")
        expect(b.locator("#history li").filter(has_text="confirmed parking")).to_have_count(1)
        expect(b.locator("#history")).to_contain_text("device received the update · B · Glass canopy")
        expect(b.locator("#history")).not_to_contain_text("Clock tower")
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
        a.locator("#action").tap()
        title(b,"Rider on the way")
        title(a,"Driver notified")
        expect(a.locator("#history li").filter(has_text="device received the update")).to_have_count(2)
        expect(a.locator("#history li").filter(has_text="is heading to")).to_have_count(1)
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
