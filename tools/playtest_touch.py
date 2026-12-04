from playwright.sync_api import sync_playwright
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True, args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    c = b.new_context(viewport={"width":720,"height":1280}, has_touch=True)
    page = c.new_page()
    errs=[]
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto("http://127.0.0.1:8787/", wait_until="networkidle")
    page.wait_for_timeout(4500)
    page.mouse.click(360,886)
    page.wait_for_timeout(1200)
    before = page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const p=e.world.player(e.localId); return {x:p.x,y:p.y}; }""")
    client = c.new_cdp_session(page)
    client.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":360,"y":1000,"id":1}]})
    client.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":440,"y":940,"id":1}]})
    page.wait_for_timeout(1200)
    page.screenshot(path="build/playtest4/touch-joystick.png")
    during = page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const p=e.world.player(e.localId); return {x:p.x,y:p.y}; }""")
    client.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})
    page.wait_for_timeout(200)
    after = page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const p=e.world.player(e.localId); return {x:p.x,y:p.y}; }""")
    print({'before':before,'during':during,'after':after,'errors':errs})
    b.close()
