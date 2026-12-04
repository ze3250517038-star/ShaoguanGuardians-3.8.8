"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dist2 = exports.clamp = exports.tierNames = exports.tagKeys = exports.statKeys = exports.statNames = exports.tagNames = void 0;
exports.configIndex = configIndex;
exports.weaponName = weaponName;
exports.canUseCharacter = canUseCharacter;
exports.canUseArena = canUseArena;
exports.xpThreshold = xpThreshold;
exports.gainExperience = gainExperience;
exports.validateConfig = validateConfig;
exports.unit = unit;
exports.pick = pick;
exports.nearest = nearest;
exports.segmentDistance2 = segmentDistance2;
exports.weaponAnchor = weaponAnchor;
exports.bondCounts = bondCounts;
exports.buildStats = buildStats;
exports.addBonus = addBonus;
exports.light = light;
exports.tagNames = { campus: '校园', heritage: '非遗', food: '市井宵夜', mountain: '山野禅武' };
exports.statNames = {
    maxHp: '最大生命', regen: '续航恢复', damage: '全能伤害', attackSpeed: '攻击速度',
    critRate: '暴击率', defenseDodge: '身法护体', moveSpeed: '移动速度', luckHarvest: '气运',
};
exports.statKeys = Object.keys(exports.statNames);
exports.tagKeys = Object.keys(exports.tagNames);
exports.tierNames = ['白', '蓝', '紫', '红'];
function byId(rows) {
    return new Map(rows.map(row => [row.id, row]));
}
function indexConfig(cfg) {
    return {
        weapons: byId(cfg.weapons), enemies: byId(cfg.enemies), characters: byId(cfg.characters),
        arenas: byId(cfg.arenas), items: byId(cfg.items), codex: byId(cfg.codex),
        codexSources: new Map(cfg.codex.map(entry => [entry.tab + '/' + entry.sourceId, entry])),
        regular: cfg.items.filter(item => item.grade === 'regular'),
        regularItems: [1, 2, 3].map(tier => cfg.items.filter(item => item.grade === 'regular' && item.quality === tier)),
        legends: cfg.items.filter(item => item.grade === 'legend'),
    };
}
const configIndexes = new WeakMap();
// 每套配置只索引一次，各系统复用同一份查找表。修改 JSON 后重新启动预览。
function configIndex(cfg) {
    let index = configIndexes.get(cfg);
    if (!index) {
        index = indexConfig(cfg);
        configIndexes.set(cfg, index);
    }
    return index;
}
function weaponName(cfg, weaponId, tier) {
    const weapon = configIndex(cfg).weapons.get(weaponId);
    return tier === 4 ? weapon.redName : weapon.name;
}
function canUseCharacter(cfg, save, id) {
    const character = configIndex(cfg).characters.get(id);
    return !!character && save.lit.length >= Math.ceil(cfg.codex.length * character.unlockRatio);
}
function canUseArena(cfg, save, id) {
    const arena = configIndex(cfg).arenas.get(id);
    return !!arena && (!arena.unlockAfter || save.clearedArenas.includes(arena.unlockAfter));
}
function xpThreshold(level) { return 10 + level * 8; }
function gainExperience(player, amount) {
    player.xp += Math.max(0, Math.floor(amount));
    while (player.xp >= xpThreshold(player.level)) {
        player.xp -= xpThreshold(player.level);
        player.level++;
        player.pendingUpgrades++;
    }
}
// 开发期错表在启动时直接给出条目名，避免卖场或战斗进行到一半才发现坏数据。
function validateConfig(cfg) {
    const requireRule = (condition, message) => {
        if (!condition)
            throw new Error('配置错误 · ' + message);
    };
    const index = configIndex(cfg);
    const integer = (n) => Number.isSafeInteger(n) && n >= 0;
    for (const table of [cfg.characters, cfg.weapons, cfg.enemies, cfg.arenas, cfg.items, cfg.codex])
        requireRule(new Set(table.map(row => row.id)).size === table.length, 'ID 重复');
    for (const character of cfg.characters) {
        requireRule(index.weapons.has(character.startWeapon), '初始武器无效 ' + character.id);
        requireRule(integer(character.base.luckHarvest) && character.base.maxHp > 0, '角色基础属性 ' + character.id);
    }
    for (const weapon of cfg.weapons)
        requireRule(weapon.ranks.length === 4 && weapon.ranks.every(rank => integer(rank.price) && rank.price > 0), '武器阶数或价格 ' + weapon.id);
    for (const enemy of cfg.enemies)
        requireRule(!enemy.child || index.enemies.has(enemy.child), '分裂怪不存在 ' + enemy.id);
    for (const arena of cfg.arenas) {
        requireRule(index.enemies.get(arena.boss)?.grade === 'boss' && arena.spawnIntervalScale > 0, '场地参数 ' + arena.id);
        requireRule(!arena.unlockAfter || index.arenas.has(arena.unlockAfter), '场地解锁条件 ' + arena.id);
        for (const [enemy, bias] of Object.entries(arena.rosterBias))
            requireRule(index.enemies.has(enemy) && index.enemies.get(enemy).grade !== 'boss'
                && integer(bias.fromWave) && bias.fromWave > 0 && bias.fromWave <= cfg.waves.length
                && Number.isFinite(bias.weight) && bias.weight > 0, '刷怪权重 ' + arena.id + '/' + enemy);
    }
    cfg.waves.forEach((wave, indexInTable) => {
        requireRule(wave.wave === indexInTable + 1 && wave.duration > cfg.rules.warning && wave.interval > 0
            && integer(wave.batch) && wave.roster.length > 0, '波次参数 ' + wave.wave);
        requireRule(wave.roster.every(id => index.enemies.get(id)?.grade === 'normal')
            && wave.specials.every(id => id === '$boss' || index.enemies.has(id)), '波次怪物 ' + wave.wave);
    });
    requireRule(index.regular.length === 20 && index.legends.length === 4, '风物需有 20 常规和 4 传说');
    requireRule(index.regularItems.every(items => items.length > 0), '每个商店品阶都要有风物');
    for (const item of cfg.items) {
        requireRule(integer(item.price) && (item.grade === 'regular' ? item.price > 0 && item.quality >= 1 && item.quality <= 3 : item.price === 0), '风物价格或品阶 ' + item.id);
        const bonuses = Object.entries(item.bonus);
        requireRule(bonuses.length > 0 && bonuses.every(([key, value]) => exports.statKeys.includes(key) && Number.isFinite(value) && value > 0 && (key !== 'luckHarvest' || integer(value))), '风物增益 ' + item.id);
    }
    for (const key of exports.statKeys) {
        let lowerBest = 0;
        for (const rows of index.regularItems) {
            const bonuses = rows.flatMap(row => row.bonus[key] === undefined ? [] : [row.bonus[key]]);
            requireRule(bonuses.length > 0 && Math.min(...bonuses) > lowerBest, '风物品阶收益倒挂 ' + key);
            lowerBest = Math.max(...bonuses);
        }
    }
    const sources = { spirits: index.enemies, local: index.items, wonders: index.weapons };
    requireRule(index.codexSources.size === cfg.codex.length && cfg.codex.every(row => sources[row.tab]?.has(row.sourceId))
        && cfg.codex.length === cfg.enemies.length + cfg.items.length + cfg.weapons.length, '图鉴来源或数量不符');
    requireRule([cfg.rules.startCoins, cfg.rules.rerollBase, cfg.rules.rerollStep, cfg.rules.upgrades.luckHarvest].every(integer), '灵气与气运必须是整数');
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
exports.clamp = clamp;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
exports.dist2 = dist2;
function unit(x, y) {
    const size = Math.hypot(x, y);
    return size > 0.00001 ? { x: x / size, y: y / size } : { x: 0, y: 0 };
}
function pick(items, rng) { return items[Math.floor(rng() * items.length)]; }
function nearest(from, list, ok, max = Infinity) {
    let best;
    let limit = max * max;
    for (const item of list) {
        const d = (0, exports.dist2)(from, item);
        if (d <= limit && ok(item)) {
            best = item;
            limit = d;
        }
    }
    return best;
}
// 线段到圆心的距离平方：高速子弹也能命中两帧之间穿过的小怪。
function segmentDistance2(a, b, p) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = (0, exports.clamp)(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return (p.x - a.x - dx * t) ** 2 + (p.y - a.y - dy * t) ** 2;
}
// 圆轨迹是共享的几何公式，渲染器无需依赖武器系统或房主世界。
function weaponAnchor(p, index, slots, time, fastOrbit = false) {
    const angle = time * (fastOrbit ? 4 : 1.4) + index * Math.PI * 2 / Math.max(slots, 1);
    return { x: p.x + Math.cos(angle) * 39, y: p.y + Math.sin(angle) * 32 };
}
function bondCounts(cfg, p) {
    const counts = { campus: 0, heritage: 0, food: 0, mountain: 0 };
    const weapons = configIndex(cfg).weapons;
    for (const slot of p.weapons) {
        const weapon = weapons.get(slot.weaponId);
        counts[weapon.tag]++;
    }
    return counts;
}
function buildStats(cfg, p, remaining) {
    const counts = bondCounts(cfg, p);
    const bond = (tag) => cfg.rules.bonds[tag][Math.floor(counts[tag] / 2)] ?? 0;
    const rush = p.trait === 'deadline' && remaining <= 10 ? 1.4 : 1;
    const martial = p.trait === 'rebound' ? 1.3 : 1;
    // 绝技强化期：伤害 +18%、攻速 +35%、移速 +12%，让释放后的 5 秒有明确的“爽感窗口”。
    const surge = p.ultBuff > 0;
    return { ...p.base, maxHp: (p.base.maxHp + bond('food')) * martial,
        defenseDodge: p.base.defenseDodge * martial, regen: p.base.regen + (counts.food >= 2 ? 0.45 : 0),
        damage: p.base.damage * (surge ? 1.18 : 1),
        attackSpeed: (p.base.attackSpeed + bond('campus')) * rush * (surge ? 1.35 : 1),
        moveSpeed: p.base.moveSpeed * rush * (surge ? 1.12 : 1),
        critRate: p.base.critRate + bond('heritage'), critMultiplier: counts.heritage >= 2 ? 2.25 : 2,
        area: 1 + bond('mountain'), healFactor: counts.food >= 2 ? 2 : 1 };
}
function addBonus(cfg, p, bonus) {
    const before = buildStats(cfg, p, Infinity).maxHp;
    for (const k of exports.statKeys)
        p.base[k] += bonus[k] ?? 0;
    p.base.luckHarvest = Math.round(p.base.luckHarvest);
    p.hp += buildStats(cfg, p, Infinity).maxHp - before;
}
function light(save, cfg, tab, sourceId) {
    const entry = configIndex(cfg).codexSources.get(tab + '/' + sourceId);
    if (!entry || save.lit.includes(entry.id))
        return false;
    save.lit.push(entry.id);
    return true;
}
