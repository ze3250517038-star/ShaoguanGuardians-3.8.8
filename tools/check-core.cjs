// Node 18+ 自带测试器。编译产物附带源码指纹，修改 TS 后请先运行 build-core.cjs。
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { fingerprints } = require('./build-core.cjs');
assert.deepEqual(fingerprints(), require('./core-js/fingerprints.json'), '测试产物过期，请运行 node tools/build-core.cjs');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const { WeaponSystem } = require('./core-js/core/WeaponSystem.js');
const { ObjectPool } = require('./core-js/core/ObjectPool.js');
const { ShopManager } = require('./core-js/core/ShopManager.js');
const { buildStats, bondCounts, light, dist2, weaponAnchor, canUseArena, canUseCharacter,
    configIndex, statKeys, validateConfig, weaponName, xpThreshold } = require('./core-js/core/Rules.js');
const { AudioManager } = require('./core-js/platform/AudioManager.js');
const { PlatformAdapter, freshSave } = require('./core-js/platform/PlatformAdapter.js');
const { measureWechat, MAIN_LIMIT } = require('./check-wechat.cjs');
const base = {};
for (const f of fs.readdirSync(path.join(__dirname,'../assets/resources/config'))) {
    if (f.endsWith('.json')) base[f.slice(0,-5)] = require('../assets/resources/config/'+f);
}
function rng(seed=754) { return () => { seed=(1664525*seed+1013904223)>>>0; return seed/4294967296; }; }
function create(ids=['student'],options={}) {
    const cfg=structuredClone(base), events=[];
    if (!options.normal) for(const data of cfg.waves) data.batch=0;
    const members=ids.map((hero,i)=>({playerId:'p'+i,characterId:hero,archiveCount:options.lit||0}));
    const w=new BattleWorld(cfg,options.arena||'dongjie',members,options.random||rng(),e=>events.push(e));
    w.wave=(options.wave||1)-1;
    assert(w.startWave());
    if (!options.armed) w.players.forEach(p=>p.weapons=[]);
    return {w,cfg,events,p:w.players[0]};
}
function advance(w,secs) {for(let i=0;i<Math.round(secs*60);i++) w.step(1/60);}
function weapon(p,w,id,tier=1) { p.weapons.push({uid:Math.max(0,...p.weapons.map(s=>s.uid))+1,weaponId:id,tier,cooldown:0,paid:w.weaponDefs.get(id).ranks[tier-1].price}); }
function oneEnemy(w,type='neon',x=240,y=0) {
    w.warn(type,{x,y});advance(w,1.2);const e=w.enemies.find(z=>z.typeId===type);assert(e);return e;
}
function shopFor(p,cfg) {
    const save=freshSave(), shop=new ShopManager(cfg,p,(page,id)=>light(save,cfg,page,id),rng());
    p.coins=1000;shop.open(1);return {shop,save};
}
const offer=(id='pass',kind='item',tier=1,price=8)=>({dataId:id,kind,tier,price,locked:false,sold:false});
const near=(a,b)=>assert(Math.abs(a-b)<1e-6, a+' vs '+b);
test('8 张配置表的外键、档位与 42 项图鉴来源全部可达',()=>{
    assert.doesNotThrow(() => validateConfig(base));
    assert.deepEqual([base.characters.length,base.weapons.length,base.enemies.length,base.waves.length],[3,8,10,12]);
    assert.deepEqual(['spirits','local','wonders'].map(tab=>base.codex.filter(e=>e.tab===tab).length),[10,24,8]);
    assert.equal(new Set(base.codex.map(e=>e.id)).size,42);
    assert.equal(base.items.filter(i=>i.grade==='regular').length,20);
    for (const w of base.weapons){assert.equal(w.ranks.length,4);for(const r of w.ranks)assert(r.range>0&&r.damage>0&&r.cooldown>0);}
    for(const c of base.characters)assert(base.weapons.some(w=>w.id===c.startWeapon));
    for(const a of base.arenas)assert(base.enemies.some(e=>e.id===a.boss&&e.grade==='boss'));
    for(const wave of base.waves) for(const id of [...wave.roster,...wave.specials]) assert(id==='$boss'||base.enemies.some(e=>e.id===id));
    for(const entry of base.codex){const t={spirits:base.enemies,local:base.items,wonders:base.weapons}[entry.tab];assert(t.some(i=>entry.sourceId===i.id));}
});
test('对象池复用实体，归还后清除上一颗飞梭的命中记录',()=>{
    const pool=new ObjectPool(()=>({n:1}),a=>{a.n=0;});const a=pool.take();pool.give(a);assert.equal(pool.take(),a);assert.equal(a.n,0);
    const {w,p}=create();const b=w.shot('chain',p,p.playerId,'shuttle',1,5,1);b.hits.push(77);
    w.recycleShot(0);const reused=w.shot('hostile',p,'','',1,2,1);assert.equal(reused,b);assert.deepEqual(reused.hits,[]);
});
test('四人独立输入、斜向限速、越界和坏输入均受控',()=>{
    const {w}=create(['student','heir','diva','student']);
    const [a,b,c,d]=w.players, origin={x:a.x,y:a.y};
    w.submit({playerId:a.playerId,moveX:1,moveY:1});w.submit({playerId:b.playerId,moveX:-1,moveY:0});
    w.submit({playerId:c.playerId,moveX:NaN,moveY:Infinity});advance(w,1);
    near(Math.sqrt(dist2(a,origin)),a.base.moveSpeed);assert(b.x<-50);near(c.y,0);near(d.y,0);
    advance(w,8);assert(a.x<=w.arena.width/2-a.radius);assert(a.y<=w.arena.height/2-a.radius);
});
test('1.2 秒红叉，踩中后所有存活玩家都有安全间隔',()=>{
    const {w,p}=create(['student','diva','heir','student']);
    w.warn('neon',p);advance(w,1.18);assert.equal(w.enemies.length,0);advance(w,.02);
    assert.equal(w.enemies.length,1);const e=w.enemies[0];
    for(const m of w.players) assert(Math.sqrt(dist2(e,m))-m.radius-e.radius>=w.cfg.rules.safeDistance-3);
});
test('追最近存活玩家；快照脱离对象池且可序列化',()=>{
    const {w}=create(['student','diva']);const [a,b]=w.players;
    a.x=-400;b.x=350;const pos={x:200,y:0};
    assert.equal(w.livingNear(pos),b);b.alive=false;assert.equal(w.livingNear(pos),a);
    const e=oneEnemy(w,'neon',100,0), oldX=e.x;advance(w,.2);assert(e.x<oldX);
    const snap=w.snapshot();w.players[0].x++;assert.notEqual(snap.players[0].x,w.players[0].x);
    assert.deepEqual(JSON.parse(JSON.stringify(snap)),snap);
});
test('保温袋保留余额，绿豆与金豆按价值回存；下波按颗扣减，工资和复利取整',()=>{
    const {w,p}=create();const far={x:450,y:700};
    w.bag=3;
    w.drop('bean',far,1);w.drop('bean',far,1);w.drop('gold',far,2);w.drop('heal',far,15);w.drop('box',far,1);
    const coins=p.coins,luck=p.base.luckHarvest;w.left=.015;w.step(.02);
    assert.equal(w.phase,'break');assert.equal(w.bag,7);assert.equal(p.normalBoxes,1);
    assert.equal(p.coins,coins+luck);assert.equal(p.base.luckHarvest,17);
    assert(w.applyUpgrade(p.playerId,'regen'));assert(w.startWave());
    const e=oneEnemy(w,'eliteLion');w.hit(p,e,99999,'coffee',0,false);
    assert.deepEqual(w.drops.filter(d=>d.kind==='gold'||d.kind==='bean').map(d=>d.value),[2,2,2,2,2]);assert.equal(w.bag,2);
    assert.equal(w.drops.filter(d=>d.kind==='goldBox').length,1);w.hit(p,e,1,'coffee',0,false);
    w.left=.014;advance(w,.02);assert.equal(p.goldBoxes,1);assert.equal(w.bag,12);
});
test('保温袋不补贴摊位，彩蛋必出灵气和治疗，气运可开普通箱',()=>{
    const {w,p}=create(['student'],{random:()=>0});w.bag=3;
    const prop={id:10000,x:290,y:20,radius:22,hp:1,name:'摊位'};w.props.push(prop);
    w.hit(p,prop,10,'coffee',0,false);assert.deepEqual(w.drops.map(d=>d.kind),['bean','heal','box']);
    assert.equal(w.bag,3);p.hp=20;const before=p.coins;
    for(const d of w.drops){d.x=1;d.y=1;}advance(w,.05);assert.equal(w.drops.length,0);assert(p.hp>30);assert.equal(p.coins,before+1);
});
test('商店锁定跨刷新和下波，封店期间无法交易；递增收费',()=>{
    const {p,cfg}=create(), {shop}=shopFor(p,cfg);const first=shop.slots[0];
    shop.toggleLock(0);const before=p.coins;assert.equal(shop.fee,2);shop.roll();assert.equal(p.coins,before-2);assert.equal(shop.fee,4);
    assert.equal(shop.slots[0],first);shop.close();const cash=p.coins;shop.buy(0);assert.equal(p.coins,cash);
    shop.open(2);assert.equal(shop.slots[0],first);assert.equal(shop.fee,2);
    for(let i=1;i<4;i++)shop.toggleLock(i);shop.roll();assert.equal(p.coins,cash);
});
test('买空四格恰好送一次免费刷新，同一商品不能重复付款',()=>{
    const {p,cfg}=create(),{shop,save}=shopFor(p,cfg);shop.slots=Array.from({length:4},()=>offer());
    shop.buy(0);shop.buy(0);assert.equal(p.coins,992);
    for(let i=1;i<4;i++)shop.buy(i);shop.buy(3);assert.equal(shop.freeRolls,1);assert.equal(save.lit.length,1);
    const cash=p.coins;shop.roll();assert.equal(cash,p.coins);assert.equal(shop.freeRolls,0);assert.equal(shop.fee,2);
});
test('同名同阶合成红武、最多六槽、回收合成成本的一半',()=>{
    const {p,cfg}=create(),{shop,save}=shopFor(p,cfg);
    p.weapons=Array.from({length:6},(_,i)=>({uid:i+1,weaponId:i<2?'book':'coffee',tier:i<2?3:1,cooldown:0,paid:i<2?36:8}));
    shop.slots[0]=offer('coffee','weapon');const before=p.coins;
    shop.buy(0);assert.equal(p.coins,before);assert.equal(shop.slots[0].sold,false);
    const first=shop.merge(1), name=weaponName(cfg,'book',4);
    assert.equal(first.awakening,name);assert(first.message.includes(name));
    assert.equal(p.weapons.length,5);assert.equal(p.weapons[0].tier,4);assert.deepEqual(save.lit,['wo.book']);
    shop.merge(1);assert.equal(p.weapons.length,5);shop.sell(1);assert.equal(p.coins,before+36);
});
test('羁绊按武器件数触发 2/4/6 档，正向属性和角色特性有效',()=>{
    for(const [tag,id] of [['campus','coffee'],['heritage','sleeve'],['food','pot'],['mountain','mallet']]){
        const {w,p,cfg}=create();for(let i=0;i<6;i++){weapon(p,w,id);const n=i+1;assert.equal(bondCounts(cfg,p)[tag],n);
            const s=buildStats(cfg,p,20), bonus=cfg.rules.bonds[tag][Math.floor(n/2)];
            if(tag==='campus')near(s.attackSpeed,p.base.attackSpeed+bonus);if(tag==='heritage')near(s.critRate,p.base.critRate+bonus);
            if(tag==='food')near(s.maxHp,p.base.maxHp+bonus);if(tag==='mountain')near(s.area,1+bonus);}
    }
    const {p,cfg}=create();near(buildStats(cfg,p,9).moveSpeed,p.base.moveSpeed*1.4);
    const m=create(['heir']);near(m.p.hp,m.p.base.maxHp*1.3);
});
test('商店只刷一至三阶及常规物品，普通盲盒不点亮商店图鉴',()=>{
    const {p,cfg}=create(),{shop,save}=shopFor(p,cfg);
    for(let i=0;i<100;i++){p.coins=100000;shop.roll();for(const s of shop.slots){
        assert(s.tier>=1&&s.tier<=3);if(s.kind==='item')assert.equal(cfg.items.find(d=>d.id===s.dataId).grade,'regular');}}
    p.normalBoxes=1;assert(shop.openBox(false));assert.equal(save.lit.length,0);assert.equal(shop.openBox(false),undefined);
    p.goldBoxes=1;assert(shop.openBox(true));assert.equal(save.lit.length,1);const keys=shop.choices();assert.equal(new Set(keys).size,4);
});
test('全部八把武器的一至四阶会实际造成伤害，并呈现各自红武行为',()=>{
    for(const wdata of base.weapons) for(const tier of [1,2,3,4]) {
        const {w,p}=create();const e=oneEnemy(w);e.x=weaponAnchor(p,0,1,w.time,wdata.pattern==='book' && tier===4).x+25;e.y=p.y;
        e.hp=e.maxHp=10000;w.enemyDefs.get(e.typeId).speed=0;weapon(p,w,wdata.id,tier);
        const initial=e.hp;advance(w,1.8);assert(e.hp<initial,wdata.id+'/'+tier+' did not hit');
    }
    const {w,p}=create();weapon(p,w,'book',4);const a=weaponAnchor(p,0,1,w.time,true);
    const b=w.shot('hostile',a,'','',1,5,2);new WeaponSystem(w).autoFire(p,1/30);assert.equal(b.remaining,0);
});
test('第 6 波精英、第 9 波双精英、两张地图各自的 Boss 和双结局',()=>{
    for(const [num,count] of [[6,1],[9,2]]){const {w}=create(['student'],{wave:num});assert.equal(w.warnings.length,count);}
    for(const arena of base.arenas){
        const {w,p,events}=create(['student'],{wave:12,arena:arena.id});
        assert.equal(w.warnings[0].typeId,arena.boss);advance(w,1.2);w.hit(p,w.enemies[0],999999,'coffee',0,false);
        advance(w,.02);assert.equal(w.phase,'perfect');assert.equal(p.goldBoxes,1);assert(events.some(e=>e.kind==='win'));
        const standard=create(['student'],{wave:12,arena:arena.id});standard.w.left=.014;advance(standard.w,.02);
        assert.equal(standard.w.phase,'victory');assert.equal(standard.p.goldBoxes,0);
    }
});
test('团灭结束，其他队友存活时战斗继续',()=>{
    const {w}=create(['student','diva'],{random:()=>.99});
    w.bag=100;
    w.hurt(w.players[0],1e6);advance(w,.02);assert.equal(w.phase,'battle');
    w.hurt(w.players[1],1e6);advance(w,.02);assert.equal(w.phase,'defeat');assert.equal(w.bag,0);
});
test('图鉴永久伤害与开局币按已点亮项计数，重击不会重复点亮',()=>{
    const {p}=create(['student'],{lit:7});near(p.base.damage,1.07);assert.equal(p.coins,base.rules.startCoins+7);
    const save=freshSave();assert(light(save,base,'spirits','neon'));assert.equal(light(save,base,'spirits','neon'),false);
    assert.equal(Math.ceil(base.codex.length*base.characters[1].unlockRatio),7);assert.equal(Math.ceil(base.codex.length*base.characters[2].unlockRatio),15);
});
test('H5 和微信存档各自走独立 API；损坏存档、重复和过期条目会清理',()=>{
    const adapter=new PlatformAdapter(), memory=new Map();
    const s={version:1,lit:['sp.neon','sp.neon','unknown'],clearedArenas:['dongjie'],bestWave:99};
    global.localStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
    assert(adapter.save(s));const loaded=adapter.load(base);assert.deepEqual(loaded.lit,['sp.neon']);assert.equal(loaded.bestWave,12);
    global.wx={getStorageSync:k=>memory.get('wx/'+k),setStorageSync:(k,v)=>memory.set('wx/'+k,v)};
    assert.deepEqual(adapter.load(base),freshSave());assert(adapter.save(s));assert.deepEqual(adapter.load(base),loaded);
    delete global.wx;memory.set('sg.guardians.profile.v1','{');assert.deepEqual(adapter.load(base),freshSave());
    delete global.localStorage;
});
test('自然时长整局运行 12 波；结算和下一波仅执行一次',()=>{
    const {w,p}=create(['student'],{normal:true,armed:true});p.base.maxHp=100000;p.hp=100000;
    for(let i=1;i<=12;i++){
        assert.equal(w.wave,i);assert.equal(w.startWave(),false);
        advance(w,base.waves[i-1].duration+.05);
        assert.equal(w.phase,i===12?'victory':'break');assert.equal(w.warnings.length,0);assert.equal(w.shots.length,0);
        assert(p.pendingUpgrades >= 1);
        while(p.pendingUpgrades) assert(w.applyUpgrade(p.playerId,'regen'));
        if(i<12){assert(w.startWave());assert.equal(w.startWave(),false);}
    }
});
test('零图鉴的默认学子按原始数值打完首波，领取四个不重复选项并能购买',()=>{
    const {w,p,cfg}=create(['student'],{armed:true,normal:true});
    for(let i=0;i<20*60;i++){
        w.submit({playerId:p.playerId,moveX:Math.cos(i/105),moveY:Math.sin(i/105)});
        w.step(1/60);
    }
    assert.equal(w.phase,'break');assert(p.alive&&p.kills>0);
    const shop=new ShopManager(cfg,p,()=>{},rng());assert.equal(new Set(shop.choices()).size,4);shop.open(1);
    const index=shop.slots.findIndex(s=>s.price<=p.coins);assert(index>=0);
    shop.buy(index);assert(shop.slots[index].sold);
});
test('六个同名武器有独立冷却，冷却中的槽不会抢占其他槽的发射',()=>{
    const {w,p}=create();oneEnemy(w);for(let i=0;i<6;i++)weapon(p,w,'coffee');
    p.weapons[4].cooldown=3;
    new WeaponSystem(w).autoFire(p,1/30);
    assert.equal(w.shots.filter(s=>s.kind==='dart').length,5);
    assert(p.weapons[4].cooldown>2.9);assert(p.weapons[0].cooldown<1);
});
test('花旦仅非遗加暴击，十二暴击震退清弹；武者触发反伤且闪避上限为 60%',()=>{
    const opera=create(['diva'],{random:()=>.20}), target=oneEnemy(opera.w);
    const p=opera.p,w=opera.w;target.hp=target.maxHp=100000;
    w.hit(p,target,10,'coffee',0);assert.equal(p.crits,0);
    const hostile=w.shot('hostile',p,'','',1,5,1);
    for(let i=0;i<12;i++)w.hit(p,target,10,'sleeve',0);
    assert.equal(p.crits,0);assert(w.effects.some(f=>f.kind==='sound'));assert.equal(hostile.remaining,0);
    const martial=create(['heir'],{random:()=>.61}), m=martial.p, e=oneEnemy(martial.w);
    m.base.defenseDodge=1000;martial.w.step(1/60);e.x=m.x+60;e.y=m.y;
    const hp=m.hp,enemyHp=e.hp;martial.w.hurt(m,10);assert(m.hp<hp);assert(e.hp<enemyHp);
});
test('H5 战报绘制红武和二维码占位，并生成可关闭的长按图片层',async()=>{
    const adapter=new PlatformAdapter(),nodes=[];
    const paints = [];
    const surface = () => posterCanvas(paints);
    global.document={body:{appendChild:n=>nodes.push(n)},createElement:tag=>
        tag==='canvas'?{...surface(),toDataURL:()=>'data:image/png;base64,AA'}:
        {tag,style:{},children:[],append(...children){this.children.push(...children);},remove(){this.removed=true;}}};
    try {
        await adapter.savePoster({title:'守护成功', summary:['击败 20 只幻灵'],
            weapons:[{name:'早八续命·高压冰咖炮 · 红阶', red:true}]});
        const panel=nodes[0];assert.equal(panel.children[0].tag,'img');assert(panel.children[0].src.startsWith('data:image/png;base64,'));
        panel.children[2].onclick();assert(panel.removed);
        assert(paints.some(([text, ink])=>text.includes('高压冰咖炮') && ink==='#ff889a'));
        assert(paints.some(([text])=>text==='二维码预留'));
    } finally {delete global.document;}
});

function posterCanvas(paints = []) {
    const context = {
        fillStyle: '', fillRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
        fillText(text) { paints.push([text, this.fillStyle]); },
    };
    return {width:0, height:0, getContext:() => context};
}

test('经验保留溢出值，连续强化次数与真实晋级次数一致，空收益波也保底一次', () => {
    const {w, p} = create(['student'], {random: () => 0.5});
    assert.equal(xpThreshold(p.level), 18);
    for (let n = 0; n < 23; n++) w.drop('gold',p,2);
    w.step(.02);
    assert.deepEqual([p.level,p.xp,p.pendingUpgrades,p.coins], [3,2,2,base.rules.startCoins+46]);
    assert.equal(w.applyUpgrade(p.playerId,'maxHp'), false);
    w.left = .01;
    w.step(.02);
    assert.equal(w.startWave(), false);
    assert.equal(w.applyUpgrade('unknown','maxHp'), false);
    assert(w.applyUpgrade(p.playerId,'maxHp'));
    assert.equal(p.pendingUpgrades, 1);
    assert(w.applyUpgrade(p.playerId,'damage'));
    assert.equal(w.applyUpgrade(p.playerId,'regen'), false);
    assert(w.startWave());
    w.left = .01;
    w.step(.02);
    assert.equal(p.pendingUpgrades,1);
    assert.equal(p.xp,2);
});

test('保温袋 120 上限和前 N 颗双倍返还，波末不吃掉未用额度', () => {
    const {w,p} = create(['student'], {random: () => 0.5});
    w.bag = 119;
    w.drop('gold',{x:450,y:900},2);
    w.left=.01;
    w.step(.015);
    assert.equal(w.bag,120);
    assert(w.applyUpgrade(p.playerId,'regen'));
    assert(w.startWave());
    w.bag=1;
    const enemy=oneEnemy(w,'sprout');
    w.hit(p,enemy,9999,'coffee',0,false);
    assert.deepEqual(w.drops.map(drop=>[drop.kind,drop.value]), [['gold',2],['bean',1]]);
    assert.equal(w.bag,0);
});

test('暂停冻结权威世界，恢复不继承移动输入，新局从初始内存状态开始', () => {
    const {w,p} = create();
    w.submit({playerId:p.playerId,moveX:1,moveY:0});
    w.step(.05);
    assert(w.pause());
    const frozen = w.snapshot();
    w.step(10);
    w.submit({playerId:p.playerId,moveX:1,moveY:0});
    assert.deepEqual(w.snapshot(),frozen);
    assert.equal(w.startWave(),false);
    assert(w.resume());
    w.step(.05);
    assert.equal(p.x,frozen.players[0].x);
    assert(w.left<frozen.left);
    w.bag=99; p.coins=500;
    const next=create();
    assert.deepEqual([next.w.bag,next.p.coins,next.p.level,next.p.xp,next.w.wave], [0,base.rules.startCoins,1,0,1]);
});

test('每个收益维度都逐阶递增，红利道具跨多个属性，倒挂和小数气运在入口被拒', () => {
    for (const key of statKeys) {
        const values = configIndex(base).regularItems.map(rows => rows.filter(item=>key in item.bonus).map(item=>item.bonus[key]));
        assert(values.every(row=>row.length));
        assert(Math.min(...values[1]) > Math.max(...values[0]));
        assert(Math.min(...values[2]) > Math.max(...values[1]));
    }
    assert(configIndex(base).regularItems[2].every(item => Object.keys(item.bonus).length >= 2));
    const inverted=structuredClone(base);
    inverted.items.find(item=>item.id==='plum').bonus.maxHp=9;
    assert.throws(()=>validateConfig(inverted),/倒挂.*maxHp/);
    const fraction=structuredClone(base);
    fraction.items.find(item=>item.id==='ticket').bonus.luckHarvest=3.5;
    assert.throws(()=>validateConfig(fraction),/风物增益/);
});

test('商店报价与库存共同限制按钮，禁止回收最后一把，奇数回收向下取整', () => {
    const {w,p,cfg} = create(['student'],{armed:true});
    const {shop,save} = shopFor(p,cfg);
    p.coins = 0;
    shop.slots[0] = offer('coffee','weapon',1,9);
    assert.equal(shop.canBuy(0),false);
    assert.equal(shop.canRoll,false);
    assert.match(shop.sell(p.weapons[0].uid), /保留/);
    assert.equal(p.weapons.length,1);
    p.coins=20;
    assert(shop.canBuy(0) && shop.canRoll);
    assert.match(shop.buy(0),/购入/);
    assert.equal(shop.canBuy(0),false);
    assert.equal(p.coins,11);
    assert.match(shop.sell(p.weapons[1].uid), /4 灵气/);
    assert.equal(p.coins,15);
    const mergePair = () => {
        weapon(p,w,'book',3);
        weapon(p,w,'book',3);
        const uid=p.weapons[p.weapons.length-2].uid;
        return shop.merge(uid);
    };
    assert.equal(mergePair().awakening,weaponName(cfg,'book',4));
    const again=mergePair();
    assert.equal(again.awakening,undefined);
    assert(again.message.includes(weaponName(cfg,'book',4)));
    assert.deepEqual(save.lit,['wo.book']);
});

test('保留标签提高同羁绊武器的刷新权重；白蓝紫可以逐阶合成', () => {
    const {w,p,cfg} = create(['student'],{armed:true});
    weapon(p,w,'coffee');
    const outcomes = [0.5, 0.1, 0.15];
    const shop = new ShopManager(cfg,p,()=>false,()=>outcomes.shift() ?? .5);
    shop.open(1);
    assert.equal(shop.slots[0].dataId,'coffee');
    assert.match(shop.merge(p.weapons[0].uid).message,/蓝阶/);
    weapon(p,w,'coffee',2);
    assert.match(shop.merge(p.weapons[0].uid).message,/紫阶/);
    weapon(p,w,'coffee',3);
    assert.match(shop.merge(p.weapons[0].uid).message,/早八续命·高压冰咖炮/);
});

test('丹霞权重提前加入本地怪并缩短刷怪间隔，第六和第九波仍保留指定精英数量', () => {
    const sample = (arena, wave) => {
        const {w} = create(['heir'],{arena,wave,normal:true,random:()=>.99});
        const types = [];
        const warn = w.warn.bind(w);
        w.warn = (id, ...args) => { types.push(id); return warn(id,...args); };
        advance(w,4);
        return types;
    };
    assert(sample('danxia',1).includes('sprout'));
    assert(sample('danxia',2).includes('stone'));
    assert.equal(sample('danxia',4).filter(id=>id==='eliteDrum').length,1);
    assert(sample('danxia',1).length > sample('dongjie',1).length);
    assert(!sample('dongjie',1).includes('sprout'));
    assert(!sample('danxia',6).includes('eliteDrum'));
    assert.equal(sample('danxia',9).filter(id=>id==='eliteDrum').length,0);
});

test('回旋镖出程与返程各命中同一目标一次，且回收后的命中与返程标志清空', () => {
    const {w,p}=create(['student'],{random:()=>.5});
    const target=oneEnemy(w);
    w.enemyDefs.get(target.typeId).speed=0;
    target.x=85;target.y=0;target.hp=target.maxHp=1000;
    const shot=w.shot('ribbon',p,p.playerId,'sleeve',1,13,.6);
    shot.vx=500;shot.damage=20;shot.limit=99;
    advance(w,.50);
    assert.equal(target.hp,960);
    assert(shot.returning);
    assert.deepEqual(shot.hits,[target.id]);
    advance(w,.15);
    assert.equal(w.shots.length,0);
    const reused=w.shot('chain',p,p.playerId,'shuttle',1,8,1);
    assert.equal(reused,shot);
    assert.equal(reused.returning,false);
    assert.equal(reused.hits.length,0);
});

test('红教材消弹半径吃山野范围羁绊，同时不清除范围外和友方弹幕', () => {
    const {w,p}=create(['student'],{random:()=>.5});
    weapon(p,w,'book',4);weapon(p,w,'mallet');weapon(p,w,'pickaxe');
    const center=weaponAnchor(p,0,3,w.time,true), radius=w.weaponDefs.get('book').ranks[3].radius;
    const near=w.shot('hostile',{x:center.x+radius*1.10,y:center.y},'','',1,1,1);
    const far=w.shot('hostile',{x:center.x+radius*1.31,y:center.y},'','',1,1,1);
    const friend=w.shot('dart',center,p.playerId,'coffee',1,5,2);
    new WeaponSystem(w).autoFire(p,1/60);
    assert.equal(near.remaining,0);
    assert.equal(far.remaining,1);
    assert.equal(friend.remaining,2);
    assert.equal(w.feedback.red,1);
});

test('花旦音波伤害、击退和清弹严格使用 360 半径，武者反伤随实际身法成长', () => {
    const {w,p}=create(['diva'],{random:()=>.20});
    const inside=oneEnemy(w,'neon',270,0), outside=oneEnemy(w,'kite',0,420);
    inside.x=350;inside.y=0;inside.hp=10000;
    outside.x=361;outside.y=0;outside.hp=10000;
    const left=w.shot('hostile',{x:360,y:0},'','',1,5,1);
    const right=w.shot('hostile',{x:361,y:0},'','',1,5,1);
    for(let n=0;n<12;n++) w.hit(p,inside,1,'sleeve',0);
    assert.equal(inside.hp,10000-24-8);
    assert(inside.pushX>0);
    assert.equal(outside.hp,10000);
    assert.equal(left.remaining,0);
    assert.equal(right.remaining,1);
    assert(w.effects.some(effect=>effect.kind==='sound' && effect.radius===360));
    for (const dodgeRoll of [0, .99]) {
        const other=create(['heir'],{random:()=>dodgeRoll});
        const victim=oneEnemy(other.w);victim.x=60;victim.y=0;victim.hp=1000;
        const defense=buildStats(other.cfg,other.p,20).defenseDodge;
        other.w.hurt(other.p,10);
        assert.equal(victim.hp,1000-(12+Math.round(defense*1.8)));
        assert.equal(other.p.hurtCount,dodgeRoll===0 ? 0 : 1);
    }
});

test('效果到期和波末都归还池，重复取用不会遗留伤害来源或减速', () => {
    const {w,p}=create(['student'],{random:()=>.5});
    const effect=w.fx('zone',p,45,.03,'#fff');
    effect.owner=p.playerId;effect.damage=5;effect.slow=.5;effect.pulse=.1;effect.tier=4;
    const saved=w.snapshot();
    advance(w,.05);
    assert.equal(w.effects.length,0);
    const reused=w.fx('link',p,7,2,'#000');
    assert.equal(reused,effect);
    assert.deepEqual([reused.owner,reused.damage,reused.slow,reused.pulse,reused.tier],['',0,0,0,1]);
    assert.equal(saved.effects[0].damage,5);
    w.left=.01;w.step(.015);
    assert.equal(w.effects.length,0);
    assert.equal(w.fx('ring',p,100,.5,'#123'),reused);
});

test('图鉴进度激活选角，东街通关激活丹霞，奖励不重复计算', () => {
    const save=freshSave();
    assert(canUseCharacter(base,save,'student'));
    assert(!canUseCharacter(base,save,'diva'));
    assert(!canUseArena(base,save,'danxia'));
    save.lit=base.codex.slice(0,7).map(row=>row.id);
    assert(canUseCharacter(base,save,'diva'));
    assert(!canUseCharacter(base,save,'heir'));
    save.lit=base.codex.slice(0,15).map(row=>row.id);
    assert(canUseCharacter(base,save,'heir'));
    save.clearedArenas.push('dongjie');
    assert(canUseArena(base,save,'danxia'));
});

test('音效全局间隔至少 50ms，声音优先级与无素材启停可安全运行', () => {
    const played=[];
    const audio=new AudioManager({playCue:cue=>played.push(cue),playMusic:()=>played.push('music'),stopMusic:()=>played.push('stop')});
    const frame={shot:0,hit:0,pickup:0,critical:0,red:0};
    audio.start();
    audio.update(0,{...frame,shot:1},0);
    audio.update(.024,{...frame,shot:2,hit:1},0);
    audio.update(.049,{...frame,shot:3,hit:2,pickup:1},0);
    audio.update(.051,{...frame,shot:3,hit:2,pickup:1},0);
    audio.stop();
    assert.deepEqual(played,['music','fire','pickup','stop']);
    const silent=new AudioManager({playCue(){},playMusic(){},stopMusic(){}});
    assert.doesNotThrow(()=>{silent.start();silent.update(1,{...frame,red:1},0);silent.stop();});
});

test('微信按胶囊换算顶距，战报权限拒绝后引导设置并复用临时文件', async () => {
    const adapter=new PlatformAdapter(), calls=[];
    let allow=true;
    global.wx={
        getStorageSync() {},
        getMenuButtonBoundingClientRect:()=>({bottom:63}),
        getWindowInfo:()=>({windowWidth:360}),
        createCanvas:()=>({...posterCanvas(),toTempFilePath:opts=>opts.success({tempFilePath:'wxfile://report.png'})}),
        saveImageToPhotosAlbum:opts=>{
            calls.push(opts.filePath);
            if (calls.filter(v=>v===opts.filePath).length % 2 === 1) opts.fail({errMsg:'saveImageToPhotosAlbum:fail auth deny'});
            else opts.success();
        },
        showModal:opts=>{calls.push('modal');opts.success({confirm:true});},
        openSetting:opts=>{calls.push('setting');opts.success({authSetting:{'scope.writePhotosAlbum':allow}});},
    };
    try {
        assert.equal(adapter.getSafeTop(720),142);
        const poster={title:'完美守护',summary:[],weapons:[]};
        assert.match(await adapter.savePoster(poster), /已保存/);
        assert.deepEqual(calls,['wxfile://report.png','modal','setting','wxfile://report.png']);
        allow=false;
        assert.match(await adapter.savePoster(poster), /权限未开启/);
    } finally {delete global.wx;}
    assert.equal(adapter.getSafeTop(720),24);
});

test('微信主包门禁只扣除有效声明的分包，拒绝超 4 MiB 和越界分包', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(),'sg-wechat-test-'));
    try {
        const packageRoot = path.join(folder,'subpackages','skins');
        fs.mkdirSync(packageRoot,{recursive:true});
        fs.writeFileSync(path.join(packageRoot,'index.js'), Buffer.alloc(100000));
        const gameJson=path.join(folder,'game.json');
        fs.writeFileSync(gameJson,JSON.stringify({subpackages:[{name:'skins',root:'subpackages/skins'}]}));
        const gameScript=path.join(folder,'game.js');
        fs.writeFileSync(gameScript,Buffer.alloc(MAIN_LIMIT-fs.statSync(gameJson).size));
        assert.equal(measureWechat(folder).bytes, MAIN_LIMIT);
        fs.appendFileSync(gameScript,'x');
        assert.equal(measureWechat(folder).bytes, MAIN_LIMIT+1);
        fs.writeFileSync(gameJson,JSON.stringify({subpackages:[{root:'../outside'}]}));
        assert.throws(()=>measureWechat(folder),/分包路径/);
    } finally {
        assert.equal(path.dirname(path.resolve(folder)),path.resolve(os.tmpdir()));
        fs.rmSync(folder,{recursive:true,force:true});
    }
});

test('3.8.8 工程的 Canvas 脚本 ID、所有资源 meta 和子包配置能对应', () => {
    const project = path.join(__dirname,'..');
    const read = file => JSON.parse(fs.readFileSync(path.join(project,file),'utf8'));
    assert.equal(read('package.json').creator.version,'3.8.8');
    assert.equal(read('tsconfig.json').extends,'./temp/tsconfig.cocos.json');
    assert.equal(read('tsconfig.json').compilerOptions.strict,true);
    assert.deepEqual(read('settings/v2/packages/project.json').general.designResolution,
        {width:720,height:1280,fitWidth:true,fitHeight:false});
    const engine=read('settings/v2/packages/engine.json').modules.configs.defaultConfig;
    for (const key of ['3d','physics','physics-2d','webview']) assert.equal(engine.cache[key]._value,false);
    for (const key of ['base','2d','graphics','ui','audio']) assert(engine.includeModules.includes(key));

    const scene=read('assets/scenes/Main.scene');
    const sceneMeta=read('assets/scenes/Main.scene.meta');
    assert.equal(scene[scene[0].scene.__id__]._id,sceneMeta.uuid);
    const canvas = scene.find(node => node.__type__==='cc.Node' && node._name==='Canvas');
    const script = canvas._components.map(ref=>scene[ref.__id__]).filter(comp=>!comp.__type__.startsWith('cc.'));
    assert.equal(script.length,1);
    const uuid=read('assets/scripts/GameEntry.ts.meta').uuid.replace(/-/g,'');
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const encoded = uuid.slice(0,5)+uuid.slice(5).match(/.{3}/g).map(group=>{
        const n=parseInt(group,16);
        return alphabet[n >> 6] + alphabet[n & 63];
    }).join('');
    assert.equal(script[0].__type__,encoded);
    assert(['','skins'].includes(script[0].skinBundle));
    const seen=new Set();
    function inspect(dir) {
        for (const item of fs.readdirSync(path.join(project,dir),{withFileTypes:true})) {
            if (item.name.endsWith('.meta')) continue;
            const asset=path.join(dir,item.name);
            const meta=read(asset+'.meta');
            assert.match(meta.uuid,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
            assert(!seen.has(meta.uuid),asset);
            seen.add(meta.uuid);
            if (item.name.endsWith('.json')) assert.equal(meta.ver,'2.0.1');
            if (item.isDirectory()) inspect(asset);
        }
    }
    inspect('assets');
    const {bundleConfigID, bundleName, isBundle}=read('assets/bundles/skins.meta').userData;
    const bundle=read('settings/v2/packages/builder.json').bundleConfig.custom[bundleConfigID].configs;
    assert.equal(isBundle,true);
    assert.equal(bundleName,'skins');
    assert.deepEqual(bundle.miniGame.overwriteSettings.wechatgame,{isRemote:false,compressionType:'subpackage'});
});

test('红咖啡激光贯穿后排并减速，红砂锅持续伤害且范围更大', () => {
    const coffee=create(['student'],{random:()=>.5});
    const first=oneEnemy(coffee.w,'neon',300,300), second=oneEnemy(coffee.w,'kite',-300,-300);
    weapon(coffee.p,coffee.w,'coffee',4);
    const at=weaponAnchor(coffee.p,0,1,coffee.w.time);
    Object.assign(first,{x:at.x+125,y:at.y,hp:1000,maxHp:1000});
    Object.assign(second,{x:at.x+600,y:at.y,hp:1000,maxHp:1000});
    const system=new WeaponSystem(coffee.w);
    system.autoFire(coffee.p,1/60);
    assert(first.hp<1000 && second.hp<1000);
    assert(coffee.w.effects.some(effect=>effect.kind==='beam'));
    system.step(.015);
    assert(first.slowed>0);

    const zoneRadius=tier=>{
        const {w,p}=create(['student'],{random:()=>.5});
        const victim=oneEnemy(w,'neon',300,0);
        w.enemyDefs.get('neon').speed=0;
        victim.hp=10000;
        const shot=w.shot('pot',victim,p.playerId,'pot',tier,w.weaponDefs.get('pot').ranks[tier-1].radius,.01);
        shot.damage=40;
        const weapons=new WeaponSystem(w);
        weapons.step(.025);
        const zone=w.effects[0];
        const afterFirstPulse=victim.hp;
        weapons.step(.34);
        assert(victim.hp<afterFirstPulse);
        return [zone.radius,zone.slow];
    };
    const [baseRadius]=zoneRadius(1), [redRadius,slow]=zoneRadius(4);
    assert(redRadius>baseRadius && slow>0);
});

test('红烧烤签爆炸并留火，红水袖甩出三道音爆，红木鱼使敌人眩晕', () => {
    const {w,p}=create(['student'],{random:()=>.5});
    const victim=oneEnemy(w,'neon',300,300);
    victim.hp=10000;
    const weapons=new WeaponSystem(w);
    victim.x=65;
    victim.y=0;
    const fan=w.shot('fan',p,p.playerId,'skewer',4,5,2);
    fan.damage=25;
    fan.vx=2000;
    weapons.step(.05);
    assert(w.effects.some(effect=>effect.kind==='ember'));
    assert(w.effects.some(effect=>effect.kind==='zone' && effect.weaponId==='skewer'));
    weapon(p,w,'sleeve',4);
    weapons.autoFire(p,1/60);
    assert.equal(w.shots.filter(shot=>shot.kind==='ribbon').length,3);
    const ribbon=w.shots.find(shot=>shot.kind==='ribbon');
    Object.assign(ribbon,{x:victim.x,y:victim.y,vx:0,vy:0});
    weapons.step(.025);
    assert(w.effects.some(effect=>effect.kind==='sound'));
    p.weapons.length=0;
    weapon(p,w,'mallet',4);
    weapons.autoFire(p,1/60);
    assert(victim.stunned>=.55 && victim.pushX>0);
});

test('红飞梭最多连跳八个目标，丹霞红镐把陨石落在存活怪群最密处', () => {
    const chain=create(['student'],{random:()=>.5});
    Object.assign(chain.w.enemyDefs.get('kite'),{speed:0,damage:0});
    for(let i=0;i<9;i++) {
        const target=oneEnemy(chain.w,'neon',-300,600);
        target.typeId='kite';
        Object.assign(target,{x:45+i*53,y:0,hp:1000,maxHp:1000});
    }
    assert.equal(chain.w.enemies.length,9);
    const attack=chain.w.shot('chain',chain.p,chain.p.playerId,'shuttle',4,7,1);
    attack.vx=800;
    attack.damage=30;
    attack.limit=chain.w.weaponDefs.get('shuttle').ranks[3].count;
    const flight=new WeaponSystem(chain.w);
    let maxLinks=0;
    for(let i=0;i<80 && chain.w.shots.length;i++) {
        flight.step(.02);
        maxLinks=Math.max(maxLinks,chain.w.effects.filter(effect=>effect.kind==='link').length);
    }
    assert(maxLinks>0);
    assert.equal(chain.w.enemies.filter(enemy=>enemy.hp<=970).length,8);

    const miner=create(['student'],{random:()=>.5});
    const close=oneEnemy(miner.w,'neon',-330,640);
    const group=[];
    for(let i=0;i<3;i++) {
        const enemy=oneEnemy(miner.w,'lantern',440,640);
        enemy.typeId='kite';
        group.push(enemy);
    }
    Object.assign(close,{x:45,y:8,hp:1000});
    group.forEach((enemy,i)=>Object.assign(enemy,{x:410+i*18,y:390,hp:1000}));
    weapon(miner.p,miner.w,'pickaxe',4);
    const oldHp=group[0].hp;
    const pick=new WeaponSystem(miner.w);
    pick.autoFire(miner.p,1/60);
    const meteor=miner.w.shots.find(shot=>shot.kind==='meteor');
    assert.equal(meteor.toX,410);
    assert.equal(meteor.toY,390);
    pick.step(.5);
    assert(group[0].hp<oldHp);
});
