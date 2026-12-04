const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const { BattleWorld } = require('./core-js/core/BattleWorld');
const { WeaponSystem } = require('./core-js/core/WeaponSystem');
const directory = join(__dirname, '../assets/resources/config');
const cfg = Object.fromEntries(readdirSync(directory).filter(file => file.endsWith('.json')).map(file => [file.slice(0, -5), require(join(directory, file))]));
const kinds = {
    coffee: ['sound', 'beam'],
    book: ['slash', 'ward'],
    sleeve: ['sound', 'sound'],
    shuttle: ['sound', 'sound'],
    skewer: ['sound', 'ember'],
    pot: ['zone', 'zone'],
    mallet: ['ring', 'ring'],
    pickaxe: ['slash', 'ember'],
};

for (const def of cfg.weapons) for (let tier = 1; tier <= 4; tier++) {
    test(def.id + ' / tier ' + tier + ' emits a real effect at its hit/activation', () => {
        const world = new BattleWorld(cfg, 'dongjie', [{playerId:'p',characterId:'student',archiveCount:0}], () => .5, () => {});
        const weapons = new WeaponSystem(world);
        const p = world.players[0];
        p.weapons = [{ uid: 1, weaponId: def.id, tier, cooldown: 0, paid: 0 }];
        world.props.length = 0;
        const prop = { id: 100000, x: p.x + 76, y: p.y, radius: 16, hp: 10000, name:'weapon effect dummy' };
        world.props.push(prop);
        weapons.autoFire(p, 1 / 60);
        const expected = kinds[def.id][tier === 4 ? 1 : 0];
        const emitted = [];
        for (let i = 0; i < 72; i++) {
            emitted.push(...world.effects.filter(e => e.kind === expected).map(e => ({ weaponId: e.weaponId, tier: e.tier })));
            weapons.step(1 / 120);
        }
        assert(emitted.some(e=>e.weaponId === def.id && e.tier === tier), 'missing weapon and quality tag on ' + expected);
        assert(prop.hp < 10000, 'attack visual must also have a gameplay hit');
    });
}


