
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const configDir = path.resolve(__dirname, '../assets/resources/config');
const base = Object.fromEntries(fs.readdirSync(configDir).filter(x=>x.endsWith('.json')).map(x=>[x.slice(0,-5),require(path.join(configDir,x))]));
const dt = 1 / 60;
function setup(arenaId, rage = false, two = false) {
    const cfg = structuredClone(base);
    for (const wave of cfg.waves) wave.batch = 0;
    const w = new BattleWorld(cfg, arenaId, Array.from({length:two?2:1},(_,i)=>({playerId:'p'+i, characterId:'student', archiveCount:0})), () => .73);
    w.wave = cfg.waves.length - 1;
    assert(w.startWave());
    for (const p of w.players) { p.weapons.length = 0; p.base.maxHp = 700; p.hp = 700; }
    let e;
    until(w, () => e = w.enemies.find(e=>e.typeId===w.arena.boss), 3);
    assert(e);
    if (rage) e.hp = e.maxHp / 2 - 1;
    return { w, e, p:w.players[0], place:(dx,dy=0)=>{
        e.x = -dx; e.y = -dy;
        w.players[0].x=w.players[0].y=0;
        if(two){w.players[1].x=320;w.players[1].y=480;}
    }};
}
function until(w, check, secs = 20) {
    for(let i=0;i<Math.round(secs/dt);i++){
        if(check()) return;
        w.step(dt);
    }
    assert(check(),'Expected phase not reached; time=' + w.time + ' phase=' + w.phase);
}
function effects(w,kind,e){return w.effects.filter(x=>x.kind===kind&&x.weaponId===e.typeId);}
test('Lion sets a fixed dash corridor, reaps in three telegraphed slashes, then fires a dedicated spectral ring',()=>{
    const {w,e,p,place}=setup('dongjie');
    assert(e.maxHp >= 1555);
    place(219);
    until(w,()=>e.action==='aim');
    const from=e.x;
    e.slowed=3; e.pushX=-500; // dash corridor must still match renderer
    p.y=135;
    until(w,()=>e.action==='rush');
    until(w,()=>e.action==='walk');
    const speed=w.enemyDefs.get(e.typeId).speed;
    assert(Math.abs(e.x-from-speed*3.6*.45)<.001);
    assert.equal(p.hurtCount,0);
    until(w,()=>effects(w,'hazard',e).length===3);
    const slashes=effects(w,'hazard',e).map(x=>({x:x.x,y:x.y,r:x.radius,inner:x.toX}));
    assert.deepEqual(slashes.map(x=>x.inner),[0,0,0]);
    assert(Math.abs(Math.hypot(slashes[1].x-slashes[0].x,slashes[1].y-slashes[0].y)-82)<.001);
    p.x=slashes[0].x; p.y=slashes[0].y;
    until(w,()=>effects(w,'hazardBurst',e).length>0);
    assert.equal(p.hurtCount,1);
    p.x=0;p.y=215;
    until(w,()=>w.shots.filter(x=>x.weaponId===e.typeId).length>=12);
    const ring=w.shots.filter(x=>x.weaponId===e.typeId);
    assert.equal(ring.length,12);
    assert.ok(ring.every(b=>b.kind==='hostile'&&Math.abs(Math.hypot(b.vx,b.vy)-213)<.001));
});
test('Cliff aims a fan, targets stationary delayed rockfalls and leaves an inner safe area behind the seismic wave',()=>{
    const {w,e,p,place}=setup('danxia',true,true);
    assert(e.maxHp >= 1810);
    place(249);
    until(w,()=>w.shots.filter(x=>x.weaponId===e.typeId).length>=7);
    assert.equal(w.shots.filter(x=>x.weaponId===e.typeId).length,7);
    p.x=100;p.y=130;
    until(w,()=>effects(w,'hazard',e).length===3);
    const craters=effects(w,'hazard',e).slice();
    assert.equal(craters[0].x,p.x);
    assert.equal(craters[0].y,p.y);
    p.x=-450;p.y=200;
    assert.equal(craters[0].x,100);
    assert.equal(craters[0].y,130);
    const before=p.hurtCount;
    until(w,()=>effects(w,'hazardBurst',e).length===3); 
    assert.equal(p.hurtCount,before);
    p.x=e.x+270;p.y=e.y;
    until(w,()=>effects(w,'hazard',e).filter(x=>x.toX>0).length===2);
    const rings=effects(w,'hazard',e);
    assert.deepEqual(rings.map(x=>[x.toX,x.radius]),[[0,91],[91,235],[235,405]]);
    until(w,()=>effects(w,'hazardBurst',e).some(x=>x.toX>0));
    p.x=rings[2].x+170;p.y=rings[2].y;
    const count=p.hurtCount;
    until(w,()=>effects(w,'hazardBurst',e).some(x=>x.toX===235));
    assert.equal(p.hurtCount,count,'a player previously inside the finished ring can dodge the outer pulse');
});
test('A dead caster cancels warned impacts immediately',()=>{
    const {w,e,p,place}=setup('danxia');
    place(278);
    until(w,()=>effects(w,'hazard',e).length===3);
    p.x=effects(w,'hazard',e)[0].x; p.y=effects(w,'hazard',e)[0].y;
    e.hp=0;
    w.step(dt);
    assert.equal(effects(w,'hazard',e).length,0);
    assert.equal(effects(w,'hazardBurst',e).length,0);
});

