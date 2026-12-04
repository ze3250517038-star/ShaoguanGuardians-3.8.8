const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const { ShopManager } = require('./core-js/core/ShopManager.js');
const { light, weaponName } = require('./core-js/core/Rules.js');
const { freshSave } = require('./core-js/platform/PlatformAdapter.js');
const { run: simRun, runSuite } = require('./balance-sim.cjs');

const configDir = path.resolve(__dirname, '../assets/resources/config');
const base = Object.fromEntries(
    fs.readdirSync(configDir).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), require(path.join(configDir, f))])
);

function createShop(coins = 500, weaponSpecs = []) {
    const cfg = structuredClone(base);
    const w = new BattleWorld(cfg, 'dongjie', [{ playerId: 'p0', characterId: 'student', archiveCount: 0 }], () => 0.5);
    const p = w.player('p0');
    p.weapons = weaponSpecs.map(([weaponId, tier, paid], idx) => ({
        uid: idx + 1,
        weaponId,
        tier,
        cooldown: 0.5,
        paid: paid ?? cfg.weapons.find(d => d.id === weaponId).ranks[tier - 1].price,
    }));
    p.coins = coins;
    const save = freshSave();
    const shop = new ShopManager(cfg, p, (page, id) => light(save, cfg, page, id), () => 0.5);
    shop.open(1);
    return { cfg, w, p, save, shop };
}

const offer = (dataId, kind = 'weapon', tier = 1, price = 10) => ({
    dataId, kind, tier, price, locked: false, sold: false,
});

test('满槽 buyAndMerge 单次扣费、保持 6 槽、升阶并正确累计回收价值', () => {
    const { p, shop } = createShop(100, [
        ['coffee', 1, 8], ['book', 1, 9], ['sleeve', 1, 9],
        ['shuttle', 1, 10], ['skewer', 1, 9], ['mallet', 1, 9],
    ]);
    shop.slots[0] = offer('coffee', 'weapon', 1, 11);
    assert.equal(shop.canBuy(0), false);
    assert.equal(shop.mergeTarget(0)?.uid, 1);
    assert.equal(shop.canBuyAndMerge(0), true);

    const res = shop.buyAndMerge(0);
    assert.equal(res.ok, true);
    assert.equal(res.targetUid, 1);
    assert.equal(p.coins, 89);
    assert.equal(p.weapons.length, 6);
    assert.equal(p.weapons[0].tier, 2);
    assert.equal(p.weapons[0].paid, 19);
    assert.equal(p.weapons[0].cooldown, 0);
    assert.equal(shop.slots[0].sold, true);
    assert.equal(shop.canBuyAndMerge(0), false);

    // 连续双击同一格子不得二次扣费或再次升阶
    const second = shop.buyAndMerge(0);
    assert.equal(second.ok, false);
    assert.equal(p.coins, 89);
    assert.equal(p.weapons[0].tier, 2);

    // 回收价按 (oldPaid + slotPrice) * 0.5 向下取整
    const sellMsg = shop.sell(1);
    assert.match(sellMsg, /9 灵气/);
    assert.equal(p.coins, 98);
});

test('满槽 buyAndMerge 升至红阶解锁 wonders 图鉴，且第 4 格售空送免费刷新', () => {
    const { cfg, p, save, shop } = createShop(300, [
        ['book', 3, 44], ['coffee', 1, 8], ['sleeve', 1, 9],
        ['shuttle', 1, 10], ['skewer', 1, 9], ['mallet', 1, 9],
    ]);
    shop.slots = [
        offer('pass', 'item', 1, 8),
        offer('oyster', 'item', 1, 8),
        offer('poems', 'item', 1, 8),
        offer('book', 'weapon', 3, 45),
    ];
    for (let i = 0; i < 3; i++) shop.buy(i);
    assert.equal(shop.freeRolls, 0);

    const res = shop.buyAndMerge(3);
    const redName = weaponName(cfg, 'book', 4);
    assert.equal(res.ok, true);
    assert.equal(res.awakening, redName);
    assert.equal(res.targetUid, 1);
    assert.equal(p.weapons.length, 6);
    assert.equal(p.weapons[0].tier, 4);
    assert.equal(p.weapons[0].paid, 89);
    assert.deepEqual(save.lit, ['lo.pass', 'lo.oyster', 'lo.poems', 'wo.book']);
    assert.equal(shop.freeRolls, 1);

    // 红武不可再次作为 mergeTarget
    shop.slots[0] = offer('book', 'weapon', 4, 88);
    assert.equal(shop.mergeTarget(0), undefined);
    assert.equal(shop.canBuyAndMerge(0), false);
});

test('灵气不足、非武器、未满槽及闭店时 buyAndMerge 干净拒绝', () => {
    const full = createShop(10, [
        ['coffee', 1, 8], ['book', 1, 9], ['sleeve', 1, 9],
        ['shuttle', 1, 10], ['skewer', 1, 9], ['mallet', 1, 9],
    ]);
    full.shop.slots[0] = offer('coffee', 'weapon', 1, 15);
    full.shop.slots[1] = offer('pass', 'item', 1, 8);
    assert.equal(full.shop.canBuyAndMerge(0), false);
    assert.equal(full.shop.buyAndMerge(0).ok, false);
    assert.equal(full.p.coins, 10);
    assert.equal(full.p.weapons[0].tier, 1);
    assert.equal(full.shop.slots[0].sold, false);

    assert.equal(full.shop.buyAndMerge(1).ok, false);
    assert.equal(full.p.coins, 10);

    full.p.coins = 100;
    full.shop.close();
    assert.equal(full.shop.buyAndMerge(0).ok, false);
    assert.equal(full.p.coins, 100);

    // 少于 6 槽时仍允许普通 buy() 买成第 2 把同名武器，而 buyAndMerge 拒绝
    const partial = createShop(100, [['coffee', 1, 8]]);
    partial.shop.slots[0] = offer('coffee', 'weapon', 1, 8);
    assert.equal(partial.shop.canBuy(0), true);
    assert.equal(partial.shop.canBuyAndMerge(0), false);
    assert.equal(partial.shop.buyAndMerge(0).ok, false);
    assert.equal(partial.shop.buy(0), '已购入');
    assert.equal(partial.p.weapons.length, 2);
});

test('balance-sim.cjs 每次升级仅从 shop.choices() 四选一中挑选，且运行 24 局双策略汇总', () => {
    const origChoices = ShopManager.prototype.choices;
    const origApply = BattleWorld.prototype.applyUpgrade;
    let lastPool = null;
    let checkedUpgrades = 0;

    ShopManager.prototype.choices = function (...args) {
        lastPool = origChoices.apply(this, args);
        assert.equal(lastPool.length, 4);
        assert.equal(new Set(lastPool).size, 4);
        return lastPool;
    };
    BattleWorld.prototype.applyUpgrade = function (playerId, key) {
        if (this.phase === 'break') {
            assert(Array.isArray(lastPool) && lastPool.includes(key),
                `upgrade ${key} was not picked from shop.choices() pool ${JSON.stringify(lastPool)}`);
            checkedUpgrades++;
            lastPool = null;
        }
        return origApply.call(this, playerId, key);
    };

    try {
        const resOff = simRun(1311, 'student', 'dongjie', 'offense');
        const resSurv = simRun(1311, 'heir', 'danxia', 'survival');
        assert(checkedUpgrades >= 20);
        assert.equal(resOff.strategy, 'offense');
        assert.equal(resSurv.strategy, 'survival');
    } finally {
        ShopManager.prototype.choices = origChoices;
        BattleWorld.prototype.applyUpgrade = origApply;
    }

    const suite = runSuite();
    assert.equal(suite.runs.length, 24);
    assert.equal(suite.summary.length, 12);
    for (const r of suite.runs) {
        assert(['perfect', 'victory', 'defeat'].includes(r.clearType));
        assert(r.deathWave === null || (r.deathWave >= 1 && r.deathWave <= 12));
        assert(r.firstRedWave === null || (r.firstRedWave >= 1 && r.firstRedWave <= 12));
    }
});
