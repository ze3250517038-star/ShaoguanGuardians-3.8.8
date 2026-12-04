from playwright.sync_api import sync_playwright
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
    page.wait_for_timeout(1000)
    info = page.evaluate("""() => {
      const canvas=cc.director.getScene().getChildByName('Canvas');
      const e=canvas.getComponent('GameEntry');
      e.world.enemies.length=0; e.world.shots.length=0; e.world.warnings.length=0;
      e.world.phase='break'; e.world.wave=11;
      const ok=e.world.startWave();
      const p=e.world.player(e.localId);
      if (p) { p.hp=9999; p.ult=100; }
      return {ok, wave:e.world.wave, phase:e.world.phase, localId:e.localId};
    }""")
    print(info)
    page.wait_for_timeout(2000)
    page.screenshot(path="build/playtest4/boss-wave.png")
    page.wait_for_timeout(6000)
    page.screenshot(path="build/playtest4/boss.png")
    boss = page.evaluate("""() => {
      const canvas=cc.director.getScene().getChildByName('Canvas');
      const e=canvas.getComponent('GameEntry');
      return {phase:e.world.phase, wave:e.world.wave, enemies:e.world.enemies.map(x=>({id:x.typeId,hp:x.hp,max:x.maxHp,x:Math.round(x.x),y:Math.round(x.y)})).slice(0,30)};
    }""")
    print(boss)
    print('errors',errs)
    b.close()
