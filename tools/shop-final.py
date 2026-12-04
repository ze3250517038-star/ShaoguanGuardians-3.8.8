from playwright.sync_api import sync_playwright
import json
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
URL = "http://127.0.0.1:8791/"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    c = b.new_context(viewport={"width":720,"height":1280}, has_touch=True)
    page = c.new_page(); errs=[]
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(URL, wait_until="networkidle"); page.wait_for_timeout(6000)
    page.mouse.click(360,886); page.wait_for_timeout(1800)
    if not page.evaluate("""() => !!cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry').world"""):
        page.mouse.click(360,886); page.wait_for_timeout(1800)
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; const p=w.player(e.localId); p.pendingUpgrades=1; w.phase='break'; }""")
    page.wait_for_timeout(900)
    page.screenshot(path="build/releasesmoke/upgrade.png")
    page.mouse.click(200,550); page.wait_for_timeout(1200)
    page.screenshot(path="build/releasesmoke/shop.png")
    labels = page.evaluate("""() => cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry').node.getComponentsInChildren(cc.Label).map(l=>l.string).filter(Boolean).slice(0,40)""")
    print(json.dumps({"errors":errs,"labels":labels}, ensure_ascii=False, indent=2))
    b.close()
