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
      const out=[];
      function walk(n, path) {
        const l=n.getComponent(cc.Label);
        if (l) out.push({path, str:l.string, active:n.activeInHierarchy, color:l.color.toHEX(), pos:[n.worldPosition.x,n.worldPosition.y], size:l.fontSize});
        for (const c of n.children) walk(c, path+'/'+c.name);
      }
      walk(cc.director.getScene(), '');
      return out.filter(x=>x.active);
    }""")
    for x in info:
        print(x)
    b.close()
