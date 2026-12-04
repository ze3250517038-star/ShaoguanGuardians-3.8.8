from playwright.sync_api import sync_playwright
import json, os
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
URL = "http://127.0.0.1:8791/"
OUT = "build/releasesmoke"
os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width":720,"height":1280}, has_touch=True)
    page = ctx.new_page(); errs=[]
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(URL, wait_until="networkidle"); page.wait_for_timeout(5000)
    page.screenshot(path=f"{OUT}/menu.png")
    page.mouse.click(360,886); page.wait_for_timeout(1300)
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; w.phase='break'; w.wave=11; w.startWave(); const p=w.player(e.localId); p.hp=999; p.ult=100; }""")
    page.wait_for_timeout(2300)
    page.screenshot(path=f"{OUT}/boss.png")
    page.mouse.click(640,68); page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/pause.png")
    page.mouse.click(360,814); page.wait_for_timeout(500)
    page.mouse.click(630,465); page.wait_for_timeout(800)
    page.screenshot(path=f"{OUT}/ult.png")
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); e.showMenu(); }""")
    page.wait_for_timeout(700)
    page.mouse.click(360,990); page.wait_for_timeout(700)
    page.screenshot(path=f"{OUT}/codex.png")
    print(json.dumps({"errors":errs}, ensure_ascii=False))
    b.close()
