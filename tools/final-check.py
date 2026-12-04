from playwright.sync_api import sync_playwright
import json, os
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
URL = "http://127.0.0.1:8790/"
OUT = "build/finalcheck3"
os.makedirs(OUT, exist_ok=True)

def node_pos(page, names):
    return page.evaluate("""(names) => {
      const canvas=cc.director.getScene().getChildByName('Canvas');
      const root=canvas.getChildByName('GameEntry')||canvas;
      const found={};
      const walk=(n)=>{ if(names.includes(n.name)) found[n.name]=n; n.children.forEach(walk); };
      walk(root);
      const out={};
      for(const k of names){ const n=found[k]; if(n){ const p=n.getPosition(); out[k]={x:p.x,y:p.y,active:n.activeInHierarchy}; } }
      return out;
    }""", names)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
    ctx = browser.new_context(viewport={"width":720,"height":1280}, has_touch=True)
    page = ctx.new_page()
    errors=[]; console=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console.append(m.type+": "+m.text))
    page.goto(URL, wait_until="networkidle")
    page.wait_for_timeout(5000)
    page.screenshot(path=f"{OUT}/01-menu.png")
    page.mouse.click(360,886)
    page.wait_for_timeout(1600)
    page.screenshot(path=f"{OUT}/02-battle.png")
    info = page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; const p=w.player(e.localId); return {phase:w.phase,wave:w.wave,hp:p.hp,maxHp:p.maxHp,ult:p.ult,enemies:w.enemies.length,shots:w.shots.length}; }""")
    # low HP
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const p=e.world.player(e.localId); p.hp=Math.max(6,p.base.maxHp*0.1); p.hurtTime=0.4; }""")
    page.wait_for_timeout(700)
    page.screenshot(path=f"{OUT}/03-lowhp.png")
    low = page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const p=e.world.player(e.localId); return {hp:p.hp,maxHp:p.maxHp}; }""")
    # pause + toggles
    page.mouse.click(640,68)
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/04-pause.png")
    labels_before = page.evaluate("""() => cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry').node.getComponentsInChildren(cc.Label).map(l=>l.string).filter(s=>s.includes('·')||s.includes('暂停'))""")
    page.mouse.click(360,570)
    page.wait_for_timeout(300)
    labels_after = page.evaluate("""() => cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry').node.getComponentsInChildren(cc.Label).map(l=>l.string).filter(s=>s.includes('·'))""")
    page.mouse.click(360,570)
    page.wait_for_timeout(150)
    page.mouse.click(360,814)
    page.wait_for_timeout(600)
    # boss wave
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); e.world.phase='break'; e.world.wave=11; e.world.startWave(); const p=e.world.player(e.localId); p.hp=999; p.ult=100; }""")
    page.wait_for_timeout(2600)
    page.screenshot(path=f"{OUT}/05-boss.png")
    boss = page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; return {phase:w.phase,wave:w.wave,bosses:w.enemies.filter(x=>x.maxHp>1000).map(x=>({id:x.typeId,hp:x.hp,maxHp:x.maxHp,x:x.x,y:x.y})),enemies:w.enemies.length}; }""")
    # boss danger + low hp
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); const w=e.world; const p=w.player(e.localId); p.hp=Math.max(5,p.base.maxHp*0.08); const b=w.enemies.find(x=>x.maxHp>1000); if(b){ b.x=p.x+300; b.y=p.y; b.timer=0; b.action='aim'; } }""")
    page.wait_for_timeout(900)
    page.screenshot(path=f"{OUT}/06-boss-danger.png")
    # final layout positions
    pos = node_pos(page, ["状态条","Boss 血条","波次横幅","生命垂危","绝技充能"])
    # codex from menu? return to selection then codex
    page.evaluate("""() => { const e=cc.director.getScene().getChildByName('Canvas').getComponent('GameEntry'); e.showMenu(); }""")
    page.wait_for_timeout(700)
    page.mouse.click(360,990)
    page.wait_for_timeout(700)
    page.screenshot(path=f"{OUT}/07-codex.png")
    result = {"url":URL,"info":info,"low":low,"labels_before":labels_before,"labels_after":labels_after,"boss":boss,"positions":pos,"errors":errors,"console_tail":console[-20:]}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    browser.close()

