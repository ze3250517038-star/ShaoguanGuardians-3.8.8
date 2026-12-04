const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { BattleWorld } = require('./core-js/core/BattleWorld.js');
const { buildStats } = require('./core-js/core/Rules.js');

const configDir = path.resolve(__dirname, '../assets/resources/config');
const base = Object.fromEntries(fs.readdirSync(configDir).filter(x => x.endsWith('.json'))
    .map(x => [x.slice(0, -5), require(path.join(configDir, x))]));
const dt = 1 / 60;

function create(arena = 'dongjie', wave = 1) {
    const cfg = structuredClone(base);
    for (const data of cfg.waves) data.batch = 0;
    const w = new BattleWorld(cfg, arena, [{ playerId: 'p0', characterId: 'student', archiveCount: 0 }], () => .42);
    w.wave = wave - 1;
    assert(w.startWave());
    for (const p of w.players) { p.weapons.length = 0; p.base.maxHp = 600; p.hp = 600; }
    return { w, p: w.players[0], cfg };
}

function advance(w, secs) { for (let i = 0; i < Math.round(secs / dt); i++) w.step(dt); }
function until(w, check, secs = 8) {
    for (let i = 0; i < Math.round(secs / dt); i++) {
        if (check()) return;
        w.step(dt);
    }
    assert(check(), 'condition not reached; time=' + w.time);
}

test('绝技满充能才可释放，命中群怪、清弹并进入强化窗口', () => {
    const { w, p, cfg } = create();
    w.warn('neon', { x: 150, y: 0 });
    advance(w, 1.3);
    const enemy = w.enemies.find(e => e.typeId === 'neon');
    assert(enemy);
    enemy.x = p.x + 120; enemy.y = p.y;
    const hp = enemy.hp;
    // 造一颗敌方弹幕放在绝技半径内，验证清弹。
    const shot = w.shot('hostile', p, '', '', 1, 3, 1);
    shot.x = p.x + 50; shot.y = p.y;
    p.ult = 99;
    assert.equal(w.activateUlt(p.playerId), false, '未满充能不应释放');
    p.ult = 100;
    const baseSpeed = buildStats(cfg, p, 30).attackSpeed;
    assert.equal(w.activateUlt(p.playerId), true);
    assert(enemy.hp < hp, '绝技应造成范围伤害');
    assert.equal(shot.remaining, 0, '绝技应清除范围内的敌方弹幕');
    assert(p.ult < 100);
    assert(p.ultBuff > 0);
    assert(buildStats(cfg, p, 30).attackSpeed > baseSpeed, '强化窗口应提升攻速');
});

test('远程风筝超过 475 距离时，醒狮王会改用幽焰环弹而不是原地散步', () => {
    const { w } = create('dongjie', 12);
    let boss;
    until(w, () => (boss = w.enemies.find(e => e.typeId === w.arena.boss)) !== undefined, 4);
    assert(boss);
    w.players[0].x = boss.x - 540;
    w.players[0].y = boss.y;
    until(w, () => w.shots.some(s => s.weaponId === boss.typeId), 8);
    assert(w.shots.some(s => s.weaponId === boss.typeId), '远距离应出现 Boss 弹幕');
});

test('Boss 半血触发一次 phase 特效，供表现层做狂暴转场', () => {
    const { w } = create('danxia', 12);
    let boss;
    until(w, () => (boss = w.enemies.find(e => e.typeId === w.arena.boss)) !== undefined, 4);
    assert(boss);
    assert.equal(w.effects.filter(e => e.kind === 'phase').length, 0);
    boss.hp = boss.maxHp / 2 - 1;
    advance(w, .2);
    assert.equal(w.effects.filter(e => e.kind === 'phase' && e.weaponId === boss.typeId).length, 1);
    advance(w, .5);
    assert.equal(w.effects.filter(e => e.kind === 'phase' && e.weaponId === boss.typeId).length, 1, '只应触发一次');
});
