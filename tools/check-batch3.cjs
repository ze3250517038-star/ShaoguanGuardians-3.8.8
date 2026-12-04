const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const { ShopManager } = require('./core-js/core/ShopManager.js');
const { WeaponSystem } = require('./core-js/core/WeaponSystem.js');
const { summarizeResult } = require('./core-js/core/Rules.js');
const { PlatformAdapter, freshSave } = require('./core-js/platform/PlatformAdapter.js');

const configDir = path.resolve(__dirname, '../assets/resources/config');
const base = Object.fromEntries(
    fs.readdirSync(configDir).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), require(path.join(configDir, f))])
);

function advance(w, secs) {
    for (let i = 0; i < Math.round(secs * 60); i++) w.step(1 / 60);
}

test('Item 9: 断点保存/恢复在 H5 与微信隔离存储下完整还原状态，防重复刷新与奖励，坏数据拒绝且不影响旧档案', () => {
    const cfg = structuredClone(base);
    for (const wave of cfg.waves) wave.batch = 0;

    // 1. 构造一局到第 4 波休整的存档与商店状态
    const w = new BattleWorld(cfg, 'danxia', [{ playerId: 'p0', characterId: 'diva', archiveCount: 5 }], () => 0.5);
    w.wave = 3;
    assert(w.startWave());
    const p = w.player('p0');
    p.coins = 180;
    p.hp = 63;
    p.xp = 9;
    p.level = 5;
    p.kills = 77;
    p.crits = 4;
    p.hurtCount = 2;
    p.ult = 42;
    p.pendingUpgrades = 2;
    p.normalBoxes = 1;
    p.goldBoxes = 1;
    p.weapons = [
        { uid: 1, weaponId: 'sleeve', tier: 2, cooldown: 0.4, paid: 21 },
        { uid: 2, weaponId: 'shuttle', tier: 1, cooldown: 0.2, paid: 10 },
    ];
    p.damageBySource = { sleeve: 1234, __ult__: 210 };
    p.lastHurtSource = 'stone';
    w.left = 0.01;
    w.step(0.02);
    assert.equal(w.phase, 'break');
    while (p.pendingUpgrades > 0) w.applyUpgrade('p0', 'damage');

    const shop = new ShopManager(cfg, p, () => true, () => 0.5);
    shop.open(w.wave);
    shop.toggleLock(0);
    shop.roll();
    shop.buy(1);
    const feeBeforeSave = shop.fee;
    const snap = shop.exportState();
    const cp = w.exportCheckpoint('p0', snap);

    // 2. H5 localStorage 隔离测试（不覆盖 profile save）
    const adapter = new PlatformAdapter();
    const mem = new Map();
    global.localStorage = {
        getItem: k => mem.get(k) ?? null,
        setItem: (k, v) => mem.set(k, v),
        removeItem: k => mem.delete(k),
    };
    try {
        const legacyProfile = { version: 1, lit: ['sp.neon'], clearedArenas: ['dongjie'], bestWave: 7 };
        assert(adapter.save(legacyProfile));
        assert(adapter.saveCheckpoint(cp));
        assert.deepEqual(adapter.load(cfg), legacyProfile);

        const loaded = adapter.loadCheckpoint(cfg);
        assert.deepEqual(loaded, cp);

        // 恢复世界与商店，重复 open(loaded.wave) 不可刷新或白送免费刷新
        const rw = BattleWorld.restoreCheckpoint(cfg, loaded, 'p0');
        const rp = rw.player('p0');
        const rShop = new ShopManager(cfg, rp, () => true, () => 0.5);
        rShop.restoreState(loaded.shop);
        assert.equal(rw.phase, 'break');
        assert.equal(rw.wave, cp.wave);
        assert.equal(rw.arena.id, 'danxia');
        assert.equal(rw.bag, cp.bag);
        assert.equal(rp.hp, cp.player.hp);
        assert.equal(rp.coins, cp.player.coins);
        assert.equal(rp.pendingUpgrades, 0);
        assert.equal(rp.normalBoxes, 0);
        assert.equal(rp.goldBoxes, 0);
        assert.equal(rp.weapons.length, cp.player.weapons.length);
        assert.deepEqual(rp.weapons, cp.player.weapons);
        assert.deepEqual(rp.damageBySource, cp.player.damageBySource);
        assert.equal(rp.lastHurtSource, 'stone');
        assert.equal(rShop.fee, feeBeforeSave);
        assert.deepEqual(rShop.slots, snap.slots);
        const slotsBeforeReopen = JSON.stringify(rShop.slots);
        rShop.open(loaded.wave);
        assert.equal(JSON.stringify(rShop.slots), slotsBeforeReopen);
        assert.equal(rShop.fee, feeBeforeSave);

        // 损坏断点被拒绝
        mem.set('sg.guardians.resume.v1', '{"version":1,"arenaId":"bad","wave":99}');
        assert.equal(adapter.loadCheckpoint(cfg), undefined);
        mem.set('sg.guardians.resume.v1', '{broken');
        assert.equal(adapter.loadCheckpoint(cfg), undefined);
        assert.deepEqual(adapter.load(cfg), legacyProfile);

        adapter.clearCheckpoint();
        assert.equal(adapter.loadCheckpoint(cfg), undefined);
    } finally {
        delete global.localStorage;
    }

    // 3. WeChat storage mock 测试
    global.wx = {
        getStorageSync: k => mem.get('wx/' + k),
        setStorageSync: (k, v) => mem.set('wx/' + k, v),
        removeStorageSync: k => mem.delete('wx/' + k),
    };
    try {
        assert(adapter.saveCheckpoint(cp));
        assert.equal(adapter.loadCheckpoint(cfg).wave, cp.wave);
        adapter.clearCheckpoint();
        assert.equal(adapter.loadCheckpoint(cfg), undefined);
    } finally {
        delete global.wx;
    }
});

test('Item 10: 有效伤害上限封顶与同武器合并、闪避不覆盖受击来源、真实受击与结算复盘', () => {
    const cfg = structuredClone(base);
    for (const wave of cfg.waves) wave.batch = 0;

    // 1. 溢伤封顶、同武器跨槽/阶合并、绝技单独统计
    const w = new BattleWorld(cfg, 'dongjie', [{ playerId: 'p0', characterId: 'student', archiveCount: 0 }], () => 0.99);
    assert(w.startWave());
    const p = w.player('p0');
    p.weapons = [
        { uid: 1, weaponId: 'coffee', tier: 1, cooldown: 99, paid: 8 },
        { uid: 2, weaponId: 'coffee', tier: 3, cooldown: 99, paid: 40 },
    ];
    w.warn('neon', { x: 260, y: 0 });
    advance(w, 1.25);
    const foe = w.enemies[0];
    foe.hp = foe.maxHp = 15;
    w.hit(p, foe, 999, 'coffee', 0, false, false);
    assert.equal(p.damageBySource.coffee, 15);

    w.warn('kite', { x: -260, y: 0 });
    advance(w, 1.25);
    const foe2 = w.enemies[0];
    foe2.hp = foe2.maxHp = 20;
    w.hit(p, foe2, 50, 'coffee', 0, false, false);
    assert.equal(p.damageBySource.coffee, 35);

    w.warn('neon', { x: p.x + 160, y: p.y });
    advance(w, 1.25);
    w.enemies[0].hp = w.enemies[0].maxHp = 18;
    w.enemies[0].x = p.x + 120; w.enemies[0].y = p.y;
    assert(w.activateUlt('p0'));
    assert.equal(p.damageBySource.__ult__, 18);

    // 2. 闪避不改写 lastHurtSource；真实弹幕/怪物/Boss命中改写 lastHurtSource
    const dodgeWorld = new BattleWorld(cfg, 'dongjie', [{ playerId: 'p0', characterId: 'heir', archiveCount: 0 }], () => 0);
    assert(dodgeWorld.startWave());
    const dp = dodgeWorld.player('p0');
    dp.base.defenseDodge = 100;
    dodgeWorld.hurt(dp, 15, 'kite');
    assert.equal(dp.hurtCount, 0);
    assert.equal(dp.lastHurtSource, '');

    const hitWorld = new BattleWorld(cfg, 'dongjie', [{ playerId: 'p0', characterId: 'student', archiveCount: 0 }], () => 0.99);
    assert(hitWorld.startWave());
    const hp = hitWorld.player('p0');
    const shot = hitWorld.shot('hostile', { x: hp.x, y: hp.y }, '', 'lantern', 1, 8, 2);
    shot.damage = 10;
    new WeaponSystem(hitWorld).step(1 / 60);
    assert.equal(hp.hurtCount, 1);
    assert.equal(hp.lastHurtSource, 'lantern');

    // 3. summarizeResult 覆盖无伤、零武器伤害（含/不含绝技）、最近目标、全满达成
    const zeroSave = freshSave();
    const zeroInsights = summarizeResult(cfg, zeroSave, { hurtCount: 0, damageBySource: {}, lastHurtSource: '' });
    assert.equal(zeroInsights.topWeaponLine, '最高输出：本局暂无有效武器伤害');
    assert.equal(zeroInsights.lastHurtLine, '最后受击：本局无伤');
    assert(zeroInsights.nextGoalLine.includes('丹霞赤壁观景台'));

    const ultOnly = summarizeResult(cfg, zeroSave, { hurtCount: 0, damageBySource: { __ult__: 88 }, lastHurtSource: '' });
    assert.equal(ultOnly.topWeaponLine, '最高输出：暂无武器伤害（绝技 88）');

    const normalInsight = summarizeResult(cfg, { version: 1, lit: zeroSave.lit, clearedArenas: ['dongjie'], bestWave: 12 }, p);
    assert(normalInsight.topWeaponLine.includes('冰美式飞弹 35') && normalInsight.topWeaponLine.includes('绝技 18'));
    assert(normalInsight.nextGoalLine.includes('粤剧花旦'));

    const hurtInsight = summarizeResult(cfg, zeroSave, hp);
    assert.equal(hurtInsight.lastHurtLine, '最后受击：骑楼灯笼');

    const fullSave = {
        version: 1,
        lit: cfg.codex.map(c => c.id),
        clearedArenas: cfg.arenas.map(a => a.id),
        bestWave: 12,
    };
    const fullInsight = summarizeResult(cfg, fullSave, p);
    assert.equal(fullInsight.nextGoalLine, '下步目标：全角色、全场地与 42 项图鉴已全部达成');
});
