from playwright.sync_api import sync_playwright
import os, json
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
URL = "http://127.0.0.1:8791/"
OUT = "build/video"
os.makedirs(OUT, exist_ok=True)

def context(browser, name):
    return browser.new_context(viewport={"width":720,"height":1280}, has_touch=True,
        record_video_dir=os.path.join(OUT, name), record_video_size={"width":720,"height":1280})

def touch(client, x, y, ms):
    client.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":x,"y":y,"id":1,"radiusX":6,"radiusY":6}]})
    client.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":x+55,"y":y-45,"id":1,"radiusX":6,"radiusY":6}]})
    page.wait_for_timeout(ms // 2)
    client.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":x+70,"y":y-55,"id":1,"radiusX":6,"radiusY":6}]})
    page.wait_for_timeout(ms // 2)
    client.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
    # A：菜单 -> 第一波 -> 摇杆走位 -> 绝技
    ctx = context(browser, "a")
    page = ctx.new_page()
    page.goto(URL, wait_until="networkidle")
    page.wait_for_timeout(5200)
    page.mouse.move(360, 886)
    page.wait_for_timeout(600)
    page.mouse.click(360, 886)
    page.wait_for_timeout(1200)
    client = ctx.new_cdp_session(page)
    touch(client, 360, 1080, 1100)
    page.wait_for_timeout(250)
    page.mouse.click(630, 465)
    page.wait_for_timeout(900)
    touch(client, 360, 1080, 700)
    page.wait_for_timeout(500)
    page.close()
    video_a = page.video.path()
    ctx.close()

    # B：跳到第 12 波 Boss，走位 + 绝技
    ctx = context(browser, "b")
    page = ctx.new_page()
    page.goto(URL, wait_until="networkidle")
    page.wait_for_timeout(5200)
    page.mouse.click(360, 886)
    page.wait_for_timeout(1400)
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; w.phase='break'; w.wave=11; w.startWave(); const p=w.player(e.localId); p.hp=999; p.ult=100; }""")
    page.wait_for_timeout(2300)
    client = ctx.new_cdp_session(page)
    touch(client, 360, 1080, 900)
    page.wait_for_timeout(200)
    page.keyboard.press('Space')
    page.wait_for_timeout(800)
    touch(client, 300, 1080, 900)
    page.wait_for_timeout(500)
    page.close()
    video_b = page.video.path()
    ctx.close()
    browser.close()
    print(json.dumps({"a": str(video_a), "b": str(video_b)}, ensure_ascii=False, indent=2))
