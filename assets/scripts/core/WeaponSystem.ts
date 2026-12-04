import type { BattleWorld, Target } from './BattleWorld';
import type { PlayerState, ProjectileState, WeaponData, WeaponSlot, EffectKind, XY } from './Types';
import { dist2, nearest, segmentDistance2, ultConfig, unit, weaponAnchor } from './Rules';
// 房主与画面用同一个几何公式定位悬浮武器，武器冷却按槽位独立保存。
export class WeaponSystem {
    constructor(private readonly world: BattleWorld) { }
    autoFire(p: PlayerState, dt: number): void {
        const world = this.world, stats = world.stats(p);
        for (let i = 0; i < p.weapons.length; i++) {
            const slot = p.weapons[i], w = world.weaponDefs.get(slot.weaponId)!, r = w.ranks[slot.tier - 1];
            const from = weaponAnchor(p, i, p.weapons.length, world.time, w.pattern === 'book' && slot.tier === 4);
            slot.cooldown -= dt;
            if (w.pattern === 'book' && slot.tier === 4) {
                for (const b of world.shots)
                    if (b.kind === 'hostile' && dist2(from, b) <= (r.radius * stats.area + b.radius) ** 2)
                        b.remaining = 0;
                if (slot.cooldown <= 0) {
                    world.noteFire(true);
                    this.visual(w, slot.tier, 'ward', from, r.radius * stats.area, .23);
                    this.blast(p, from, r.radius * stats.area, r.damage, w.id, r.knock);
                    slot.cooldown = .23 / stats.attackSpeed;
                }
                continue;
            }
            if (slot.cooldown > 0)
                continue;
            const target = world.target(from, r.range * stats.area);
            if (!target)
                continue;
            slot.cooldown = r.cooldown / stats.attackSpeed;
            world.noteFire(slot.tier === 4);
            this.fire(p, slot, w, from, target);
        }
    }
    private fire(p: PlayerState, slot: WeaponSlot, w: WeaponData, from: XY, target: Target): void {
        const world = this.world, red = slot.tier === 4, r = w.ranks[slot.tier - 1], area = world.stats(p).area;
        const dir = unit(target.x - from.x, target.y - from.y);
        let dmg = r.damage, knock = r.knock, counterRange = 0;
        if (p.trait === 'rebound' && p.ultCharges > 0) {
            const hasHammer = w.pattern === 'hammer' || p.weapons.some(s => world.weaponDefs.get(s.weaponId)?.pattern === 'hammer');
            if (w.pattern === 'hammer' || !hasHammer) {
                const rc = ultConfig(world.cfg).rebound;
                const charges = p.ultCharges;
                p.ultCharges = 0;
                dmg = Math.round(r.damage * (1 + charges * rc.bonusPerCharge));
                knock = r.knock * (1 + charges * rc.knockPerCharge);
                counterRange = (w.pattern === 'hammer' ? r.radius * area * (red ? 1.8 : 1) : 72 * area) * 1.15;
                this.world.fx('ring', target, counterRange, .42, '#ffd166', from).weaponId = 'ult:counter';
            }
        }
        if (red && w.pattern === 'dart') {
            const to = { x: from.x + dir.x * 2240, y: from.y + dir.y * 2240 };
            this.visual(w, slot.tier, 'beam', from, 13 * area, .24, to);
            this.eachTarget(t => {
                if (segmentDistance2(from, to, t) <= (t.radius + 13 * area) ** 2)
                    world.hit(p, t, dmg, w.id, knock);
            });
            this.field(p, w.id, slot.tier, target, 52 * area, .9, dmg * .14, .45, '#8bcbbc');
            return;
        }
        if (w.pattern === 'book' || w.pattern === 'pick' || w.pattern === 'hammer') {
            if (w.pattern === 'hammer') {
                const radius = r.radius * area * (red ? 1.8 : 1);
                this.visual(w, slot.tier, 'ring', target, radius, .36, from);
                this.blast(p, target, radius, dmg, w.id, knock, red ? 0.55 : 0);
            }
            else {
                const range = r.range * area;
                this.visual(w, slot.tier, 'slash', from, range, .27, target);
                this.eachTarget(t => {
                    const offset = unit(t.x - from.x, t.y - from.y);
                    if (dist2(t, from) <= (range + t.radius) ** 2 && offset.x * dir.x + offset.y * dir.y >= -.15)
                        world.hit(p, t, dmg, w.id, knock);
                });
                if (red && w.pattern === 'pick') {
                    let dense: XY = target, best = 0;
                    for (const e of world.enemies) {
                        if (e.hp <= 0)
                            continue;
                        let n = 0;
                        for (const other of world.enemies)
                            if (other.hp > 0 && dist2(e, other) < 105 ** 2)
                                n++;
                        if (n > best) {
                            best = n;
                            dense = e;
                        }
                    }
                    this.lob(p, w, slot, { x: dense.x - 28, y: dense.y + 205 }, dense, 'meteor');
                }
            }
            return;
        }
        if (w.pattern === 'pot') {
            this.lob(p, w, slot, from, target, 'pot', dmg, knock);
            return;
        }
        const count = w.pattern === 'chain' ? 1 : r.count;
        for (let i = 0; i < count; i++) {
            const angle = Math.atan2(dir.y, dir.x) + (i - (count - 1) / 2) * .24;
            const life = r.range * area / r.speed * (w.pattern === 'ribbon' ? 2.2 : 1.20);
            const b = world.shot(w.pattern, from, p.playerId, w.id, slot.tier, r.radius * area, life);
            b.vx = Math.cos(angle) * r.speed;
            b.vy = Math.sin(angle) * r.speed;
            b.damage = dmg;
            b.knock = knock;
            b.reach = r.range * area;
            b.limit = w.pattern === 'chain' ? r.count : w.pattern === 'ribbon' ? 99 : 1;
        }
    }
    private lob(p: PlayerState, w: WeaponData, slot: WeaponSlot, from: XY, to: XY, kind: 'pot' | 'meteor', dmg?: number, knock?: number): void {
        const r = w.ranks[slot.tier - 1];
        const life = kind === 'meteor' ? 0.42 : Math.max(.24, Math.hypot(to.x - from.x, to.y - from.y) / r.speed);
        const b = this.world.shot(kind, from, p.playerId, w.id, slot.tier, r.radius * this.world.stats(p).area, life);
        b.toX = to.x;
        b.toY = to.y;
        b.vx = (to.x - from.x) / life;
        b.vy = (to.y - from.y) / life;
        b.damage = dmg ?? r.damage;
        b.knock = knock ?? r.knock;
    }
    private eachTarget(visit: (t: Target) => void): void {
        for (const e of this.world.enemies)
            if (e.hp > 0)
                visit(e);
        for (const prop of this.world.props)
            if (prop.hp > 0)
                visit(prop);
    }
    private blast(p: PlayerState, at: XY, r: number, damage: number, w: string, knock: number, stun = 0): void {
        this.eachTarget(t => {
            if (dist2(t, at) > (r + t.radius) ** 2)
                return;
            this.world.hit(p, t, damage, w, knock);
            if ('stunned' in t)
                t.stunned = Math.max(t.stunned, stun);
        });
    }
    private visual(w: WeaponData, tier: WeaponSlot['tier'], kind: EffectKind, at: XY, radius: number, duration: number, to: XY = at) {
        const fx = this.world.fx(kind, at, radius, duration, w.color, to);
        fx.weaponId = w.id;
        fx.tier = tier;
        return fx;
    }
    private field(p: PlayerState, id: string, tier: WeaponSlot['tier'], at: XY, rad: number, life: number, damage: number, slow: number, color: string): void {
        const f = this.world.fx('zone', at, rad, life, color);
        f.owner = p.playerId;
        f.weaponId = id;
        f.tier = tier;
        f.damage = damage;
        f.slow = slow;
    }
    step(dt: number): void {
        const world = this.world;
        for (let i = world.shots.length - 1; i >= 0; i--) {
            const b = world.shots[i];
            if (b.remaining > 0)
                this.advance(b, dt);
            if (b.remaining <= 1e-8)
                world.recycleShot(i);
        }
        for (let i = world.effects.length - 1; i >= 0; i--) {
            const f = world.effects[i];
            const p = f.damage > 0 ? world.player(f.owner) : undefined;
            f.left -= dt;
            f.pulse -= dt;
            if (f.damage > 0 && f.pulse <= 0 && p) {
                f.pulse = .32;
                const end = { x: f.toX, y: f.toY };
                this.eachTarget(t => {
                    const distance = f.kind === 'link' ? segmentDistance2(f, end, t) : dist2(t, f);
                    if (distance > (f.radius + t.radius) ** 2)
                        return;
                    world.hit(p, t, f.damage, f.weaponId, 0, false);
                    if ('slowed' in t)
                        t.slowed = Math.max(t.slowed, f.slow);
                });
            }
            if (f.left <= 0)
                world.recycleEffect(i);
        }
    }
    private advance(b: ProjectileState, dt: number): void {
        const world = this.world, p = world.player(b.owner);
        const old = { x: b.x, y: b.y }, travel = Math.min(b.remaining, dt);
        b.remaining -= travel;
        if (b.kind === 'ribbon' && p) {
            if (!b.returning && b.remaining <= b.lifetime * .5) {
                b.returning = true;
                b.hits.length = 0;
            }
            if (b.returning) {
                const d = unit(p.x - b.x, p.y - b.y), speed = world.weaponDefs.get(b.weaponId)!.ranks[b.tier - 1].speed * 1.22;
                b.vx = d.x * speed;
                b.vy = d.y * speed;
                if (dist2(b, p) < 20 ** 2)
                    b.remaining = 0;
            }
            else {
                const a = .65 * travel, x = b.vx;
                b.vx = x * Math.cos(a) - b.vy * Math.sin(a);
                b.vy = x * Math.sin(a) + b.vy * Math.cos(a);
            }
        }
        b.x += b.vx * travel;
        b.y += b.vy * travel;
        if (b.kind === 'hostile') {
            for (const member of world.players)
                if (member.alive && segmentDistance2(old, b, member) <= (b.radius + member.radius) ** 2) {
                    if (member.hurtTime <= 0) {
                        world.hurt(member, b.damage, b.weaponId || 'hostile');
                        if (b.weaponId) {
                            const ink = world.enemyDefs.get(b.weaponId)?.color ?? '#ff8043';
                            const impact = world.fx('ring', member, b.radius + 18, .29, ink,
                                { x: member.x + b.vx, y: member.y + b.vy });
                            impact.weaponId = 'foe:' + b.weaponId;
                        }
                    }
                    b.remaining = 0;
                    break;
                }
            return;
        }
        if (!p) {
            b.remaining = 0;
            return;
        }
        const w = world.weaponDefs.get(b.weaponId)!;
        if (b.kind === 'pot' || b.kind === 'meteor') {
            if (b.remaining <= 1e-8) {
                const at = { x: b.toX, y: b.toY };
                if (b.kind === 'pot')
                    this.field(p, w.id, b.tier, at, b.radius * (b.tier === 4 ? 1.65 : 1), b.tier === 4 ? 2.4 : 1.6, b.damage * .52, b.tier === 4 ? 0.42 : 0, w.color);
                else {
                    this.visual(w, b.tier, 'ember', at, 108, .42);
                    this.blast(p, at, 108, b.damage * 1.45, w.id, b.knock);
                }
            }
            return;
        }
        // 扫线检测按沿途先后结算，飞梭本次只命中一只，换目标后下个小步继续。
        const crossed: Target[] = [];
        this.eachTarget(t => {
            if (!b.hits.includes(t.id) && segmentDistance2(old, b, t) <= (t.radius + b.radius) ** 2)
                crossed.push(t);
        });
        crossed.sort((a, c) => dist2(a, old) - dist2(c, old));
        for (const t of crossed) {
            if (t.hp <= 0)
                continue;
            b.hits.push(t.id);
            this.visual(w, b.tier, 'sound', t, Math.max(20, Math.min(39, t.radius * .82)), .22, old);
            world.hit(p, t, b.damage, w.id, b.knock);
            if (b.tier === 4 && b.kind === 'fan') {
                this.visual(w, b.tier, 'ember', t, 65, .35);
                this.blast(p, t, 65, b.damage * .45, w.id, b.knock * .4);
                this.field(p, w.id, 4, t, 46, .9, b.damage * .15, 0, '#f48d5c');
            }
            if (b.tier === 4 && b.kind === 'ribbon') {
                this.visual(w, b.tier, 'sound', t, 44, .29);
                this.blast(p, t, 44, b.damage * .24, w.id, 0);
            }
            if (b.hits.length >= b.limit) {
                b.remaining = 0;
                break;
            }
            if (b.kind === 'chain') {
                const next = nearest(t, world.enemies, e => e.hp > 0 && !b.hits.includes(e.id), 215 * world.stats(p).area);
                if (!next) {
                    b.remaining = 0;
                    break;
                }
                const wire = this.visual(w, b.tier, 'link', t, b.tier === 4 ? 7 : 3, b.tier === 4 ? .48 : .20, next);
                if (b.tier === 4) {
                    wire.damage = b.damage * .15;
                    wire.owner = p.playerId;
                    wire.weaponId = w.id;
                }
                const dir = unit(next.x - t.x, next.y - t.y), speed = w.ranks[b.tier - 1].speed;
                b.x = t.x;
                b.y = t.y;
                b.vx = dir.x * speed;
                b.vy = dir.y * speed;
                b.remaining = .65;
                break;
            }
        }
    }
}
