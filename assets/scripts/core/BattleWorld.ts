import type { ArenaData, AuthorityPort, BattleFeedback, Config, DropState, EffectKind, EffectState, EnemyState, FloatState, InputCommand, Member, Phase, PlayerState, ProjectileState, PropState, Random, ShotKind, StatKey, Tier, ViewFrame, WarningState, WorldEvent, WorldFrame, XY } from './Types';
import { addBonus, buildStats, clamp, configIndex, dist2, gainExperience, nearest, statKeys, unit } from './Rules';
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
    private bossFell = false;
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
                normalBoxes: 0, goldBoxes: 0 };
            p.hp = buildStats(cfg, p, Infinity).maxHp;
            this.players.push(p);
            this.playerById.set(p.playerId, p);
            this.inputs.set(p.playerId, { x: 0, y: 0 });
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
            drops: this.drops, props: this.props, effects: this.effects, floats: this.floats };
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
        this.statCache.clear();
        for (const p of this.players) {
            this.inputs.set(p.playerId, { x: 0, y: 0 });
            p.hurtTime = 0;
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
        for (const p of this.players) {
            if (!p.alive)
                continue;
            const s = this.stats(p), v = this.inputs.get(p.playerId)!;
            p.x += v.x * s.moveSpeed * dt;
            p.y += v.y * s.moveSpeed * dt;
            this.clampBody(p, p.radius);
            p.hurtTime = Math.max(0, p.hurtTime - dt);
            p.hp = Math.min(s.maxHp, p.hp + s.regen * dt);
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
        this.resolveWarnings(dt);
        for (const e of this.enemies)
            if (e.hp > 0)
                this.moveEnemy(e, dt);
        for (const p of this.players)
            if (p.alive)
                this.weapons.autoFire(p, dt);
        this.weapons.step(dt);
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
        let dx = dir.x, dy = dir.y, speed = d.speed * (e.slowed > 0 ? 0.48 : 1);
        if (d.ai === 'charge') {
            if (e.action === 'walk' && gap < 345 && e.timer <= 0) {
                e.action = 'aim';
                e.timer = .55;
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
            if (e.action === 'aim')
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
                for (let i = 0; i < count; i++) {
                    const a = Math.atan2(dir.y, dir.x) + (i - (count - 1) / 2) * .21;
                    const s = this.shot('hostile', e, '', '', 1, 7, 2.8);
                    s.vx = Math.cos(a) * 190;
                    s.vy = Math.sin(a) * 190;
                    s.damage = d.damage;
                }
            }
        }
        if (e.stunned > 0)
            speed = 0;
        e.x += (dx * speed + e.pushX) * dt;
        e.y += (dy * speed + e.pushY) * dt;
        e.pushX *= Math.exp(-9 * dt);
        e.pushY *= Math.exp(-9 * dt);
        this.clampBody(e, e.radius);
        // 索敌选最近一人，但碰撞遍历所有人。
        if (e.stunned <= 0)
            for (const member of this.players) {
                if (member.alive && dist2(e, member) <= (e.radius + member.radius) ** 2)
                    this.hurt(member, d.damage);
            }
    }
    hurt(p: PlayerState, amount: number): void {
        if (!p.alive || p.hurtTime > 0)
            return;
        const defense = this.stats(p).defenseDodge;
        const dodge = this.rng() < Math.min(.60, defense * .009);
        p.hurtTime = .52;
        if (dodge)
            this.word(p, '闪', false);
        else {
            p.hurtCount++;
            p.hp = Math.max(0, p.hp - amount * 100 / (100 + defense * 2));
        }
        if (p.hp <= 0)
            p.alive = false;
        if (p.trait === 'rebound') {
            this.fx('ring', p, 128, .27, '#ffe69e');
            for (const e of this.enemies)
                if (e.hp > 0 && dist2(e, p) <= (128 + e.radius) ** 2)
                    this.hit(p, e, 12 + Math.round(defense * 1.8), '', 92, false);
        }
    }
    noteFire(red: boolean): void {
        this.feedback.shot++;
        if (red) this.feedback.red++;
    }
    // 所有命中走同一个入口：防止穿透、爆炸或同帧多把武器重复结算首杀和掉落。
    hit(p: PlayerState, target: Target, raw: number, weaponId: string, knock: number, allowCrit = true): void {
        if (target.hp <= 0)
            return;
        const s = this.stats(p), weapon = this.weaponDefs.get(weaponId);
        const heritageBonus = p.trait === 'opera' && weapon?.tag === 'heritage' ? 0.15 : 0;
        const chance = s.critRate + heritageBonus;
        const crit = allowCrit && this.rng() < Math.min(1, chance);
        const damage = Math.max(1, Math.round(raw * s.damage * (crit ? s.critMultiplier : 1)));
        this.feedback.hit++;
        if (crit) this.feedback.critical++;
        target.hp -= damage;
        this.word(target, (crit ? '破！ ' : '') + damage, crit);
        if ('typeId' in target) {
            const dir = unit(target.x - p.x, target.y - p.y);
            target.flash = .10;
            target.pushX += dir.x * knock * s.area * 5;
            target.pushY += dir.y * knock * s.area * 5;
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
                    this.hit(p, e, 8, '', 96, false);
            }
            for (const b of this.shots)
                if (b.kind === 'hostile' && dist2(b, p) <= OPERA_RADIUS ** 2)
                    b.remaining = 0;
        }
    }
    private kill(p: PlayerState, e: EnemyState): void {
        const d = this.enemyDefs.get(e.typeId)!;
        p.kills++;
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
        this.props.length = 0;
        while (this.effects.length)
            this.effectPool.give(this.effects.pop()!);
    }
}
