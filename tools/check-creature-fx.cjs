const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {test}=require('node:test');
const {BattleWorld}=require('./core-js/core/BattleWorld.js');
const dir=path.resolve(__dirname,'../assets/resources/config');
const original=Object.fromEntries(fs.readdirSync(dir).filter(x=>x.endsWith('.json')).map(x=>[x.slice(0,-5),require(path.join(dir,x))]));
const dt=1/60;
function make(){
 const cfg=structuredClone(original);
 for(const wave of cfg.waves){wave.batch=0;wave.specials=[]}
 const w=new BattleWorld(cfg,'dongjie',[{playerId:'t',characterId:'student',archiveCount:0}],()=>.75);
 assert(w.startWave());
 const p=w.players[0];p.weapons.length=0;
 return {w,p};
}
test('Spirit pickup creates a color-coded gathering effect without double counting clustered drops',()=>{
 const {w,p}=make(),start=p.coins;
 w.drop('gold',p,2);w.drop('gold',p,2);w.step(dt);
 const visible=w.effects.filter(f=>f.weaponId==='pickup:gold');
 assert.equal(visible.length,1);assert.equal(visible[0].owner,p.playerId);
 assert.equal(w.feedback.pickup,2);assert.equal(p.coins,start+4);
 for(let i=0;i<11;i++)w.step(dt);
 w.drop('bean',p,1);w.step(dt);
 assert(w.effects.some(f=>f.weaponId==='pickup:bean'));assert.equal(p.coins,start+5);
});
test('Ranged monsters tag their real firing and impact effect with their enemy id',()=>{
 const {w,p}=make();w.warn('lantern',{x:208,y:0});
 for(let i=0;i<300&&!w.shots.some(s=>s.weaponId==='lantern');i++)w.step(dt);
 const b=w.shots.find(s=>s.weaponId==='lantern');assert(b);
 assert.equal(b.kind,'hostile');assert(w.effects.some(f=>f.weaponId==='foe:lantern'));
 for(let i=0;i<100&&!p.hurtCount;i++)w.step(dt);
 assert.equal(p.hurtCount,1);
 assert(w.effects.some(f=>f.weaponId==='foe:lantern'&&f.x===p.x&&f.y===p.y));
});
test('Contact feedback only appears on the actual small monster hit, not every overlap frame',()=>{
 const {w,p}=make();w.warn('drum',{x:190,y:0});
 for(let i=0;i<120&&!w.enemies.length;i++)w.step(dt);
 assert(w.enemies.length);
 const e=w.enemies[0];Object.assign(e,{x:p.x,y:p.y});
 w.step(dt);const f=w.effects.find(f=>f.weaponId==='foe:drum');
 assert(f);assert.equal(p.hurtCount,1);
 for(let i=0;i<10;i++)w.step(dt);
 assert.equal(w.effects.filter(x=>x.weaponId==='foe:drum').length,1);
});
