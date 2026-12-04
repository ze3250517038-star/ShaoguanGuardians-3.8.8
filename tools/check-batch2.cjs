const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const { ShopManager } = require('./core-js/core/ShopManager.js');
const { nextWaveIntel, ultConfig, bondProcConfig } = require('./core-js/core/Rules.js');

const configDir = path.resolve(__dirname, '../assets/resources/config');
const base = Object.fromEntries(
    fs.readdirSync(configDir).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), require(path.join(configDir, f))])
);

function createWorld(characterId = 'student', arenaId = 'dongjie', wave = 1, seed = 42) {
    const cfg = structuredClone(base);
    for (const w of cfg.waves) w.batch = 0;
    let s = seed >>> 0;
    const rng = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const w = new BattleWorld(cfg, arenaId, [{ playerId: 'p0', characterId, archiveCount: 0 }], rng);
    w.wave = wave - 1;
    assert(w.startWave());
    return { cfg, w, p: w.player('p0') };
}

function advance(w, secs, input) {
    const steps = Math.round(secs * 60);
    for (let i = 0; i < steps; i++) {
        if (input) w.submit(input);
        w.step(1 / 60);
    }
}

test('Item 4: 新手学子首波商店提供固定双武器+双Q1提示，刷新或第2波恢复正常随机', () => {
    const { cfg, p } = createWorld('student', 'dongjie', 1);
    p.coins = 100;
    const shop = new ShopManager(cfg, p, () => false, () => 0.3, true);
    shop.open(1);
    assert.equal(shop.slots[0].kind, 'weapon');
    assert.equal(shop.slots[0].dataId, 'coffee');
    assert.equal(shop.slots[1].kind, 'weapon');
    assert.equal(shop.slots[1].dataId, 'book');
    assert.equal(shop.slots[2].kind, 'item');
    assert.equal(shop.slots[3].kind, 'item');
    assert.notEqual(shop.slots[2].dataId, shop.slots[3].dataId);
    assert(shop.slots[2].price <= 8 && shop.slots[3].price <= 8);
    assert(shop.slots.every(s => typeof s.hint === 'string' && s.hint.length > 0));

    shop.roll();
    assert(shop.slots.every(s => s.hint === undefined));

    // 第二波直接 open(2) 也不再使用引导货架
    const second = new ShopManager(cfg, p, () => false, () => 0.3, true);
    second.open(2);
    assert(second.slots.every(s => s.hint === undefined));
});

test('Item 5: nextWaveIntel 准确读取波次与地图配置，区分第 6/9/12 波及双图 Boss', () => {
    const w6 = nextWaveIntel(base, 'dongjie', 5);
    assert.equal(w6.nextWave, 6);
    assert.equal(w6.grade, 'elite');
    assert(w6.enemies.includes('巡街铜狮'));

    const w9 = nextWaveIntel(base, 'dongjie', 8);
    assert.equal(w9.nextWave, 9);
    assert.equal(w9.grade, 'elite');
    assert(w9.enemies.includes('巡街铜狮') && w9.enemies.includes('瑶岭鼓将'));

    const dj12 = nextWaveIntel(base, 'dongjie', 11);
    const dx12 = nextWaveIntel(base, 'danxia', 11);
    assert.equal(dj12.grade, 'boss');
    assert.equal(dx12.grade, 'boss');
    assert(dj12.headline.includes('霓虹夜行醒狮王'));
    assert(dx12.headline.includes('赤岩山岳巨灵'));
    assert.notEqual(dj12.tip, dx12.tip);

    const dx1 = nextWaveIntel(base, 'danxia', 0);
    assert.equal(dx1.grade, 'normal');
    assert(dx1.enemies.includes('赤岩苔团'));
    assert.equal(nextWaveIntel(base, 'dongjie', 12), undefined);
});

test('Item 6: 绝技分化 — 学子减速尾迹、花旦二段清弹、武林传人消弹叠层强化锤击', () => {
    // 1. 学子移动尾迹
    const s = createWorld('student');
    s.p.weapons.length = 0;
    s.w.warn('neon', { x: 250, y: 0 });
    advance(s.w, 1.25);
    const foe = s.w.enemies[0];
    s.w.enemyDefs.get(foe.typeId).speed = 0;
    foe.hp = foe.maxHp = 5000;
    assert(s.w.activateUlt('p0'));
    advance(s.w, 0.35, { playerId: 'p0', moveX: 1, moveY: 0 });
    const trail = s.w.effects.find(f => f.weaponId === 'ult:trail');
    assert(trail && trail.kind === 'zone');
    foe.x = trail.x; foe.y = trail.y;
    advance(s.w, 0.35);
    assert(foe.slowed > 0);
    assert(foe.hp < 5000);

    // 2. 花旦二段延迟声波清弹
    const d = createWorld('diva');
    d.p.weapons.length = 0;
    assert(d.w.activateUlt('p0'));
    const lateShot = d.w.shot('hostile', { x: d.p.x + 120, y: d.p.y }, '', 'lantern', 1, 6, 3);
    const delay = ultConfig(d.cfg).opera.echoDelay;
    advance(d.w, delay + 0.1);
    assert.equal(lateShot.remaining, 0);
    assert(d.w.effects.some(f => f.weaponId === 'ult:echo' && f.kind === 'sound'));

    // 3. 武林传人消弹叠层上限 3 层并在下次锤击消耗放大击退
    const h = createWorld('heir');
    h.p.weapons = [{ uid: 1, weaponId: 'mallet', tier: 1, cooldown: 5, paid: 9 }];
    for (let i = 0; i < 5; i++) {
        const b = h.w.shot('hostile', { x: h.p.x + 60 + i * 10, y: h.p.y }, '', 'lantern', 1, 6, 3);
        b.vx = 0; b.vy = 0;
    }
    assert(h.w.activateUlt('p0'));
    assert.equal(h.p.ultCharges, 3);

    h.w.warn('neon', { x: 250, y: 0 });
    advance(h.w, 1.25);
    const target = h.w.enemies[0];
    h.w.enemyDefs.get(target.typeId).speed = 0;
    target.x = h.p.x + 80; target.y = h.p.y;
    target.hp = target.maxHp = 5000;
    target.pushX = 0;
    h.p.weapons[0].cooldown = 0;
    h.w.step(1 / 30);
    assert.equal(h.p.ultCharges, 0);
    assert(h.w.effects.some(f => f.weaponId === 'ult:counter'));
    const boostedPush = target.pushX;

    // 对照 0 层锤击
    target.pushX = 0;
    h.p.weapons[0].cooldown = 0;
    h.w.step(1 / 30);
    assert(boostedPush > target.pushX * 2);
});

test('Item 7: 校园 4 件连续移动追加光束；山野 4 件击退撞墙碎岩且有冷却防递归', () => {
    // 校园 4 件
    const c = createWorld('student');
    c.p.weapons = Array.from({ length: 4 }, (_, i) => ({ uid: i + 1, weaponId: 'coffee', tier: 1, cooldown: 99, paid: 8 }));
    c.w.warn('neon', { x: 260, y: 0 });
    advance(c.w, 1.25);
    const foe = c.w.enemies[0];
    c.w.enemyDefs.get(foe.typeId).speed = 0;
    foe.x = c.p.x; foe.y = c.p.y + 380;
    foe.hp = foe.maxHp = 5000;
    const bp = bondProcConfig(c.cfg);
    advance(c.w, bp.campus.moveSeconds + 0.05, { playerId: 'p0', moveX: 0, moveY: 1 });
    assert(c.w.effects.some(f => f.weaponId === 'bond:campus' && f.kind === 'beam'));
    const hpAfterFirst = foe.hp;
    assert(hpAfterFirst < 5000);
    // 冷却内继续移动不会立刻再次触发
    advance(c.w, 0.5, { playerId: 'p0', moveX: 0, moveY: 1 });
    assert.equal(foe.hp, hpAfterFirst);

    // 山野 4 件
    const m = createWorld('heir');
    m.p.weapons = Array.from({ length: 4 }, (_, i) => ({ uid: i + 1, weaponId: 'mallet', tier: 1, cooldown: 99, paid: 9 }));
    const wallX = m.w.arena.width / 2 - 20;
    m.w.warn('neon', { x: wallX - 10, y: 0 });
    advance(m.w, 1.25);
    const e = m.w.enemies[0];
    m.w.enemyDefs.get(e.typeId).speed = 0;
    e.hp = e.maxHp = 5000;
    e.x = wallX;
    m.p.x = wallX - 60; m.p.y = 0;
    m.w.hit(m.p, e, 10, 'mallet', 100, false, true);
    advance(m.w, 0.05);
    assert.equal(m.w.effects.filter(f => f.weaponId === 'bond:mountain').length, 1);
    assert(m.w.floats.some(f => f.text === '碎岩!'));
    // 冷却内再次撞墙不会重复触发
    m.w.hit(m.p, e, 10, 'mallet', 100, false, true);
    advance(m.w, 0.05);
    assert.equal(m.w.effects.filter(f => f.weaponId === 'bond:mountain').length, 1);
});

test('Item 8: 东街柠檬茶摊回血与跳过、丹霞双果互斥与避让 Boss 预警区', () => {
    // 东街茶摊回血 & 跳过超时
    const dj = createWorld('student', 'dongjie', 1);
    dj.p.hp = 30;
    assert(dj.w.spawnArenaEvent());
    assert.equal(dj.w.arenaEvents.length, 1);
    const stall = dj.w.arenaEvents[0];
    assert.equal(stall.kind, 'teaHeal');
    dj.p.x = stall.x; dj.p.y = stall.y;
    advance(dj.w, 0.05);
    assert(dj.p.hp > 45);
    assert.equal(dj.w.arenaEvents.length, 0);

    // 跳过自然过期
    assert(dj.w.spawnArenaEvent());
    assert.equal(dj.w.arenaEvents.length, 1);
    advance(dj.w, 11.5);
    assert.equal(dj.w.arenaEvents.length, 0);

    // 丹霞双生灵果互斥：拿近果 -> 两个都消失并给币；拿远果 -> 两个都消失并回血
    const dx = createWorld('student', 'danxia', 12);
    // 在玩家正右方放置大量预警测试安全避让
    dx.w.warn('neon', { x: dx.p.x + 160, y: dx.p.y });
    assert(dx.w.spawnArenaEvent());
    assert.equal(dx.w.arenaEvents.length, 2);
    const coinsEv = dx.w.arenaEvents.find(e => e.kind === 'fruitCoins');
    const healEv = dx.w.arenaEvents.find(e => e.kind === 'fruitHeal');
    assert(coinsEv && healEv && coinsEv.groupId === healEv.groupId);
    assert(Math.hypot(coinsEv.x - healEv.x, coinsEv.y - healEv.y) >= 138);
    assert(Math.hypot(coinsEv.x - dx.w.warnings[0].x, coinsEv.y - dx.w.warnings[0].y) >= 90);

    const beforeCoins = dx.p.coins;
    dx.p.x = coinsEv.x; dx.p.y = coinsEv.y;
    advance(dx.w, 0.05);
    assert.equal(dx.p.coins, beforeCoins + 12);
    assert.equal(dx.w.arenaEvents.length, 0);

    // 再生成一次测试远果治疗
    assert(dx.w.spawnArenaEvent());
    const far = dx.w.arenaEvents.find(e => e.kind === 'fruitHeal');
    dx.p.hp = 20;
    dx.p.x = far.x; dx.p.y = far.y;
    advance(dx.w, 0.05);
    assert(dx.p.hp > 40);
    assert.equal(dx.w.arenaEvents.length, 0);
});
