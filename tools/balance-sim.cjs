// 自动风筝 + 自动强化的 12 波平衡冒烟测试（不参与发布，只用于验收）。
const fs = require('node:fs');
const path = require('node:path');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const { ShopManager } = require('./core-js/core/ShopManager.js');
const { buildStats } = require('./core-js/core/Rules.js');

const dir = path.resolve(__dirname, '../assets/resources/config');
const base = Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), require(path.join(dir, f))]));
const dt = 1 / 30;

function run(seed, character = 'student', arena = 'dongjie') {
    const cfg = structuredClone(base);
    let s = seed >>> 0;
    const rng = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const world = new BattleWorld(cfg, arena, [{ playerId: 'p0', characterId: character, archiveCount: 2 }], rng);
    const shop = new ShopManager(cfg, world.player('p0'), () => true, rng);
    let elapsed = 0, upgrades = 0, purchases = 0, ults = 0, breaks = 0;
    const p = world.player('p0');
    const pref = ['damage', 'attackSpeed', 'maxHp', 'moveSpeed', 'critRate', 'defenseDodge', 'regen', 'luckHarvest'];
    const bounds = 430;

    function think() {
        const near = world.enemies
            .filter(e => e.hp > 0)
            .map(e => ({ e, d: Math.hypot(e.x - p.x, e.y - p.y) }))
            .sort((a, b) => a.d - b.d)[0];
        let dx = 0, dy = 0;
        // 远离最近敌人，贴边时往中心带一点。
        if (near) {
            const d = Math.max(1, near.d);
            dx += (p.x - near.e.x) / d;
            dy += (p.y - near.e.y) / d;
            if (near.d < 260) {
                dx += (p.x - near.e.x) / d * 0.7;
                dy += (p.y - near.e.y) / d * 0.7;
            }
        }
        // 顺路吃最近的灵气，但最近敌人太近时不贪。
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
            const key = pref.find(k => cfg.rules.upgrades[k] !== undefined) || 'damage';
            if (!world.applyUpgrade('p0', key)) break;
            upgrades++;
        }
    }

    function shopStep() {
        shop.open(world.wave);
        // 先合成同名同阶，再买武器/道具，最后刷新一次。
        for (let i = 0; i < p.weapons.length; i++) shop.merge(p.weapons[i].uid);
        const order = shop.slots.map((slot, i) => ({ slot, i })).sort((a, b) => {
            const av = a.slot.kind === 'weapon' ? 0 : 1;
            const bv = b.slot.kind === 'weapon' ? 0 : 1;
            return av - bv || a.slot.price - b.slot.price;
        });
        for (const { i } of order) if (shop.canBuy(i)) { if (shop.buy(i) === '已购入') purchases++; }
        if (shop.canRoll) shop.roll();
        for (const { i } of shop.slots.map((slot, i) => ({ slot, i }))) if (shop.canBuy(i)) { if (shop.buy(i) === '已购入') purchases++; }
        for (let i = 0; i < p.weapons.length; i++) shop.merge(p.weapons[i].uid);
        shop.close();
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
    return { seed, character, arena, phase: world.phase, wave: world.wave, time: +elapsed.toFixed(1), level: p.level,
        hp: +p.hp.toFixed(1), kills: p.kills, coins: p.coins, weapons: p.weapons.length, upgrades, purchases, ults, breaks,
        bossHp: world.enemies.filter(e => e.maxHp > 1000).map(e => Math.round(e.hp)) };
}

const out = [];
const variants = [
    ['student', 'dongjie'], ['diva', 'dongjie'], ['heir', 'dongjie'],
    ['student', 'danxia'], ['diva', 'danxia'], ['heir', 'danxia'],
];
for (const [character, arena] of variants) {
    for (let i = 1; i <= 2; i++) out.push(run(1234 + i * 77, character, arena));
}
console.log(JSON.stringify(out, null, 2));
