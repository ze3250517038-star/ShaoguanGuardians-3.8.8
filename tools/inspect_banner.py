from playwright.sync_api import sync_playwright
import json
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True, args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    c = b.new_context(viewport={"width":720,"height":1280})
    page = c.new_page()
    page.goto("http://127.0.0.1:8787/", wait_until="networkidle")
    page.wait_for_timeout(4500)
    page.mouse.click(360,886)
    page.wait_for_timeout(3000)
    page.keyboard.press("Space")
    page.wait_for_timeout(500)
    info = page.evaluate("""() => {
      const scene = cc.director.getScene();
      const hud = scene.getChildByName('Canvas').getChildByName('HUD');
      const banner = hud.getChildByName('波次横幅');
      return banner.children.map(n => {
        const l = n.getComponent(cc.Label);
        return {name:n.name, pos:[n.position.x,n.position.y], str:l?l.string:null, size:l?[l.fontSize,l.lineHeight]:null, color:l?l.color.toHEX():null, active:n.active};
      });
    }""")
    print(json.dumps(info, ensure_ascii=False, indent=2))
    page.screenshot(path="build/playtest/tree-skill.png")
    b.close()
