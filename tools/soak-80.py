from playwright.sync_api import sync_playwright
import json, os, random, math
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
URL = "http://127.0.0.1:8790/"
OUT = "build/soak80"
os.makedirs(OUT, exist_ok=True)
random.seed(20261204)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
    ctx = browser.new_context(viewport={"width":720,"height":1280}, has_touch=True)
    page = ctx.new_page()
    errors=[]; console=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console.append(m.type+": "+m.text) if m.type == "error" else None)
    page.goto(URL, wait_until="networkidle")
    page.wait_for_timeout(5000)
    page.mouse.click(360,886)
    page.wait_for_timeout(1400)
    client = ctx.new_cdp_session(page)
    rows=[]
    dirs=[(1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)]

    def state():
        return page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; if(!w) return {missing:true}; const p=w.player(e.localId); return {phase:w.phase,wave:w.wave,left:+w.left.toFixed(1),hp:+p.hp.toFixed(1),ult:+p.ult.toFixed(1),enemies:w.enemies.length,shots:w.shots.length,drops:w.drops.length,effects:w.effects.length,floats:w.floats.length,kills:p.kills}; }""")

    def fps():
        return page.evaluate("""() => new Promise(resolve => { let frames=0; const t0=performance.now(); function step(){ frames++; const t=performance.now(); if(t-t0>=260) resolve(+(frames/((t-t0)/1000)).toFixed(1)); else requestAnimationFrame(step); } requestAnimationFrame(step); })""")

    def hold_key(key, ms=180):
        page.keyboard.down(key); page.wait_for_timeout(ms); page.keyboard.up(key)

    def touch(dx, dy, ms=300):
        client.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":360,"y":1080,"id":1,"radiusX":6,"radiusY":6}]})
        client.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":360+dx*75,"y":1080+dy*75,"id":1,"radiusX":6,"radiusY":6}]})
        page.wait_for_timeout(ms)
        client.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})

    for i in range(1, 81):
        # 保持在第 1 波做长时间稳定性压测；每轮回满血、回满充能。
        page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; if(!w) return; const p=w.player(e.localId); w.left=999; p.hp=Math.max(p.hp, p.base.maxHp); p.ult=100; }""")
        dx,dy=random.choice(dirs)
        if i % 5 == 0:
            hold_key(random.choice(['w','a','s','d']), 220)
        else:
            touch(dx,dy,260)
        if i % 5 == 0:
            page.keyboard.press('Space')
            page.wait_for_timeout(150)
        elif i % 3 == 0:
            page.mouse.click(630,465)  # 绝技按钮
            page.wait_for_timeout(120)
        if i % 17 == 0:
            page.mouse.click(640,68); page.wait_for_timeout(350)
            page.mouse.click(360,814); page.wait_for_timeout(350)
        f=fps()
        st=state()
        rows.append({"round":i,"action":("key" if i%5==0 else "touch"),"fps":f,**st})
        if i % 10 == 0:
            page.screenshot(path=f"{OUT}/round-{i:02d}.png")
    # 收尾：强杀到 Boss 波看一次，不纳入 80 轮数据
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; w.phase='break'; w.wave=11; w.startWave(); }""")
    page.wait_for_timeout(2200)
    page.screenshot(path=f"{OUT}/boss.png")
    boss=state()
    result={"url":URL,"rounds":rows,"boss":boss,"pageerrors":errors,"console_errors":console[-10:]}
    with open(f"{OUT}/report.json","w",encoding="utf-8") as fp: json.dump(result,fp,ensure_ascii=False,indent=2)
    print(json.dumps({"rows":len(rows),"errors":errors,"console_errors":console[-3:],"minFps":min(r["fps"] for r in rows),"maxFps":max(r["fps"] for r in rows),"boss":boss,"last":rows[-1]},ensure_ascii=False,indent=2))
    browser.close()
