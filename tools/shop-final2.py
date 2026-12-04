from playwright.sync_api import sync_playwright
import json
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    c = b.new_context(viewport={"width":720,"height":1280}, has_touch=True)
    page = c.new_page(); errs=[]
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto("http://127.0.0.1:8791/", wait_until="networkidle"); page.wait_for_timeout(6000)
    page.mouse.click(360,886); page.wait_for_timeout(2000)
    for _ in range(24):
        page.wait_for_timeout(1000)
        state = page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; if(!w) return null; const p=w.player(e.localId); p.hp=Math.max(p.hp, p.base.maxHp); return w.phase; }""")
        if state and state != 'battle':
            break
    page.wait_for_timeout(800)
    page.screenshot(path="build/releasesmoke/upgrade.png")
    labels = page.evaluate("""() => cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry').node.getComponentsInChildren(cc.Label).map(l=>l.string).filter(Boolean).slice(-20)""")
    page.mouse.click(200,550); page.wait_for_timeout(1200)
    page.screenshot(path="build/releasesmoke/shop.png")
    print(json.dumps({"errors":errs,"labels":labels}, ensure_ascii=False, indent=2))
    b.close()
