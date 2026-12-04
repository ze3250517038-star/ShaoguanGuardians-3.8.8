from playwright.sync_api import sync_playwright
import json
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True, args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    c = b.new_context(viewport={"width":720,"height":1280})
    page = c.new_page()
    page.goto("http://127.0.0.1:8787/", wait_until="networkidle")
    page.wait_for_timeout(4500)
    print(page.evaluate("() => ({cc: typeof cc, wcc: typeof window.cc, keys: Object.keys(window).filter(k=>/cc|cocos|game/i.test(k)).slice(0,20)})"))
    page.mouse.click(360,886)
    page.wait_for_timeout(1000)
    tree = page.evaluate("""() => {
      if (!window.cc) return 'no cc';
      const scene = cc.director.getScene();
      function walk(n, d) {
        if (d > 5) return null;
        return {name:n.name, active:n.active, children:n.children.map(c=>walk(c,d+1)).filter(Boolean)};
      }
      return walk(scene,0);
    }""")
    print(json.dumps(tree, ensure_ascii=False)[:4000])
    b.close()
