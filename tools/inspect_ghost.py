from playwright.sync_api import sync_playwright
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True, args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    c = b.new_context(viewport={"width":720,"height":1280})
    page = c.new_page()
    page.goto("http://127.0.0.1:8787/", wait_until="networkidle")
    page.wait_for_timeout(4500)
    page.mouse.click(360,886)
    page.wait_for_timeout(1500)
    page.keyboard.press("Space")
    page.wait_for_timeout(500)
    page.screenshot(path="build/playtest/ghost-500ms.png")
    page.wait_for_timeout(3500)
    page.screenshot(path="build/playtest/ghost-4s.png")
    info = page.evaluate("""() => {
      const scene = cc.director.getScene();
      const hud = scene.getChildByName('Canvas').getChildByName('HUD');
      const banner = hud.getChildByName('波次横幅');
      return {active:banner.active, children:banner.children.map(n=>({name:n.name,active:n.active,label:n.getComponent(cc.Label)?.string}))};
    }""")
    print(info)
    page.evaluate("""() => {
      const scene = cc.director.getScene();
      const hud = scene.getChildByName('Canvas').getChildByName('HUD');
      hud.getChildByName('波次横幅').active = false;
    }""")
    page.wait_for_timeout(300)
    page.screenshot(path="build/playtest/ghost-hidden.png")
    b.close()
