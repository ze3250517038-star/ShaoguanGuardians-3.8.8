import type { BondProcRules, Config, PlayerState, Random, ResultInsights, SaveData, StatKey, Stats, Tab, Tag, Tier, UltRules, ViewFrame, WaveIntel, XY } from './Types';
export const tagNames: Record<Tag, string> = { campus: '校园', heritage: '非遗', food: '市井宵夜', mountain: '山野禅武' };
export const statNames: Record<StatKey, string> = {
    maxHp: '最大生命', regen: '续航恢复', damage: '全能伤害', attackSpeed: '攻击速度',
    critRate: '暴击率', defenseDodge: '身法护体', moveSpeed: '移动速度', luckHarvest: '气运',
};
export const statKeys = Object.keys(statNames) as StatKey[];
export const tagKeys = Object.keys(tagNames) as Tag[];
export const tierNames = ['白', '蓝', '紫', '红'] as const;
type ReadPlayer = ViewFrame['players'][number];

function byId<T extends { id: string }>(rows: readonly T[]): Map<string, T> {
    return new Map(rows.map(row => [row.id, row]));
}

function indexConfig(cfg: Config) {
    return {
        weapons: byId(cfg.weapons), enemies: byId(cfg.enemies), characters: byId(cfg.characters),
        arenas: byId(cfg.arenas), items: byId(cfg.items), codex: byId(cfg.codex),
        codexSources: new Map(cfg.codex.map(entry => [entry.tab + '/' + entry.sourceId, entry])),
        regular: cfg.items.filter(item => item.grade === 'regular'),
        regularItems: [1, 2, 3].map(tier => cfg.items.filter(item => item.grade === 'regular' && item.quality === tier)),
        legends: cfg.items.filter(item => item.grade === 'legend'),
    };
}

const configIndexes = new WeakMap<Config, ReturnType<typeof indexConfig>>();
// 每套配置只索引一次，各系统复用同一份查找表。修改 JSON 后重新启动预览。
export function configIndex(cfg: Config): ReturnType<typeof indexConfig> {
    let index = configIndexes.get(cfg);
    if (!index) {
        index = indexConfig(cfg);
        configIndexes.set(cfg, index);
    }
    return index;
}

export function weaponName(cfg: Config, weaponId: string, tier: Tier): string {
    const weapon = configIndex(cfg).weapons.get(weaponId)!;
    return tier === 4 ? weapon.redName : weapon.name;
}

export function canUseCharacter(cfg: Config, save: SaveData, id: string): boolean {
    const character = configIndex(cfg).characters.get(id);
    return !!character && save.lit.length >= Math.ceil(cfg.codex.length * character.unlockRatio);
}

export function canUseArena(cfg: Config, save: SaveData, id: string): boolean {
    const arena = configIndex(cfg).arenas.get(id);
    return !!arena && (!arena.unlockAfter || save.clearedArenas.includes(arena.unlockAfter));
}

export function xpThreshold(level: number): number { return 10 + level * 8; }

export function gainExperience(player: PlayerState, amount: number): void {
    player.xp += Math.max(0, Math.floor(amount));
    while (player.xp >= xpThreshold(player.level)) {
        player.xp -= xpThreshold(player.level);
        player.level++;
        player.pendingUpgrades++;
    }
}

// 开发期错表在启动时直接给出条目名，避免卖场或战斗进行到一半才发现坏数据。
export function validateConfig(cfg: Config): void {
    const requireRule = (condition: boolean, message: string): void => {
        if (!condition) throw new Error('配置错误 · ' + message);
    };
    const index = configIndex(cfg);
    const integer = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;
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
            requireRule(index.enemies.has(enemy) && index.enemies.get(enemy)!.grade !== 'boss'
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
        requireRule(bonuses.length > 0 && bonuses.every(([key, value]) =>
            statKeys.includes(key as StatKey) && Number.isFinite(value) && value > 0 && (key !== 'luckHarvest' || integer(value))), '风物增益 ' + item.id);
    }
    for (const key of statKeys) {
        let lowerBest = 0;
        for (const rows of index.regularItems) {
            const bonuses = rows.flatMap(row => row.bonus[key] === undefined ? [] : [row.bonus[key]!]);
            requireRule(bonuses.length > 0 && Math.min(...bonuses) > lowerBest, '风物品阶收益倒挂 ' + key);
            lowerBest = Math.max(...bonuses);
        }
    }
    const sources = { spirits: index.enemies, local: index.items, wonders: index.weapons };
    requireRule(index.codexSources.size === cfg.codex.length && cfg.codex.every(row => sources[row.tab]?.has(row.sourceId))
        && cfg.codex.length === cfg.enemies.length + cfg.items.length + cfg.weapons.length, '图鉴来源或数量不符');
    requireRule([cfg.rules.startCoins, cfg.rules.rerollBase, cfg.rules.rerollStep, cfg.rules.upgrades.luckHarvest].every(integer), '灵气与气运必须是整数');
}
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const dist2 = (a: XY, b: XY): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export function unit(x: number, y: number): XY {
    const size = Math.hypot(x, y);
    return size > 0.00001 ? { x: x / size, y: y / size } : { x: 0, y: 0 };
}
export function pick<T>(items: readonly T[], rng: Random): T { return items[Math.floor(rng() * items.length)]; }
export function nearest<T extends XY>(from: XY, list: readonly T[], ok: (t: T) => boolean, max = Infinity): T | undefined {
    let best: T | undefined;
    let limit = max * max;
    for (const item of list) {
        const d = dist2(from, item);
        if (d <= limit && ok(item)) {
            best = item;
            limit = d;
        }
    }
    return best;
}
// 线段到圆心的距离平方：高速子弹也能命中两帧之间穿过的小怪。
export function segmentDistance2(a: XY, b: XY, p: XY): number {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return (p.x - a.x - dx * t) ** 2 + (p.y - a.y - dy * t) ** 2;
}
// 圆轨迹是共享的几何公式，渲染器无需依赖武器系统或房主世界。
export function weaponAnchor(p: XY, index: number, slots: number, time: number, fastOrbit = false): XY {
    const angle = time * (fastOrbit ? 4 : 1.4) + index * Math.PI * 2 / Math.max(slots, 1);
    return { x: p.x + Math.cos(angle) * 39, y: p.y + Math.sin(angle) * 32 };
}
export function bondCounts(cfg: Config, p: ReadPlayer): Record<Tag, number> {
    const counts = { campus: 0, heritage: 0, food: 0, mountain: 0 };
    const weapons = configIndex(cfg).weapons;
    for (const slot of p.weapons) {
        const weapon = weapons.get(slot.weaponId)!;
        counts[weapon.tag]++;
    }
    return counts;
}
export function buildStats(cfg: Config, p: ReadPlayer, remaining: number) {
    const counts = bondCounts(cfg, p);
    const bondTier = (tag: Tag) => Math.floor(counts[tag] / 2);
    const bond = (tag: Tag) => cfg.rules.bonds[tag][bondTier(tag)] ?? 0;
    const rush = p.trait === 'deadline' && remaining <= 10 ? 1.4 : 1;
    const martial = p.trait === 'rebound' ? 1.3 : 1;
    const foodTier = bondTier('food'), heritageTier = bondTier('heritage'), mountainTier = bondTier('mountain');
    // 绝技强化期：伤害 +18%、攻速 +35%、移速 +12%，让释放后的 5 秒有明确的“爽感窗口”。
    const surge = p.ultBuff > 0;
    const mountainDmg = [0, 0.08, 0.18, 0.30][mountainTier] ?? 0;
    return { ...p.base, maxHp: (p.base.maxHp + bond('food')) * martial,
        defenseDodge: p.base.defenseDodge * martial,
        regen: p.base.regen + ([0, 0.4, 0.85, 1.4][foodTier] ?? 0),
        damage: p.base.damage * (1 + mountainDmg) * (surge ? 1.18 : 1),
        attackSpeed: (p.base.attackSpeed + bond('campus')) * rush * (surge ? 1.35 : 1),
        moveSpeed: p.base.moveSpeed * rush * (surge ? 1.12 : 1),
        critRate: p.base.critRate + bond('heritage'),
        critMultiplier: [2, 2.2, 2.38, 2.55][heritageTier] ?? 2,
        area: 1 + bond('mountain'),
        healFactor: [1, 1.5, 1.85, 2.2][foodTier] ?? 1 };
}
export function addBonus(cfg: Config, p: PlayerState, bonus: Partial<Stats>): void {
    const before = buildStats(cfg, p, Infinity).maxHp;
    for (const k of statKeys)
        p.base[k] += bonus[k] ?? 0;
    p.base.luckHarvest = Math.round(p.base.luckHarvest);
    p.hp += buildStats(cfg, p, Infinity).maxHp - before;
}
export function light(save: SaveData, cfg: Config, tab: Tab, sourceId: string): boolean {
    const entry = configIndex(cfg).codexSources.get(tab + '/' + sourceId);
    if (!entry || save.lit.includes(entry.id))
        return false;
    save.lit.push(entry.id);
    return true;
}

const DEFAULT_ULTS: UltRules = {
    deadline: {
        radius: 258, buffDuration: 5.5, baseDamage: 14, scaleDamage: 26, stun: 1.35, bossStun: 0.65,
        trailStep: 20, trailCooldown: 0.22, trailRadius: 54, trailDuration: 1.5, trailSlow: 0.42, trailDamageRatio: 0.22,
    },
    opera: {
        radius: 292, buffDuration: 5, baseDamage: 18, scaleDamage: 30, stun: 1.35, bossStun: 0.65,
        echoDelay: 0.65, echoRadius: 315, echoDamageScale: 0.72, echoKnock: 165,
    },
    rebound: {
        radius: 258, buffDuration: 5, baseDamage: 20, scaleDamage: 34, damageMult: 1.22, stun: 1.35, bossStun: 0.65,
        invuln: 0.72, healRatio: 0.22, maxCharges: 3, knockPerCharge: 0.45, bonusPerCharge: 0.25,
    },
};

const DEFAULT_BOND_PROCS: BondProcRules = {
    campus: { minCount: 4, moveSeconds: 1.6, cooldown: 1.8, range: 360, damage: 18, scaleDamage: 20, knock: 32 },
    mountain: { minCount: 4, cooldown: 1.4, radius: 108, damage: 20, scaleDamage: 22, margin: 12 },
};

export function ultConfig(cfg: Config): UltRules {
    return cfg.rules.ults ?? DEFAULT_ULTS;
}

export function bondProcConfig(cfg: Config): BondProcRules {
    return cfg.rules.bondProcs ?? DEFAULT_BOND_PROCS;
}

export function nextWaveIntel(cfg: Config, arenaId: string, currentWave: number): WaveIntel | undefined {
    const waveData = cfg.waves[currentWave];
    if (!waveData)
        return undefined;
    const index = configIndex(cfg);
    const arena = index.arenas.get(arenaId);
    const enemyIds: string[] = [];
    const pushId = (raw: string) => {
        const id = raw === '$boss' ? (arena?.boss ?? raw) : raw;
        if (id && !enemyIds.includes(id))
            enemyIds.push(id);
    };
    for (const s of waveData.specials)
        pushId(s);
    for (const r of waveData.roster)
        pushId(r);
    if (arena) {
        for (const [id, bias] of Object.entries(arena.rosterBias))
            if (bias.fromWave <= waveData.wave)
                pushId(id);
    }
    const defs = enemyIds.map(id => index.enemies.get(id)).filter((d): d is NonNullable<typeof d> => !!d);
    const boss = defs.find(d => d.grade === 'boss');
    const elites = defs.filter(d => d.grade === 'elite');
    const grade: WaveIntel['grade'] = boss ? 'boss' : elites.length ? 'elite' : 'normal';
    const enemies = defs.map(d => d.name);

    let headline = `下波第${waveData.wave}波 · ${waveData.wave <= 2 ? '热身潮汐' : '怪群来袭'}`;
    let tip = '霓虹灯灵集群推进，均衡提升输出与移速滚雪球';
    if (boss) {
        headline = `下波第${waveData.wave}波 · ${boss.name}`;
        tip = boss.id === 'lionKing'
            ? '醒狮王半血狂暴！躲开红道冲锋与三连爪，勿过远风筝防环弹'
            : '山岳巨灵远程扇射+落岩！震波内圈安全，绕圈走位规避落石';
    }
    else if (elites.length >= 2) {
        headline = `下波第${waveData.wave}波 · 双精英夹击`;
        tip = `${elites.map(e => e.name).join('+')}同场，留绝技清弹并优先集火鼓将`;
    }
    else if (elites.length === 1) {
        headline = `下波第${waveData.wave}波 · 精英首现`;
        tip = elites[0].id === 'eliteDrum'
            ? '瑶岭鼓将发射三连弹幕，留意弹道缝隙并保持移动'
            : '巡街铜狮高速冲锋！横移避开红道并收割掉落金盒';
    }
    else if (enemyIds.includes('stone') && enemyIds.includes('lantern')) {
        tip = '丹霞石燕冲锋+骑楼灯笼远射，斜向拉扯走位避免腹背受敌';
    }
    else if (enemyIds.includes('sprout')) {
        tip = '赤岩苔团击破会分裂小怪，注意范围清杂或保持安全距离';
    }
    else if (enemyIds.includes('drum')) {
        tip = '鼓巷跳跳狮移速极快，适当补充移速或击退武器防被贴脸';
    }
    else if (enemyIds.includes('lantern')) {
        tip = '骑楼灯笼会远程发射灵弹，侧向走位躲弹幕再贴近收割';
    }
    else if (enemyIds.includes('kite')) {
        tip = '北江纸鸢会蓄力冲锋，看到红光前摇及时横移闪避';
    }

    return { nextWave: waveData.wave, grade, headline, enemies, tip };
}

export function summarizeResult(
    cfg: Config,
    save: SaveData,
    player: Pick<PlayerState, 'hurtCount' | 'damageBySource' | 'lastHurtSource'>,
): ResultInsights {
    const index = configIndex(cfg);
    let bestName = '';
    let bestDmg = 0;
    for (const w of cfg.weapons) {
        const dmg = player.damageBySource[w.id] ?? 0;
        if (dmg > bestDmg) {
            bestDmg = dmg;
            bestName = w.name;
        }
    }
    const ultDmg = player.damageBySource.__ult__ ?? 0;
    const topWeaponLine = bestDmg > 0
        ? `最高输出：${bestName} ${Math.round(bestDmg)}${ultDmg > 0 ? `（绝技 ${Math.round(ultDmg)}）` : ''}`
        : ultDmg > 0
            ? `最高输出：暂无武器伤害（绝技 ${Math.round(ultDmg)}）`
            : '最高输出：本局暂无有效武器伤害';

    const lastHurtLine = player.hurtCount === 0 || !player.lastHurtSource
        ? '最后受击：本局无伤'
        : `最后受击：${index.enemies.get(player.lastHurtSource)?.name ?? '敌方弹幕'}`;

    const candidates: { remaining: number; line: string }[] = [];
    const totalCodex = cfg.codex.length;
    for (const c of cfg.characters) {
        if (canUseCharacter(cfg, save, c.id)) continue;
        const need = Math.max(1, Math.ceil(totalCodex * c.unlockRatio) - save.lit.length);
        candidates.push({ remaining: need, line: `下步目标：再点亮 ${need} 项图鉴解锁「${c.name}」` });
    }
    for (const a of cfg.arenas) {
        if (canUseArena(cfg, save, a.id)) continue;
        const reqName = index.arenas.get(a.unlockAfter)?.name ?? a.unlockAfter;
        candidates.push({ remaining: 1, line: `下步目标：通关「${reqName}」解锁「${a.name}」` });
    }
    const tabLabels: Record<Tab, string> = { spirits: '幻灵志', local: '风物志', wonders: '奇物录' };
    for (const tab of ['spirits', 'local', 'wonders'] as const) {
        const rows = cfg.codex.filter(e => e.tab === tab);
        const missing = rows.filter(e => !save.lit.includes(e.id)).length;
        if (missing > 0)
            candidates.push({ remaining: missing, line: `下步目标：${tabLabels[tab]}还差 ${missing} 项（${rows.length - missing}/${rows.length}）` });
    }
    candidates.sort((a, b) => a.remaining - b.remaining);
    const nextGoalLine = candidates.length > 0
        ? candidates[0].line
        : '下步目标：全角色、全场地与 42 项图鉴已全部达成';

    return { topWeaponLine, lastHurtLine, nextGoalLine };
}
