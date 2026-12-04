from playwright.sync_api import sync_playwright
import json
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True, args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    c = b.new_context(viewport={"width":720,"height":1280})
    page = c.new_page()
    errs=[]
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto("http://127.0.0.1:8787/", wait_until="networkidle")
    page.wait_for_timeout(4500)
    page.mouse.click(360,886)
    page.wait_for_timeout(30000)
    page.screenshot(path="build/playtest4/after-wave.png")
    info = page.evaluate("""() => {
      const canvas=cc.director.getScene().getChildByName('Canvas');
      const comps=canvas.components.map(c=>c.constructor.name);
      const e=canvas.getComponent('GameEntry');
      return {comps, phase: e && e.world ? e.world.phase : null};
    }""")
    print(info)
    print('errors',errs)
    b.close()
