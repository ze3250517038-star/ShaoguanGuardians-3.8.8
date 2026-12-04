import type { ArenaData, ArenaEventState, AuthorityPort, BattleFeedback, Config, DropState, EffectKind, EffectState, EnemyState, FloatState, InputCommand, Member, Phase, PlayerState, ProjectileState, PropState, Random, RunCheckpoint, ShopSnapshot, ShotKind, StatKey, Tier, ViewFrame, WarningState, WorldEvent, WorldFrame, XY } from './Types';
import { addBonus, bondCounts, bondProcConfig, buildStats, clamp, configIndex, dist2, gainExperience, nearest, segmentDistance2, statKeys, ultConfig, unit } from './Rules';
import { ObjectPool } from './ObjectPool';
import { WeaponSystem } from './WeaponSystem';
export type Target = EnemyState | PropState;
const newEnemy = (): EnemyState => ({ id: 0, x: 0, y: 0, radius: 0, typeId: '', hp: 0, maxHp: 0, flash: 0, pushX: 0, pushY: 0,
    timer: 0, action: 'walk', dirX: 0, dirY: 0, slowed: 0, stunned: 0, splitChild: false });
const newShot = (): ProjectileState => ({ id: 0, x: 0, y: 0, radius: 0, kind: 'dart', owner: '', weaponId: '', tier: 1,
    vx: 0, vy: 0, remaining: 0, lifetime: 0, damage: 0, knock: 0, reach: 0, hits: [], returning: false, limit: 1, toX: 0, toY: 0 });
const newEffect = (): EffectState => ({ id: 0, x: 0, y: 0, radius: 0, kind: 'ring', owner: '', weaponId: '', tier: 1,
    toX: 0, toY: 0, left: 0, duration: 0, damage: 0, pulse: 0, slow: 0, color: '' });
const OPERA_RADIUS = 360;
type BossMove = 'dash' | 'reap' | 'ghostVolley' | 'fan' | 'rockfall' | 'quake';
interface BossCombat { index: number; move?: BossMove; chargeLeft: number; aimX: number; aimY: number; readyAt: number; walkAt: number; farTime: number; phaseAnnounced: boolean; }
interface BossHazard extends XY { source: number; typeId: string; warning: number; time: number; radius: number; inner: number; power: number; }
interface PlayerRuntime { trailDist: number; trailCd: number; moveTime: number; campusCd: number; mountainCd: number; }
interface UltEcho { playerId: string; left: number; radius: number; damage: number; knock: number; }
const LION_MOVES: BossMove[] = ['dash', 'reap', 'ghostVolley'];
const CLIFF_MOVES: BossMove[] = ['fan', 'rockfall', 'quake'];
const LION_RING_COLOR = '#f24d79', CLIFF_RING_COLOR = '#ff803f';
// 房主拥有唯一的权威世界。此类可直接在 Node.js 单测中运行，没有引擎生命周期。
export class BattleWorld implements AuthorityPort {
    readonly players: PlayerState[] = [];
    readonly enemies: EnemyState[] = [];
    readonly warnings: WarningState[] = [];
    readonly shots: ProjectileState[] = [];
    readonly drops: DropState[] = [];
    readonly effects: EffectState[] = [];
    readonly floats: FloatState[] = [];
    readonly props: PropState[] = [];
    readonly arenaEvents: ArenaEventState[] = [];
    readonly arena: ArenaData;
    readonly enemyDefs: ReturnType<typeof configIndex>['enemies'];
    readonly weaponDefs: ReturnType<typeof configIndex>['weapons'];
    private readonly playerById = new Map<string, PlayerState>();
    private roster: { id: string; weight: number }[] = [];
    private bonusEliteSpawned = false;
    phase: Phase = 'ready';
    wave = 0;
    left = 0;
    time = 0;
    seq = 0;
    bag = 0;
    readonly feedback: BattleFeedback = { shot: 0, hit: 0, pickup: 0, critical: 0, red: 0 };
    private nextId = 1;
    private spawnClock = 0;
    private propClock = 0;
    private eventClock = 0;
    private eventGroupSeq = 1;
    private bossFell = false;
    private readonly bossCombat = new Map<number, BossCombat>();
    private readonly bossHazards: BossHazard[] = [];
    private readonly ultEchoes: UltEcho[] = [];
    private readonly playerRuntime = new Map<string, PlayerRuntime>();
    private readonly enemyKnockOwner = new Map<number, { playerId: string; ttl: number }>();
    private readonly inputs = new Map<string, XY>();
    private readonly statCache = new Map<string, ReturnType<typeof buildStats>>();
    private readonly weapons: WeaponSystem;
    private readonly enemyPool = new ObjectPool(newEnemy, () => { });
    private readonly shotPool = new ObjectPool(newShot, s => { s.hits.length = 0; });
    private readonly dropPool = new ObjectPool<DropState>(() => ({ id: 0, x: 0, y: 0, radius: 8, kind: 'bean', value: 1, ownerId: '' }), () => { }, 1024);
    private readonly floatPool = new ObjectPool<FloatState>(() => ({ id: 0, x: 0, y: 0, text: '', critical: false, left: 0 }), () => { }, 100);
    private readonly effectPool = new ObjectPool(newEffect, () => { }, 256);
    constructor(readonly cfg: Config, arenaId: string, members: Member[], readonly rng: Random = Math.random, private readonly event: (e: WorldEvent) => void = () => { }) {
        const index = configIndex(cfg), arena = index.arenas.get(arenaId);
        if (!arena || members.length < 1 || members.length > 4)
            throw new Error('需要有效地图和 1~4 名玩家');
        this.arena = arena;
        this.enemyDefs = index.enemies;
        this.weaponDefs = index.weapons;
        for (const m of members) {
            const c = index.characters.get(m.characterId);
            if (!c || !m.playerId || this.inputs.has(m.playerId))
                throw new Error('角色不存在或玩家 ID 重复');
            const count = clamp(Math.floor(m.archiveCount) || 0, 0, cfg.codex.length);
            const base = { ...c.base, damage: c.base.damage * (1 + count * .01) };
            const start = this.weaponDefs.get(c.startWeapon)!;
            const p: PlayerState = { playerId: m.playerId, characterId: c.id, trait: c.trait, x: (this.players.length - (members.length - 1) / 2) * 54,
                y: 0, radius: 18, base, hp: base.maxHp, alive: true, hurtTime: 0, hurtCount: 0,
                coins: cfg.rules.startCoins + count, xp: 0, level: 1, pendingUpgrades: 0,
                kills: 0, crits: 0, weapons: [{ uid: 1, weaponId: start.id, tier: 1, cooldown: 0, paid: start.ranks[0].price }],
                normalBoxes: 0, goldBoxes: 0, ult: 100, ultBuff: 0, ultCharges: 0, damageBySource: {}, lastHurtSource: '' };
            p.hp = buildStats(cfg, p, Infinity).maxHp;
            this.players.push(p);
            this.playerById.set(p.playerId, p);
            this.inputs.set(p.playerId, { x: 0, y: 0 });
            this.playerRuntime.set(p.playerId, { trailDist: 0, trailCd: 0, moveTime: 0, campusCd: 0, mountainCd: 0 });
        }
        this.weapons = new WeaponSystem(this);
    }
    submit(input: InputCommand): void {
        const v = this.inputs.get(input.playerId);
        if (!v || this.phase !== 'battle')
            return;
        if (!Number.isFinite(input.moveX) || !Number.isFinite(input.moveY)) {
            v.x = 0;
            v.y = 0;
            return;
        }
        const x = clamp(input.moveX, -1, 1), y = clamp(input.moveY, -1, 1), n = Math.max(1, Math.hypot(x, y));
        v.x = x / n;
        v.y = y / n;
    }
    player(id: string): PlayerState | undefined { return this.playerById.get(id); }
    readFrame(): ViewFrame {
        return { seq: this.seq, phase: this.phase, wave: this.wave, left: this.left, time: this.time, arenaId: this.arena.id,
            bag: this.bag, feedback: this.feedback, players: this.players, enemies: this.enemies, warnings: this.warnings, shots: this.shots,
            drops: this.drops, props: this.props, arenaEvents: this.arenaEvents, effects: this.effects, floats: this.floats };
    }
    exportCheckpoint(playerId: string, shop: ShopSnapshot): RunCheckpoint {
        const p = this.playerById.get(playerId);
        if (!p) throw new Error('玩家不存在 ' + playerId);
        return {
            version: 1,
            arenaId: this.arena.id,
            wave: this.wave,
            bag: this.bag,
            player: {
                characterId: p.characterId,
                base: { ...p.base },
                hp: p.hp,
                coins: p.coins,
                xp: p.xp,
                level: p.level,
                kills: p.kills,
                crits: p.crits,
                hurtCount: p.hurtCount,
                ult: p.ult,
                weapons: p.weapons.map(w => ({ ...w, cooldown: 0 })),
                damageBySource: { ...p.damageBySource },
                lastHurtSource: p.lastHurtSource,
            },
            shop: {
                wave: shop.wave,
                slots: shop.slots.map(s => ({ ...s })),
                freeRolls: shop.freeRolls,
                paidRolls: shop.paidRolls,
                serial: shop.serial,
            },
        };
    }
    static restoreCheckpoint(cfg: Config, cp: RunCheckpoint, playerId: string, rng: Random = Math.random, event: (e: WorldEvent) => void = () => { }): BattleWorld {
        const world = new BattleWorld(cfg, cp.arenaId, [{ playerId, characterId: cp.player.characterId, archiveCount: 0 }], rng, event);
        const p = world.player(playerId)!;
        world.phase = 'break';
        world.wave = cp.wave;
        world.bag = cp.bag;
        p.base = { ...cp.player.base };
        p.hp = cp.player.hp;
        p.alive = p.hp > 0;
        p.coins = cp.player.coins;
        p.xp = cp.player.xp;
        p.level = cp.player.level;
        p.kills = cp.player.kills;
        p.crits = cp.player.crits;
        p.hurtCount = cp.player.hurtCount;
        p.ult = cp.player.ult;
        p.weapons = cp.player.weapons.map(w => ({ ...w }));
        p.damageBySource = { ...cp.player.damageBySource };
        p.lastHurtSource = cp.player.lastHurtSource;
        p.pendingUpgrades = 0;
        p.normalBoxes = 0;
        p.goldBoxes = 0;
        p.ultBuff = 0;
        p.ultCharges = 0;
        return world;
    }
    snapshot(): ViewFrame { return JSON.parse(JSON.stringify(this.readFrame())) as WorldFrame; }
    pause(): boolean {
        if (this.phase !== 'battle') return false;
        this.phase = 'paused';
        for (const input of this.inputs.values()) { input.x = 0; input.y = 0; }
        this.seq++;
        return true;
    }
    resume(): boolean {
        if (this.phase !== 'paused') return false;
        this.phase = 'battle';
        this.seq++;
        return true;
    }
    /** 释放角色绝技“韶音·镇魂”。满充能才可用，释放后进入强化窗口。 */
    activateUlt(playerId: string): boolean {
        if (this.phase !== 'battle') return false;
        const p = this.playerById.get(playerId);
        if (!p?.alive || p.ult < 100) return false;
        const s = this.stats(p), uc = ultConfig(this.cfg);
        const opera = p.trait === 'opera', heir = p.trait === 'rebound';
        const role = opera ? uc.opera : heir ? uc.rebound : uc.deadline;
        const radius = role.radius;
        const damage = Math.round((role.baseDamage + role.scaleDamage * s.damage) * (heir ? uc.rebound.damageMult : 1));
        p.ult = 0;
        p.ultBuff = role.buffDuration;
        if (heir) p.hurtTime = Math.max(p.hurtTime, uc.rebound.invuln);
        this.statCache.clear();
        this.fx('ult', p, radius, .95, opera ? '#ff8fca' : heir ? '#ffd166' : '#64efd4');
        this.fx('ring', p, radius * .62, .55, '#ffffff').owner = p.playerId;
        for (const e of this.enemies) {
            if (e.hp <= 0 || dist2(e, p) > (radius + e.radius) ** 2) continue;
            this.hit(p, e, damage, 'ult', 210, false, false);
            e.stunned = Math.max(e.stunned, this.enemyDefs.get(e.typeId)!.grade === 'boss' ? role.bossStun : role.stun);
        }
        let cleared = 0;
        for (const b of this.shots) {
            if (b.kind === 'hostile' && dist2(b, p) <= radius ** 2) {
                b.remaining = 0;
                cleared++;
            }
        }
        if (opera) {
            this.ultEchoes.push({
                playerId: p.playerId,
                left: uc.opera.echoDelay,
                radius: uc.opera.echoRadius,
                damage: Math.max(1, Math.round(damage * uc.opera.echoDamageScale)),
                knock: uc.opera.echoKnock,
            });
        }
        if (heir) {
            if (cleared > 0)
                p.ultCharges = Math.min(uc.rebound.maxCharges, p.ultCharges + cleared);
            p.hp = Math.min(s.maxHp, p.hp + s.maxHp * uc.rebound.healRatio);
            this.fx('ward', p, 78, .72, '#ffe69e').owner = p.playerId;
        }
        this.word(p, opera ? '满堂彩！' : heir ? '狮醒！' : '镇魂！', true);
        return true;
    }
    applyUpgrade(playerId: string, key: StatKey): boolean {
        if (this.phase !== 'break' && this.phase !== 'victory' && this.phase !== 'perfect') return false;
        const player = this.playerById.get(playerId);
        if (!player?.alive || player.pendingUpgrades <= 0 || !statKeys.includes(key)) return false;
        addBonus(this.cfg, player, { [key]: this.cfg.rules.upgrades[key] });
        player.pendingUpgrades--;
        this.seq++;
        return true;
    }
    startWave(): boolean {
        if (this.phase !== 'ready' && this.phase !== 'break')
            return false;
        if (this.players.some(player => player.alive && player.pendingUpgrades > 0)) return false;
        const data = this.cfg.waves[this.wave];
        if (!data)
            return false;
        this.wave = data.wave;
        this.seq++;
        this.left = data.duration;
        this.phase = 'battle';
        this.bossFell = false;
        this.bonusEliteSpawned = data.specials.length > 0;
        const weighted = new Map(data.roster.map(id => [id, 1]));
        for (const [id, bias] of Object.entries(this.arena.rosterBias))
            if (bias.fromWave <= this.wave) weighted.set(id, bias.weight);
        this.roster = Array.from(weighted, ([id, weight]) => ({ id, weight }));
        this.spawnClock = 0;
        this.propClock = 5 + this.rng() * 4;
        this.eventClock = Math.min(10, Math.max(6, data.duration * 0.30));
        this.arenaEvents.length = 0;
        this.ultEchoes.length = 0;
        this.enemyKnockOwner.clear();
        this.statCache.clear();
        for (const p of this.players) {
            this.inputs.set(p.playerId, { x: 0, y: 0 });
            const rt = this.playerRuntime.get(p.playerId);
            if (rt) { rt.trailDist = 0; rt.trailCd = 0; rt.moveTime = 0; rt.campusCd = 0; rt.mountainCd = 0; }
            p.hurtTime = 0;
            p.ultCharges = 0;
            for (const w of p.weapons)
                w.cooldown = 0;
        }
        for (const type of data.specials)
            this.warn(type === '$boss' ? this.arena.boss : type);
        return true;
    }
    // 标签页切后台会有很大的 dt。丢掉暂停时段；只在本地用小步长处理碰撞。
    step(seconds: number): void {
        if (!Number.isFinite(seconds) || seconds <= 0)
            return;
        let rest = Math.min(seconds, .25);
        while (rest > 1e-8 && this.phase === 'battle') {
            const dt = Math.min(rest, 1 / 30, this.left);
            if (dt < 1e-8) {
                this.finish(false);
                break;
            }
            this.tick(dt);
            rest -= dt;
        }
    }
    stats(p: PlayerState) {
        let value = this.statCache.get(p.playerId);
        if (!value || this.phase !== 'battle') {
            value = buildStats(this.cfg, p, this.left);
            this.statCache.set(p.playerId, value);
        }
        return value;
    }
    livingNear(pos: XY): PlayerState | undefined { return nearest(pos, this.players, p => p.alive); }
    target(pos: XY, range: number): Target | undefined {
        const enemy = nearest(pos, this.enemies, e => e.hp > 0, range);
        return enemy ?? nearest(pos, this.props, p => p.hp > 0, range);
    }
    clampBody(p: XY, r: number): void {
        p.x = clamp(p.x, -this.arena.width / 2 + r, this.arena.width / 2 - r);
        p.y = clamp(p.y, -this.arena.height / 2 + r, this.arena.height / 2 - r);
    }
    private tick(dt: number): void {
        this.seq++;
        this.time += dt;
        this.left = Math.max(0, this.left - dt);
        this.statCache.clear();
        const uc = ultConfig(this.cfg), bp = bondProcConfig(this.cfg);
        for (const p of this.players) {
            if (!p.alive)
                continue;
            const s = this.stats(p), v = this.inputs.get(p.playerId)!, rt = this.playerRuntime.get(p.playerId)!;
            const prevX = p.x, prevY = p.y;
            p.x += v.x * s.moveSpeed * dt;
            p.y += v.y * s.moveSpeed * dt;
            this.clampBody(p, p.radius);
            const moved = Math.hypot(p.x - prevX, p.y - prevY);
            p.hurtTime = Math.max(0, p.hurtTime - dt);
            p.hp = Math.min(s.maxHp, p.hp + s.regen * dt);
            p.ult = Math.min(100, p.ult + dt * (0.65 + p.base.luckHarvest * .005));
            p.ultBuff = Math.max(0, p.ultBuff - dt);
            rt.trailCd = Math.max(0, rt.trailCd - dt);
            rt.campusCd = Math.max(0, rt.campusCd - dt);
            rt.mountainCd = Math.max(0, rt.mountainCd - dt);
            if (p.trait === 'deadline' && p.ultBuff > 0) {
                const d = uc.deadline;
                if (moved > 0.01) rt.trailDist += moved;
                else rt.trailDist = 0;
                if (rt.trailDist >= d.trailStep && rt.trailCd <= 0) {
                    rt.trailDist = 0;
                    rt.trailCd = d.trailCooldown;
                    const rawUlt = d.baseDamage + d.scaleDamage * s.damage;
                    const z = this.fx('zone', p, d.trailRadius, d.trailDuration, '#64efd4');
                    z.owner = p.playerId;
                    z.weaponId = 'ult:trail';
                    z.damage = Math.max(1, Math.round(rawUlt * d.trailDamageRatio));
                    z.slow = d.trailSlow;
                }
            }
            const counts = bondCounts(this.cfg, p);
            if (counts.campus >= bp.campus.minCount && moved >= s.moveSpeed * dt * 0.25) {
                rt.moveTime += dt;
                if (rt.moveTime >= bp.campus.moveSeconds && rt.campusCd <= 0) {
                    const target = nearest(p, this.enemies, e => e.hp > 0, bp.campus.range * s.area);
                    if (target) {
                        rt.campusCd = bp.campus.cooldown;
                        rt.moveTime = 0;
                        const beam = this.fx('beam', p, 11 * s.area, .26, '#64efd4', target);
                        beam.weaponId = 'bond:campus';
                        this.hit(p, target, bp.campus.damage + bp.campus.scaleDamage * s.damage, 'bond:campus', bp.campus.knock, true, false);
                    }
                }
            }
            else if (moved < s.moveSpeed * dt * 0.25) {
                rt.moveTime = 0;
            }
        }
        for (let i = this.ultEchoes.length - 1; i >= 0; i--) {
            const echo = this.ultEchoes[i];
            echo.left -= dt;
            if (echo.left > 0) continue;
            this.ultEchoes.splice(i, 1);
            const p = this.playerById.get(echo.playerId);
            if (!p?.alive) continue;
            this.fx('sound', p, echo.radius, .52, '#ff8fca').weaponId = 'ult:echo';
            for (const b of this.shots)
                if (b.kind === 'hostile' && dist2(b, p) <= echo.radius ** 2)
                    b.remaining = 0;
            for (const e of this.enemies)
                if (e.hp > 0 && dist2(e, p) <= (echo.radius + e.radius) ** 2)
                    this.hit(p, e, echo.damage, 'ult:echo', echo.knock, false, false);
        }
        const wave = this.cfg.waves[this.wave - 1];
        this.spawnClock -= dt;
        if (this.spawnClock <= 0 && this.left > this.cfg.rules.warning) {
            this.spawnClock += wave.interval * this.arena.spawnIntervalScale;
            for (let i = 0; i < wave.batch; i++) this.spawnFromRoster();
        }
        this.propClock -= dt;
        if (this.propClock <= 0 && this.props.length < 2) {
            this.propClock = 12 + this.rng() * 8;
            const pt = this.nearTeam(160, 320);
            this.props.push({ id: this.nextId++, ...pt, radius: 22, hp: 22 + 3 * this.wave, name: this.arena.prop });
        }
        this.eventClock -= dt;
        if (this.eventClock <= 0 && this.arenaEvents.length === 0 && this.left > 6) {
            if (this.spawnArenaEvent()) this.eventClock = 16;
            else this.eventClock = 1.5;
        }
        this.resolveWarnings(dt);
        for (const e of this.enemies)
            if (e.hp > 0)
                this.moveEnemy(e, dt);
        for (const p of this.players)
            if (p.alive)
                this.weapons.autoFire(p, dt);
        this.weapons.step(dt);
        this.resolveBossHazards();
        this.stepArenaEvents(dt);
        this.moveDrops(dt);
        for (let i = this.enemies.length - 1; i >= 0; i--)
            if (this.enemies[i].hp <= 0)
                this.enemyPool.give(this.enemies.splice(i, 1)[0]);
        for (let i = this.props.length - 1; i >= 0; i--)
            if (this.props[i].hp <= 0)
                this.props.splice(i, 1);
        for (let i = this.floats.length - 1; i >= 0; i--) {
            const f = this.floats[i];
            f.left -= dt;
            f.y += dt * 58;
            if (f.left <= 0)
                this.floatPool.give(this.floats.splice(i, 1)[0]);
        }
        if (!this.players.some(p => p.alive))
            this.finish(true);
        else if (this.bossFell || this.left < 1e-8)
            this.finish(false);
    }
    private nearTeam(min: number, max: number): XY {
        const alive = this.players.filter(player => player.alive);
        const p = alive[Math.floor(this.rng() * alive.length)] ?? { x: 0, y: 0 };
        const angle = this.rng() * Math.PI * 2, d = min + this.rng() * (max - min);
        const pos = { x: p.x + Math.cos(angle) * d, y: p.y + Math.sin(angle) * d };
        this.clampBody(pos, 52);
        return pos;
    }
    private spawnFromRoster(): void {
        let total = 0;
        for (const entry of this.roster)
            if (!this.bonusEliteSpawned || this.enemyDefs.get(entry.id)!.grade !== 'elite') total += entry.weight;
        let roll = this.rng() * total;
        for (const entry of this.roster) {
            const elite = this.enemyDefs.get(entry.id)!.grade === 'elite';
            if (elite && this.bonusEliteSpawned) continue;
            roll -= entry.weight;
            if (roll < 0) {
                if (this.warn(entry.id) && elite) this.bonusEliteSpawned = true;
                return;
            }
        }
    }
    warn(typeId: string, point?: XY, child = false): boolean {
        if (!this.enemyDefs.has(typeId) || this.enemies.length + this.warnings.length >= this.cfg.rules.maxEnemies)
            return false;
        const at = point ?? this.nearTeam(250, 405);
        this.warnings.push({ id: this.nextId++, typeId, x: at.x, y: at.y, left: this.cfg.rules.warning, child });
        return true;
    }
    private safePosition(mark: XY, radius: number): XY {
        const point = { x: mark.x, y: mark.y };
        this.clampBody(point, radius);
        const gap = (s: XY) => Math.min(...this.players.filter(p => p.alive).map(p => Math.sqrt(dist2(s, p)) - p.radius - radius));
        if (gap(point) >= this.cfg.rules.safeDistance)
            return point;
        // 找离所有存活玩家都远的边缘点；多人分守四角也不会刷在脚下。
        let score = -Infinity, best = point;
        const x = this.arena.width / 2 - radius - 4, y = this.arena.height / 2 - radius - 4;
        for (let i = 0; i <= 8; i++) {
            const f = i / 4 - 1;
            for (const test of [{ x: x * f, y }, { x: x * f, y: -y }, { x, y: y * f }, { x: -x, y: y * f }]) {
                const distance = gap(test);
                if (distance > score) {
                    score = distance;
                    best = test;
                }
            }
        }
        return best;
    }
    private resolveWarnings(dt: number): void {
        for (let i = this.warnings.length - 1; i >= 0; i--) {
            const m = this.warnings[i];
            m.left -= dt;
            if (m.left > 1e-7)
                continue;
            const d = this.enemyDefs.get(m.typeId)!, point = this.safePosition(m, d.radius);
            const e = this.enemyPool.take();
            const hp = d.hp * this.cfg.waves[this.wave - 1].hpScale * this.arena.difficulty * (m.child ? 0.55 : 1);
            Object.assign(e, { ...point, id: this.nextId++, radius: d.radius, typeId: d.id, hp, maxHp: hp, flash: 0,
                pushX: 0, pushY: 0, timer: 1, action: 'walk', dirX: 0, dirY: 0, slowed: 0, stunned: 0, splitChild: m.child });
            this.enemies.push(e);
            this.warnings.splice(i, 1);
        }
    }
    private enemyDamageScale(): number { return 1 + Math.max(0, this.wave - 1) * 0.038; }
    private moveEnemy(e: EnemyState, dt: number): void {
        const p = this.livingNear(e);
        if (!p)
            return;
        const d = this.enemyDefs.get(e.typeId)!, gap = Math.sqrt(dist2(e, p));
        const dir = unit(p.x - e.x, p.y - e.y);
        e.flash = Math.max(0, e.flash - dt);
        e.slowed = Math.max(0, e.slowed - dt);
        e.stunned = Math.max(0, e.stunned - dt);
        e.timer -= dt;
        if (d.grade === 'boss' && (e.typeId === 'lionKing' || e.typeId === 'cliffLord')) {
            this.moveBoss(e, p, gap, dir, dt);
            return;
        }
        let dx = dir.x, dy = dir.y, speed = d.speed * (e.slowed > 0 ? 0.48 : 1);
        if (d.ai === 'charge') {
            if (e.action === 'walk' && gap < 345 && e.timer <= 0) {
                e.action = 'aim';
                e.timer = d.grade === 'boss' ? .72 : .55;
                e.dirX = dir.x;
                e.dirY = dir.y;
            }
            else if (e.action === 'aim' && e.timer <= 0) {
                e.action = 'rush';
                e.timer = .45;
            }
            else if (e.action === 'rush' && e.timer <= 0) {
                e.action = 'walk';
                e.timer = 1.55;
            }
            if (e.action === 'aim' || (e.action === 'walk' && d.grade === 'boss' && e.timer > 1.27))
                speed = 0;
            if (e.action === 'rush') {
                dx = e.dirX;
                dy = e.dirY;
                speed *= 3.6;
            }
        }
        else if (d.ai === 'ranged') {
            speed *= gap > 260 ? 1 : gap < 170 ? -0.7 : 0;
            if (gap < 475 && e.timer <= 0 && e.stunned <= 0) {
                e.timer = d.grade === 'boss' ? 1.15 : 2.1;
                const count = d.grade === 'boss' ? 5 : d.grade === 'elite' ? 3 : 1;
                if (d.grade !== 'boss') this.fx('ring', e, e.radius + 12, .31, d.color, p).weaponId = 'foe:' + d.id;
                for (let i = 0; i < count; i++) {
                    const a = Math.atan2(dir.y, dir.x) + (i - (count - 1) / 2) * .21;
                    const s = this.shot('hostile', e, '', d.id, 1, 7, 2.8);
                    s.vx = Math.cos(a) * 190;
                    s.vy = Math.sin(a) * 190;
                    s.damage = d.damage * this.enemyDamageScale();
                }
            }
        }
        if (e.stunned > 0)
            speed = 0;
        e.x += (dx * speed + e.pushX) * dt;
        e.y += (dy * speed + e.pushY) * dt;
        const ko = this.enemyKnockOwner.get(e.id);
        if (ko) {
            ko.ttl -= dt;
            const bp = bondProcConfig(this.cfg).mountain;
            const halfW = this.arena.width / 2 - e.radius, halfH = this.arena.height / 2 - e.radius;
            const hitWall = (e.x <= -halfW + bp.margin && e.pushX < -20)
                || (e.x >= halfW - bp.margin && e.pushX > 20)
                || (e.y <= -halfH + bp.margin && e.pushY < -20)
                || (e.y >= halfH - bp.margin && e.pushY > 20);
            if (hitWall && Math.hypot(e.pushX, e.pushY) >= 35) {
                this.triggerMountainShatter(ko.playerId, e);
            }
            if (ko.ttl <= 0)
                this.enemyKnockOwner.delete(e.id);
        }
        e.pushX *= Math.exp(-9 * dt);
        e.pushY *= Math.exp(-9 * dt);
        this.clampBody(e, e.radius);
        // 索敌选最近一人，但碰撞遍历所有人。
        if (e.stunned <= 0)
            for (const member of this.players) {
                if (member.alive && dist2(e, member) <= (e.radius + member.radius) ** 2 && member.hurtTime <= 0) {
                    this.hurt(member, d.damage * this.enemyDamageScale(), e.typeId);
                    if (d.grade !== 'boss') this.fx('slash', e, e.radius + 17, .29, d.color, member).weaponId = 'foe:' + d.id;
                }
            }
    }
    private moveBoss(e: EnemyState, player: PlayerState, gap: number, dir: XY, dt: number): void {
        const d = this.enemyDefs.get(e.typeId)!;
        const lion = e.typeId === 'lionKing', fierce = e.hp <= e.maxHp * .5;
        const moves = lion ? LION_MOVES : CLIFF_MOVES;
        let c = this.bossCombat.get(e.id);
        if (!c) {
            c = { index: 0, chargeLeft: 0, aimX: e.x, aimY: e.y, readyAt: this.time + .6, walkAt: 0, farTime: 0, phaseAnnounced: false };
            this.bossCombat.set(e.id, c);
        }
        if (fierce && !c.phaseAnnounced) {
            c.phaseAnnounced = true;
            this.fx('phase', e, e.radius * 2.45, 1.15, '#ff4d6d').weaponId = e.typeId;
        }
        c.farTime = gap > 330 ? c.farTime + dt : Math.max(0, c.farTime - dt * 1.6);
        let dx = dir.x, dy = dir.y;
        let speed = d.speed * (e.slowed > 0 ? .65 : 1) * (lion ? 1 : gap > 290 ? 1 : gap < 190 ? -.46 : 0);
        if (gap > 470) speed *= 1.16;
        if (gap > 620) speed *= 1.2;
        if (e.action === 'aim') {
            speed = 0;
            if (e.timer <= 0) {
                e.action = 'rush';
                c.chargeLeft = .45;
            }
        }
        const dmg = d.damage * this.enemyDamageScale();
        if (e.action === 'rush') {
            dx = e.dirX; dy = e.dirY;
            speed = d.speed * 3.6; // Matches the fixed preview corridor.
            c.chargeLeft -= dt;
        } else if (c.move) {
            speed = 0;
            if (this.time + 1e-8 >= c.readyAt) {
                if (c.move === 'ghostVolley') {
                    const count = fierce ? 16 : 12, offset = Math.atan2(c.aimY - e.y, c.aimX - e.x) + Math.PI / count;
                    for (let i = 0; i < count; i++)
                        this.bossShot(e, offset + 2 * Math.PI * i / count, fierce ? 240 : 213, dmg * .86, 8);
                    this.fx('ring', e, 98, .32, '#c07cf6').weaponId = e.typeId;
                } else if (c.move === 'fan') {
                    const count = fierce ? 7 : 5, angle = Math.atan2(c.aimY - e.y, c.aimX - e.x);
                    for (let i = 0; i < count; i++)
                        this.bossShot(e, angle + (i - (count - 1) / 2) * .21, 213, dmg * .82, 8);
                    this.fx('ring', e, 73, .25, '#ecc1a1').weaponId = e.typeId;
                }
                c.move = undefined;
                c.walkAt = this.time + .27;
                c.readyAt = this.time + (fierce ? .85 : 1.24);
            }
        } else if (e.action === 'walk' && this.time >= c.readyAt && e.stunned <= 0) {
            let move = moves[c.index % moves.length];
            // 远程风筝惩罚：贴不上身时，狮子改用幽焰环弹，巨灵改用落岩，不再原地散步。
            const far = c.farTime > 1.6;
            if (far && lion && (move === 'dash' || move === 'reap')) move = 'ghostVolley';
            if (far && !lion && move === 'quake') move = 'rockfall';
            const range = (move === 'dash' ? 235 : move === 'quake' ? 390 : move === 'reap' ? 340 : 475)
                + (far && move !== 'dash' && move !== 'reap' && move !== 'quake' ? 160 : 0);
            if (gap <= range || (move === 'quake' && gap <= 475)) {
                const facing = gap > .01 ? dir : { x: 1, y: 0 };
                c.index++;
                c.aimX = player.x; c.aimY = player.y;
                e.dirX = facing.x; e.dirY = facing.y;
                speed = 0;
                if (move === 'dash') {
                    e.action = 'aim';
                    e.timer = .72;
                } else {
                    c.move = move;
                    if (move === 'reap') {
                        for (let i = 0; i < 3; i++) {
                            const r = 92 + i * 82;
                            this.queueBossHazard(e, e.x + facing.x * r, e.y + facing.y * r, fierce ? 67 : 60, 0,
                                .60 + i * .18, dmg * 1.07);
                        }
                        c.readyAt = this.time + .98;
                    } else if (move === 'ghostVolley') {
                        this.fx('ring', e, 83, .58, '#af6deb').weaponId = e.typeId;
                        c.readyAt = this.time + .59;
                    } else if (move === 'fan') {
                        this.fx('ring', e, 58, .43, '#df9a73').weaponId = e.typeId;
                        c.readyAt = this.time + .44;
                    } else if (move === 'rockfall') {
                        for (let i = 0; i < 3; i++) {
                            const side = i === 0 ? 0 : i === 1 ? -1 : 1;
                            const spread = side * (fierce ? 83 : 94);
                            this.queueBossHazard(e, c.aimX - facing.y * spread, c.aimY + facing.x * spread,
                                fierce ? 67 : 58, 0, .78 + i * .19, dmg * 1.12);
                        }
                        c.readyAt = this.time + 1.18;
                    } else {
                        const first = fierce ? 91 : 85;
                        const second = fierce ? 235 : 220;
                        const third = fierce ? 405 : 385;
                        this.queueBossHazard(e, e.x, e.y, first, 0, .65, dmg);
                        this.queueBossHazard(e, e.x, e.y, second, first, .90, dmg * .97);
                        this.queueBossHazard(e, e.x, e.y, third, second, 1.17, dmg * .93);
                        c.readyAt = this.time + 1.19;
                    }
                }
            } else if (!lion && (move === 'quake' || move === 'rockfall')) speed = Math.max(speed, d.speed * .7);
        }
        const isRushing = e.action === 'rush';
        const canPush = e.action === 'walk' && !c.move && this.time >= c.walkAt;
        if (e.stunned > 0 && e.action !== 'rush') speed = 0;
        if (this.time < c.walkAt) speed = 0;
        const moveDt = isRushing ? Math.min(dt, Math.max(0, c.chargeLeft + dt)) : dt;
        e.x += (dx * speed + (canPush ? e.pushX * .22 : 0)) * moveDt;
        e.y += (dy * speed + (canPush ? e.pushY * .22 : 0)) * moveDt;
        e.pushX *= Math.exp(-10 * dt);
        e.pushY *= Math.exp(-10 * dt);
        this.clampBody(e, e.radius);
        if (e.stunned <= 0 && (isRushing || canPush)) {
            for (const member of this.players)
                if (member.alive && dist2(e, member) <= (e.radius + member.radius) ** 2)
                    this.hurt(member, dmg * (isRushing ? 1.15 : .73), e.typeId);
        }
        if (isRushing && c.chargeLeft <= 1e-8) {
            e.action = 'walk';
            c.walkAt = this.time + .31;
            c.readyAt = this.time + (fierce ? .78 : 1.03);
        }
    }
    private bossShot(e: EnemyState, angle: number, speed: number, power: number, radius: number): void {
        const b = this.shot('hostile', e, '', e.typeId, 1, radius, 3.2);
        b.vx = Math.cos(angle) * speed; b.vy = Math.sin(angle) * speed; b.damage = power;
    }
    private queueBossHazard(e: EnemyState, x: number, y: number, radius: number, inner: number, delay: number, power: number): void {
        const at = { x, y };
        this.clampBody(at, 14);
        if (this.bossHazards.some(h => h.source === e.id && h.radius === radius && dist2(h, at) < 16)) return;
        const warning = this.fx('hazard', at, radius, delay + .034, e.typeId === 'lionKing' ? LION_RING_COLOR : CLIFF_RING_COLOR,
            { x: inner, y: 0 });
        warning.weaponId = e.typeId;
        this.bossHazards.push({ ...at, source: e.id, typeId: e.typeId, radius, inner, warning: warning.id, time: this.time + delay, power });
    }
    private resolveBossHazards(): void {
        for (let i = this.bossHazards.length - 1; i >= 0; i--) {
            const h = this.bossHazards[i];
            const alive = this.enemies.some(e => e.id === h.source && e.hp > 0);
            if (alive && this.time + 1e-8 < h.time) continue;
            this.bossHazards.splice(i, 1);
            const effect = this.effects.findIndex(f => f.id === h.warning);
            if (effect >= 0) this.recycleEffect(effect);
            if (!alive) continue;
            this.fx('hazardBurst', h, h.radius, .46, h.typeId === 'lionKing' ? LION_RING_COLOR : CLIFF_RING_COLOR,
                { x: h.inner, y: 0 }).weaponId = h.typeId;
            for (const p of this.players) {
                const distance2 = dist2(h, p);
                if (p.alive && distance2 >= h.inner ** 2 && distance2 <= h.radius ** 2) this.hurt(p, h.power, h.typeId);
            }
        }
    }
    hurt(p: PlayerState, amount: number, sourceId = ''): void {
        if (!p.alive || p.hurtTime > 0)
            return;
        const defense = this.stats(p).defenseDodge;
        const dodge = this.rng() < Math.min(.60, defense * .009);
        p.hurtTime = .52;
        if (dodge)
            this.word(p, '闪', false);
        else {
            p.hurtCount++;
            if (sourceId) p.lastHurtSource = sourceId;
            p.hp = Math.max(0, p.hp - amount * 100 / (100 + defense * 2));
        }
        if (p.hp <= 0)
            p.alive = false;
        if (p.trait === 'rebound') {
            this.fx('ring', p, 128, .27, '#ffe69e');
            for (const e of this.enemies)
                if (e.hp > 0 && dist2(e, p) <= (128 + e.radius) ** 2)
                    this.hit(p, e, 12 + Math.round(defense * 1.8), 'trait:rebound', 92, false);
        }
    }
    noteFire(red: boolean): void {
        this.feedback.shot++;
        if (red) this.feedback.red++;
    }
    // 所有命中走同一个入口：防止穿透、爆炸或同帧多把武器重复结算首杀和掉落。
    hit(p: PlayerState, target: Target, raw: number, weaponId: string, knock: number, allowCrit = true, allowBondProc = true): void {
        if (target.hp <= 0)
            return;
        const s = this.stats(p), weapon = this.weaponDefs.get(weaponId);
        const heritageBonus = p.trait === 'opera' && weapon?.tag === 'heritage' ? 0.15 : 0;
        const chance = s.critRate + heritageBonus;
        const crit = allowCrit && this.rng() < Math.min(1, chance);
        const damage = Math.max(1, Math.round(raw * s.damage * (crit ? s.critMultiplier : 1)));
        this.feedback.hit++;
        if (crit) this.feedback.critical++;
        p.ult = Math.min(100, p.ult + (crit ? .35 : .14));
        if ('typeId' in target) {
            const actual = Math.max(0, Math.min(target.hp, damage));
            const bucket = weaponId === 'ult' || weaponId.startsWith('ult:') ? '__ult__'
                : this.weaponDefs.has(weaponId) ? weaponId : weaponId;
            if (actual > 0 && bucket)
                p.damageBySource[bucket] = (p.damageBySource[bucket] ?? 0) + actual;
        }
        target.hp -= damage;
        this.word(target, (crit ? '破！ ' : '') + damage, crit);
        if ('typeId' in target) {
            const dir = unit(target.x - p.x, target.y - p.y);
            target.flash = .10;
            target.pushX += dir.x * knock * s.area * 5;
            target.pushY += dir.y * knock * s.area * 5;
            if (knock > 0 && allowBondProc && bondCounts(this.cfg, p).mountain >= bondProcConfig(this.cfg).mountain.minCount)
                this.enemyKnockOwner.set(target.id, { playerId: p.playerId, ttl: 0.7 });
            if (target.hp <= 0)
                this.kill(p, target);
        }
        else if (target.hp <= 0) {
            this.drop('bean', target, 1);
            this.drop('heal', target, 15);
            if (this.rng() < Math.min(.8, .12 + p.base.luckHarvest * .008))
                this.drop('box', target, 1);
        }
        if (crit && p.trait === 'opera' && ++p.crits >= 12) {
            p.crits = 0;
            this.fx('sound', p, OPERA_RADIUS, .48, '#ffa2dc');
            for (const e of this.enemies) {
                if (e.hp > 0 && dist2(e, p) <= OPERA_RADIUS ** 2)
                    this.hit(p, e, 8, 'trait:opera', 96, false);
            }
            for (const b of this.shots)
                if (b.kind === 'hostile' && dist2(b, p) <= OPERA_RADIUS ** 2)
                    b.remaining = 0;
        }
    }
    private kill(p: PlayerState, e: EnemyState): void {
        const d = this.enemyDefs.get(e.typeId)!;
        p.kills++;
        p.ult = Math.min(100, p.ult + (d.grade === 'boss' ? 12 : d.grade === 'elite' ? 4.5 : 1.1));
        this.event({ kind: 'kill', playerId: p.playerId, sourceId: d.id });
        for (let n = 0; n < d.beans; n++) {
            const gold = this.bag > 0;
            if (gold)
                this.bag--;
            this.drop(gold ? 'gold' : 'bean', e, gold ? 2 : 1);
        }
        if (d.grade === 'elite')
            this.drop('goldBox', e, 1, p.playerId);
        if (d.grade === 'boss' && this.wave === this.cfg.waves.length && this.left > 1e-7) {
            this.drop('goldBox', e, 1, p.playerId);
            this.bossFell = true;
        }
        if (d.child && !e.splitChild) {
            this.warn(d.child, { x: e.x - 24, y: e.y }, true);
            this.warn(d.child, { x: e.x + 24, y: e.y }, true);
        }
    }
    drop(kind: DropState['kind'], at: XY, value: number, ownerId = ''): DropState {
        const d = this.dropPool.take();
        Object.assign(d, { id: this.nextId++, kind, value: Math.max(0, Math.round(value)), ownerId, radius: kind === 'goldBox' ? 14 : kind === 'gold' ? 9 : 7,
            x: at.x + (this.rng() - .5) * 24, y: at.y + (this.rng() - .5) * 24 });
        this.clampBody(d, d.radius);
        this.drops.push(d);
        return d;
    }
    private moveDrops(dt: number): void {
        for (let i = this.drops.length - 1; i >= 0; i--) {
            const d = this.drops[i], p = this.dropOwner(d);
            if (!p)
                continue;
            const gap = Math.sqrt(dist2(d, p));
            if (gap > 132)
                continue;
            const step = (270 + (132 - gap) * 4) * dt;
            if (gap <= step + p.radius + d.radius) {
                this.feedback.pickup++;
                if (d.kind === 'bean' || d.kind === 'gold') {
                    // One pickup flare per player per few frames, even when vacuuming a pile.
                    const ink = d.kind === 'gold' ? '#ffd166' : '#58fabb';
                    if (!this.effects.some(f => f.owner === p.playerId && f.weaponId.startsWith('pickup:') && f.left > .26)) {
                        const pulse = this.fx('ring', p, 33, .34, ink, d);
                        pulse.owner = p.playerId; pulse.weaponId = 'pickup:' + d.kind;
                    }
                }
                if (d.kind === 'heal')
                    p.hp = Math.min(this.stats(p).maxHp, p.hp + (d.value + 2 * p.base.regen) * this.stats(p).healFactor);
                else if (d.kind === 'box')
                    p.normalBoxes++;
                else if (d.kind === 'goldBox')
                    p.goldBoxes++;
                else {
                    p.coins += d.value;
                    gainExperience(p, d.value);
                }
                this.dropPool.give(this.drops.splice(i, 1)[0]);
            }
            else {
                d.x += (p.x - d.x) / gap * step;
                d.y += (p.y - d.y) / gap * step;
            }
        }
    }
    private dropOwner(d: DropState): PlayerState | undefined {
        const owner = this.playerById.get(d.ownerId);
        return owner?.alive ? owner : this.livingNear(d);
    }
    shot(kind: ShotKind, pos: XY, owner: string, weaponId: string, tier: Tier, radius: number, life: number): ProjectileState {
        const s = this.shotPool.take();
        Object.assign(s, { id: this.nextId++, x: pos.x, y: pos.y, radius, kind, owner, weaponId, tier, vx: 0, vy: 0,
            remaining: life, lifetime: life, damage: 0, knock: 0, reach: 0, returning: false, limit: 1, toX: pos.x, toY: pos.y });
        this.shots.push(s);
        return s;
    }
    recycleShot(i: number): void { this.shotPool.give(this.shots.splice(i, 1)[0]); }
    recycleEffect(i: number): void { this.effectPool.give(this.effects.splice(i, 1)[0]); }
    fx(kind: EffectKind, at: XY, radius: number, life: number, color: string, to: XY = at): EffectState {
        const v = this.effectPool.take();
        Object.assign(v, { id: this.nextId++, x: at.x, y: at.y, radius, kind, owner: '', weaponId: '', tier: 1,
            toX: to.x, toY: to.y, left: life, duration: life, damage: 0, pulse: 0, slow: 0, color });
        this.effects.push(v);
        return v;
    }
    private word(at: XY, text: string, critical: boolean): void {
        if (this.floats.length >= 90)
            return;
        const f = this.floatPool.take();
        Object.assign(f, { id: this.nextId++, x: at.x, y: at.y + 20, text, critical, left: critical ? 0.65 : 0.44 });
        this.floats.push(f);
    }
    private finish(defeated: boolean): void {
        if (defeated) {
            this.bag = 0;
            for (const player of this.players) player.pendingUpgrades = 0;
        } else {
            for (const d of this.drops) {
                if (d.kind === 'bean' || d.kind === 'gold')
                    this.bag = Math.min(this.cfg.rules.bagLimit, this.bag + (d.kind === 'bean' ? 1 : d.value));
                if (d.kind === 'box' || d.kind === 'goldBox') {
                    const owner = this.dropOwner(d);
                    if (owner && d.kind === 'goldBox')
                        owner.goldBoxes++;
                    else if (owner)
                        owner.normalBoxes++;
                }
            }
            for (const p of this.players)
                if (p.alive) {
                    p.pendingUpgrades = Math.max(1, p.pendingUpgrades);
                    p.coins += Math.round(p.base.luckHarvest);
                    p.base.luckHarvest = Math.ceil(p.base.luckHarvest * 108 / 100);
                }
        }
        const final = this.wave === this.cfg.waves.length;
        for (const p of this.players) {
            p.ultBuff = 0;
            p.ultCharges = 0;
        }
        this.phase = defeated ? 'defeat' : final ? (this.bossFell ? 'perfect' : 'victory') : 'break';
        if (!defeated && final)
            for (const p of this.players)
                if (p.alive)
                    this.event({ kind: 'win', playerId: p.playerId, sourceId: this.arena.id });
        while (this.enemies.length)
            this.enemyPool.give(this.enemies.pop()!);
        while (this.shots.length)
            this.shotPool.give(this.shots.pop()!);
        while (this.drops.length)
            this.dropPool.give(this.drops.pop()!);
        while (this.floats.length)
            this.floatPool.give(this.floats.pop()!);
        this.warnings.length = 0;
        this.bossCombat.clear();
        this.bossHazards.length = 0;
        this.ultEchoes.length = 0;
        this.enemyKnockOwner.clear();
        this.arenaEvents.length = 0;
        this.props.length = 0;
        while (this.effects.length)
            this.effectPool.give(this.effects.pop()!);
    }
    private triggerMountainShatter(playerId: string, e: EnemyState): void {
        const p = this.playerById.get(playerId), rt = this.playerRuntime.get(playerId);
        const bp = bondProcConfig(this.cfg).mountain;
        if (!p?.alive || !rt || rt.mountainCd > 0 || bondCounts(this.cfg, p).mountain < bp.minCount)
            return;
        rt.mountainCd = bp.cooldown;
        this.enemyKnockOwner.delete(e.id);
        e.pushX = 0;
        e.pushY = 0;
        const s = this.stats(p), radius = bp.radius * s.area;
        const dmg = Math.round(bp.damage + bp.scaleDamage * s.damage);
        this.fx('ember', e, radius, .42, '#ff9854').weaponId = 'bond:mountain';
        this.word(e, '碎岩!', false);
        for (const other of this.enemies) {
            if (other.hp > 0 && dist2(other, e) <= (radius + other.radius) ** 2)
                this.hit(p, other, dmg, 'bond:mountain', 0, false, false);
        }
    }
    private isHazardUnsafe(pt: XY): boolean {
        for (const w of this.warnings)
            if (dist2(pt, w) < 95 ** 2) return true;
        for (const h of this.bossHazards)
            if (dist2(pt, h) < (h.radius + 52) ** 2) return true;
        for (const e of this.enemies) {
            if (e.hp > 0 && (e.action === 'aim' || e.action === 'rush')) {
                const end = { x: e.x + e.dirX * 200, y: e.y + e.dirY * 200 };
                if (segmentDistance2(e, end, pt) < (e.radius + 70) ** 2) return true;
            }
        }
        return false;
    }
    private safeEventPoint(anchor: XY, minDist: number, maxDist: number, exclude?: XY, excludeMin = 0): XY | undefined {
        const baseAngle = this.rng() * Math.PI * 2;
        for (let i = 0; i < 24; i++) {
            const angle = baseAngle + (i / 24) * Math.PI * 2;
            const d = minDist + ((i * 7) % 11) / 10 * (maxDist - minDist);
            const pt = { x: anchor.x + Math.cos(angle) * d, y: anchor.y + Math.sin(angle) * d };
            this.clampBody(pt, 64);
            if (exclude && dist2(pt, exclude) < excludeMin ** 2) continue;
            if (!this.isHazardUnsafe(pt)) return pt;
        }
        return undefined;
    }
    spawnArenaEvent(): boolean {
        const alive = this.players.filter(p => p.alive);
        if (!alive.length) return false;
        const anchor = alive[Math.floor(this.rng() * alive.length)];
        const gid = this.eventGroupSeq++;
        if (this.arena.id === 'danxia') {
            const nearPt = this.safeEventPoint(anchor, 140, 200);
            if (!nearPt) return false;
            const farPt = this.safeEventPoint(anchor, 300, 400, nearPt, 140);
            if (!farPt) return false;
            this.eventClock = 16;
            this.arenaEvents.push(
                { id: this.nextId++, x: nearPt.x, y: nearPt.y, radius: 26, groupId: gid, kind: 'fruitCoins', label: '灵果·灵气', left: 12, duration: 12 },
                { id: this.nextId++, x: farPt.x, y: farPt.y, radius: 26, groupId: gid, kind: 'fruitHeal', label: '灵果·治疗', left: 12, duration: 12 },
            );
            return true;
        }
        const pt = this.safeEventPoint(anchor, 150, 260);
        if (!pt) return false;
        this.eventClock = 16;
        this.arenaEvents.push({ id: this.nextId++, x: pt.x, y: pt.y, radius: 26, groupId: gid, kind: 'teaHeal', label: '柠檬茶摊·治疗', left: 11, duration: 11 });
        return true;
    }
    private stepArenaEvents(dt: number): void {
        for (let i = this.arenaEvents.length - 1; i >= 0; i--) {
            const ev = this.arenaEvents[i];
            if (!ev) continue;
            ev.left -= dt;
            if (ev.left <= 0) {
                this.arenaEvents.splice(i, 1);
                continue;
            }
            let taker: PlayerState | undefined;
            for (const p of this.players) {
                if (p.alive && dist2(p, ev) <= (p.radius + ev.radius) ** 2) {
                    taker = p;
                    break;
                }
            }
            if (!taker) continue;
            if (ev.kind === 'fruitCoins') {
                taker.coins += 12;
                gainExperience(taker, 10);
                this.fx('ring', ev, 56, .42, '#ffd166');
                this.word(taker, '灵果 +12灵气', false);
            }
            else {
                const s = this.stats(taker);
                const heal = (ev.kind === 'fruitHeal' ? 30 : 24) * s.healFactor;
                taker.hp = Math.min(s.maxHp, taker.hp + heal);
                this.fx('ring', ev, 58, .42, '#5ee8c8');
                this.word(taker, (ev.kind === 'fruitHeal' ? '灵果 +' : '柠檬茶 +') + Math.round(heal), false);
            }
            const gid = ev.groupId;
            for (let j = this.arenaEvents.length - 1; j >= 0; j--) {
                if (this.arenaEvents[j].groupId === gid)
                    this.arenaEvents.splice(j, 1);
            }
            i = Math.min(i, this.arenaEvents.length);
        }
    }
}
