// 自动风筝 + 自动强化的 12 波平衡冒烟测试（不参与发布，只用于验收）。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const { ShopManager } = require('./core-js/core/ShopManager.js');

const dir = path.resolve(__dirname, '../assets/resources/config');
const base = Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), require(path.join(dir, f))]));
const dt = 1 / 30;

const STRATEGY_PREFS = {
    offense: {
        upgrades: ['damage', 'attackSpeed', 'critRate', 'moveSpeed', 'maxHp', 'luckHarvest', 'defenseDodge', 'regen'],
        itemWeights: { damage: 3, attackSpeed: 3, critRate: 2.5, moveSpeed: 1.5, luckHarvest: 1.2, maxHp: 0.8, defenseDodge: 0.8, regen: 0.6 },
        weaponTags: { heritage: 1.3, campus: 1.25, food: 1.0, mountain: 0.95 },
    },
    survival: {
        upgrades: ['maxHp', 'defenseDodge', 'regen', 'moveSpeed', 'damage', 'attackSpeed', 'luckHarvest', 'critRate'],
        itemWeights: { maxHp: 3, defenseDodge: 3, regen: 2.5, moveSpeed: 1.8, luckHarvest: 1.2, damage: 1.0, attackSpeed: 0.9, critRate: 0.7 },
        weaponTags: { food: 1.35, mountain: 1.3, campus: 1.0, heritage: 0.95 },
    },
};

function run(seed, character = 'student', arena = 'dongjie', strategy = 'offense') {
    const cfg = structuredClone(base);
    const strat = STRATEGY_PREFS[strategy] || STRATEGY_PREFS.offense;
    let s = seed >>> 0;
    const rng = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const world = new BattleWorld(cfg, arena, [{ playerId: 'p0', characterId: character, archiveCount: 0 }], rng);
    const shop = new ShopManager(cfg, world.player('p0'), () => true, rng);
    let elapsed = 0, upgrades = 0, purchases = 0, buyMerges = 0, ults = 0, breaks = 0;
    let firstRedWave = null;
    const p = world.player('p0');
    const bounds = 430;
    const itemById = new Map(cfg.items.map(it => [it.id, it]));
    const weaponById = new Map(cfg.weapons.map(w => [w.id, w]));

    function checkRed() {
        if (firstRedWave === null && p.weapons.some(w => w.tier === 4)) {
            firstRedWave = world.wave;
        }
    }

    function think() {
        const near = world.enemies
            .filter(e => e.hp > 0)
            .map(e => ({ e, d: Math.hypot(e.x - p.x, e.y - p.y) }))
            .sort((a, b) => a.d - b.d)[0];
        let dx = 0, dy = 0;
        if (near) {
            const d = Math.max(1, near.d);
            dx += (p.x - near.e.x) / d;
            dy += (p.y - near.e.y) / d;
            if (near.d < 260) {
                dx += (p.x - near.e.x) / d * 0.7;
                dy += (p.y - near.e.y) / d * 0.7;
            }
        }
        const drop = world.drops.map(d => ({ d, dist: Math.hypot(d.x - p.x, d.y - p.y) })).sort((a, b) => a.dist - b.dist)[0];
        if (drop && (!near || near.d > 170) && drop.dist < 240) {
            dx += (drop.d.x - p.x) / Math.max(1, drop.dist) * 0.45;
            dy += (drop.d.y - p.y) / Math.max(1, drop.dist) * 0.45;
        }
        dx += -p.x / (bounds * 4);
        dy += -p.y / (bounds * 4);
        const n = Math.max(1, Math.hypot(dx, dy));
        world.submit({ playerId: 'p0', moveX: dx / n, moveY: dy / n });
    }

    function chooseUpgrade() {
        while (p.pendingUpgrades > 0) {
            const pool = shop.choices();
            const key = strat.upgrades.find(k => pool.includes(k)) || pool[0];
            assert(pool.includes(key), 'upgrade key must come from shop.choices()');
            if (!world.applyUpgrade('p0', key)) break;
            upgrades++;
        }
    }

    function scoreSlot(slot) {
        if (slot.sold) return -1;
        if (slot.kind === 'weapon') {
            const w = weaponById.get(slot.dataId);
            const hasPair = p.weapons.some(owned => owned.weaponId === slot.dataId && owned.tier === slot.tier && owned.tier < 4);
            const tagWeight = (strat.weaponTags[w.tag] || 1) + (hasPair ? 1.5 : 0);
            return 100 + tagWeight * 10 - slot.price * 0.1;
        }
        const it = itemById.get(slot.dataId);
        let score = 0;
        for (const k of Object.keys(it.bonus)) score += strat.itemWeights[k] || 1;
        return score * 10 - slot.price * 0.05;
    }

    function buyPass() {
        const order = shop.slots
            .map((slot, i) => ({ slot, i, score: scoreSlot(slot) }))
            .sort((a, b) => b.score - a.score);
        for (const { i } of order) {
            if (shop.canBuy(i)) {
                if (shop.buy(i) === '已购入' || shop.slots[i].sold) purchases++;
            } else if (shop.canBuyAndMerge(i)) {
                const res = shop.buyAndMerge(i);
                if (res.ok) {
                    purchases++;
                    buyMerges++;
                }
            }
        }
    }

    function mergeAll() {
        let merged = true;
        while (merged) {
            merged = false;
            for (let i = 0; i < p.weapons.length; i++) {
                const res = shop.merge(p.weapons[i].uid);
                if (res.message.startsWith('合成成功')) {
                    merged = true;
                    break;
                }
            }
        }
    }

    function shopStep() {
        while (p.goldBoxes > 0) shop.openBox(true);
        while (p.normalBoxes > 0) shop.openBox(false);
        shop.open(world.wave);
        mergeAll();
        buyPass();
        mergeAll();
        if (shop.canRoll && (shop.freeRolls > 0 || p.coins >= shop.fee + 12)) {
            shop.roll();
            buyPass();
            mergeAll();
        }
        if (shop.canRoll && (shop.freeRolls > 0 || p.coins >= shop.fee + 22)) {
            shop.roll();
            buyPass();
            mergeAll();
        }
        shop.close();
        checkRed();
    }

    if (!world.startWave()) throw new Error('start failed');
    while (world.phase === 'battle' && elapsed < 460) {
        think();
        if (p.ult >= 100 && world.enemies.some(e => Math.hypot(e.x - p.x, e.y - p.y) < 245)) {
            if (world.activateUlt('p0')) ults++;
        }
        world.step(dt);
        elapsed += dt;
        if (world.phase === 'break') {
            breaks++;
            chooseUpgrade();
            if (world.wave < cfg.waves.length) shopStep();
            if (!world.startWave()) break;
        }
    }
    checkRed();
    const deathWave = world.phase === 'defeat' ? world.wave : null;
    const clearType = world.phase === 'perfect' ? 'perfect' : world.phase === 'victory' ? 'victory' : 'defeat';
    return {
        seed, character, arena, strategy, phase: world.phase, clearType,
        deathWave, wave: world.wave, time: +elapsed.toFixed(1), level: p.level,
        hp: +p.hp.toFixed(1), kills: p.kills, coins: p.coins, weapons: p.weapons.length,
        upgrades, purchases, buyMerges, ults, breaks, firstRedWave,
        bossHp: world.enemies.filter(e => e.maxHp > 1000).map(e => Math.round(e.hp)),
    };
}

function runSuite() {
    const runs = [];
    const characters = ['student', 'diva', 'heir'];
    const arenas = ['dongjie', 'danxia'];
    const strategies = ['offense', 'survival'];
    const seeds = [1311, 1388];
    for (const character of characters) {
        for (const arena of arenas) {
            for (const strategy of strategies) {
                for (const seed of seeds) {
                    runs.push(run(seed, character, arena, strategy));
                }
            }
        }
    }
    const summary = [];
    for (const character of characters) {
        for (const arena of arenas) {
            for (const strategy of strategies) {
                const group = runs.filter(r => r.character === character && r.arena === arena && r.strategy === strategy);
                const avg = fn => +(group.reduce((s, r) => s + fn(r), 0) / group.length).toFixed(1);
                const reds = group.map(r => r.firstRedWave).filter(v => v !== null);
                const deaths = group.map(r => r.deathWave).filter(v => v !== null);
                summary.push({
                    character, arena, strategy,
                    clears: group.filter(r => r.clearType !== 'defeat').length + '/' + group.length,
                    clearTypes: group.map(r => r.clearType),
                    deathWaves: deaths.length ? deaths : null,
                    avgUlts: avg(r => r.ults),
                    firstRedWave: reds.length ? Math.min(...reds) : null,
                    avgHp: avg(r => r.hp),
                    avgTime: avg(r => r.time),
                    avgPurchases: avg(r => r.purchases),
                    avgBuyMerges: avg(r => r.buyMerges),
                });
            }
        }
    }
    return { runs, summary };
}

if (require.main === module) {
    console.log(JSON.stringify(runSuite(), null, 2));
}

module.exports = { run, runSuite };
