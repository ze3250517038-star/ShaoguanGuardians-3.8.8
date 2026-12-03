import { _decorator, Color, Component, gfx, Graphics, Label, Material, Node, Sprite, UITransform, view } from 'cc';
import type { SpriteFrame } from 'cc';
import type { ArenaData, BattleFeedback, Config, ViewFrame, XY } from '../core/Types';
import { clamp, configIndex, weaponAnchor } from '../core/Rules';
import { ObjectPool } from '../core/ObjectPool';
import type { SkinBank } from './SkinBank';
import { color, layer, setOutline, textAt } from './UI';

const { ccclass } = _decorator;
type VisibleEffect = ViewFrame['effects'][number];
type VisibleDrop = ViewFrame['drops'][number];
interface Picture {
    node: Node;
    sprite: Sprite;
    flash?: Sprite;
    stamp: number;
}
interface Word {
    label: Label;
    stamp: number;
}
interface MotionState {
    x: number;
    y: number;
    dir: number;
    moving: boolean;
}
interface Spark {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
    hex: string;
    size: number;
}

const dropStyles: Record<VisibleDrop['kind'], { core: string; glow: string }> = {
    bean: { core: '#6ff2a8', glow: '#6ff2a844' },
    gold: { core: '#ffd166', glow: '#ffd1664d' },
    goldBox: { core: '#ffe07d', glow: '#ffd16655' },
    heal: { core: '#ff8da3', glow: '#ff6b8b48' },
    box: { core: '#c59dff', glow: '#b88cff48' },
};
const rainbow = ['#ff91ab', '#ffcd89', '#f5e88f', '#7ee8b5', '#78d8ff', '#ceadff'];

// 只读取表现帧。本机可使用零拷贝帧，联机客户端也可以直接喂进收到的快照。
@ccclass('BattleView')
export class BattleView extends Component {
    private defs!: ReturnType<typeof configIndex>;
    private arena!: ArenaData;
    private skins!: SkinBank;
    private warningDuration = 1.2;
    private floor!: Graphics;
    private floorPicture!: Sprite;
    private arenaRim!: Graphics;
    private marks!: Graphics;
    private shadows!: Graphics;
    private loot!: Graphics;
    private actors!: Graphics;
    private actorSprites!: Node;
    private bars!: Graphics;
    private bullets!: Graphics;
    private bulletSprites!: Node;
    private effects!: Graphics;
    private words!: Node;
    private cameraX = 0;
    private cameraY = 0;
    private shake = 0;
    private lastFeedback?: Readonly<BattleFeedback>;
    private lastHurt = 0;
    private stamp = 0;
    private readonly pictures = new Map<string, Picture>();
    private readonly labels = new Map<number, Word>();
    private readonly entityMotion = new Map<string, MotionState>();
    private readonly prevCooldowns = new Map<string, number>();
    private readonly weaponPops = new Map<string, number>();
    private readonly prevFlashing = new Set<number>();
    private readonly wordMeta = new Map<number, { x: number; y: number; maxLeft: number; critical: boolean }>();
    private readonly sparks: Spark[] = [];
    private readonly actorOrder: { node: Node; y: number }[] = [];
    private picturePool!: ObjectPool<Picture>;
    private wordPool!: ObjectPool<Word>;
    private flashMaterial?: Material;

    init(cfg: Config, skins: SkinBank): void {
        this.defs = configIndex(cfg);
        this.skins = skins;
        this.warningDuration = Math.max(0.2, cfg.rules.warning);
        this.floor = layer(this.node, 'Ground').addComponent(Graphics);
        this.floorPicture = layer(this.node, 'Arena PNG').addComponent(Sprite);
        this.floorPicture.sizeMode = Sprite.SizeMode.CUSTOM;
        this.arenaRim = layer(this.node, 'Arena Rim').addComponent(Graphics);
        this.marks = layer(this.node, 'Warnings').addComponent(Graphics);
        this.shadows = layer(this.node, 'Shadows').addComponent(Graphics);
        this.loot = layer(this.node, 'Pickups').addComponent(Graphics);
        this.actors = layer(this.node, 'Actors').addComponent(Graphics);
        this.actorSprites = layer(this.node, 'ActorSprites');
        this.bars = layer(this.node, 'Bars').addComponent(Graphics);
        this.bullets = layer(this.node, 'Projectiles').addComponent(Graphics);
        this.bulletSprites = layer(this.node, 'BulletSprites');
        this.effects = layer(this.node, 'Effects').addComponent(Graphics);
        this.words = layer(this.node, 'Numbers');

        this.picturePool = new ObjectPool<Picture>(() => {
            const node = layer(this.actorSprites, 'PNG');
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            return { node, sprite, stamp: 0 };
        }, picture => { picture.node.active = false; }, 480, picture => picture.node.destroy());

        this.wordPool = new ObjectPool<Word>(() => {
            const label = textAt(this.words, '', 0, 0, 21, '#ffffff', 170, 56);
            label.overflow = Label.Overflow.CLAMP;
            label.cacheMode = Label.CacheMode.CHAR;
            setOutline(label, 2, '#071018');
            return { label, stamp: 0 };
        }, word => { word.label.node.active = false; }, 96, word => word.label.node.destroy());
    }

    reset(arena: ArenaData): void {
        this.arena = arena;
        this.cameraX = this.cameraY = this.shake = this.lastHurt = 0;
        this.lastFeedback = undefined;
        this.node.setPosition(0, 0, 0);
        this.clearTransient();
        this.floorPicture.spriteFrame = null;
        this.drawFloor();
    }

    clearTransient(): void {
        for (const picture of this.pictures.values()) this.picturePool.give(picture);
        for (const word of this.labels.values()) this.wordPool.give(word);
        this.pictures.clear();
        this.labels.clear();
        this.entityMotion.clear();
        this.prevCooldowns.clear();
        this.weaponPops.clear();
        this.prevFlashing.clear();
        this.wordMeta.clear();
        this.sparks.length = 0;
        this.actorOrder.length = 0;
        for (const batch of [this.marks, this.shadows, this.loot, this.actors, this.bars, this.bullets, this.effects]) {
            batch?.clear();
        }
    }

    onDestroy(): void {
        this.flashMaterial?.destroy();
    }

    render(frame: ViewFrame, localId: string, dt: number): void {
        this.stamp++;
        type ReadPlayer = ViewFrame['players'][number];
        let local: ReadPlayer | undefined;
        let firstAlive: ReadPlayer | undefined;
        for (const player of frame.players) {
            if (player.playerId === localId) local = player;
            if (player.alive && !firstAlive) firstAlive = player;
        }
        this.follow(local?.alive ? local : firstAlive, frame, local?.hurtCount ?? 0, dt);
        this.syncGroundSkin();

        for (const batch of [this.marks, this.shadows, this.loot, this.actors, this.bars, this.bullets, this.effects]) {
            batch.clear();
        }
        this.actorOrder.length = 0;

        this.drawWarnings(frame);
        this.drawDrops(frame);

        for (const prop of frame.props) {
            this.drawSoftShadow(prop.x, prop.y - prop.radius * 0.72, prop.radius * 1.15);
            const skin = this.skins.get('prop_' + frame.arenaId);
            if (skin) {
                const pic = this.picture('prop' + prop.id, this.actorSprites, skin, prop, prop.radius);
                this.actorOrder.push({ node: pic.node, y: prop.y });
            } else {
                this.actors.fillColor = color('#244237');
                this.actors.roundRect(prop.x - prop.radius, prop.y - prop.radius, prop.radius * 2, prop.radius * 2, 8);
                this.actors.fill();
                this.actors.fillColor = color('#b9e47c');
                this.actors.roundRect(prop.x - prop.radius + 3, prop.y - prop.radius + 3, prop.radius * 2 - 6, prop.radius * 2 - 6, 6);
                this.actors.fill();
            }
        }

        const aliveIds = new Set<number>();
        for (const enemy of frame.enemies) {
            aliveIds.add(enemy.id);
            const def = this.defs.enemies.get(enemy.typeId);
            if (!def) continue;

            const hintDir = (enemy.action === 'aim' || enemy.action === 'rush') && Math.abs(enemy.dirX) > 0.2
                ? enemy.dirX : undefined;
            const motion = this.trackMotion('e' + enemy.id, enemy.x, enemy.y, hintDir);
            const pic = this.paper(
                'e' + enemy.id, enemy, def.color, enemy.radius, 'enemy_' + def.id,
                frame.time + enemy.id * 0.37, enemy.flash > 0, def.grade === 'boss',
                def.id === 'lionKing', motion.dir, motion.moving,
            );
            if (pic) this.actorOrder.push({ node: pic.node, y: enemy.y });

            if (enemy.slowed > 0) {
                this.bars.strokeColor = color('#64d8ffaa');
                this.bars.lineWidth = 2.5;
                this.bars.ellipse(enemy.x, enemy.y - enemy.radius * 0.65, enemy.radius * 1.15, enemy.radius * 0.45);
                this.bars.stroke();
            }
            if (enemy.stunned > 0) {
                const spin = frame.time * 7;
                this.bars.strokeColor = color('#ffd166cc');
                this.bars.lineWidth = 2;
                this.bars.ellipse(enemy.x, enemy.y + enemy.radius + 8, enemy.radius * 0.55, 6);
                this.bars.stroke();
                this.bars.fillColor = color('#fff3b0');
                this.bars.circle(enemy.x + Math.cos(spin) * enemy.radius * 0.55, enemy.y + enemy.radius + 8 + Math.sin(spin) * 6, 3);
                this.bars.fill();
            }
            if (def.grade !== 'normal') this.enemyHealth(enemy, def.grade === 'boss');

            const isFlashing = enemy.flash > 0;
            if (isFlashing && !this.prevFlashing.has(enemy.id)) {
                this.spawnSparks(enemy.x, enemy.y, '#ffd782', 5);
                this.prevFlashing.add(enemy.id);
            } else if (!isFlashing) {
                this.prevFlashing.delete(enemy.id);
            }
        }
        for (const id of this.prevFlashing) if (!aliveIds.has(id)) this.prevFlashing.delete(id);

        for (const player of frame.players) {
            if (!player.alive) continue;
            const def = this.defs.characters.get(player.characterId);
            if (!def) continue;
            const motion = this.trackMotion('p' + player.playerId, player.x, player.y);
            const pic = this.paper(
                'p' + player.playerId, player, def.color, player.radius, 'player_' + def.id,
                frame.time, player.hurtTime > .37, false, false, motion.dir, motion.moving,
            );
            if (pic) this.actorOrder.push({ node: pic.node, y: player.y });

            player.weapons.forEach((slot, index) => {
                const weapon = this.defs.weapons.get(slot.weaponId);
                if (!weapon) return;
                const red = slot.tier === 4;
                const at = weaponAnchor(player, index, player.weapons.length, frame.time, weapon.pattern === 'book' && red);
                const wKey = player.playerId + '/' + slot.uid;
                const prevCd = this.prevCooldowns.get(wKey) ?? slot.cooldown;
                if (slot.cooldown > prevCd + 0.05) this.weaponPops.set(wKey, 1);
                this.prevCooldowns.set(wKey, slot.cooldown);
                const pop = Math.max(0, (this.weaponPops.get(wKey) ?? 0) - dt * 6);
                this.weaponPops.set(wKey, pop);

                const baseR = red ? 25 : 19;
                const displayR = baseR * (1 + pop * 0.24);
                const bg = this.bullets;
                if (red) {
                    const pulse = 1 + Math.sin(frame.time * 7 + index) * 0.14;
                    bg.fillColor = color('#ff5c7a38');
                    bg.circle(at.x, at.y, displayR * 1.15 * pulse);
                    bg.fill();
                    bg.strokeColor = color('#ffd16688');
                    bg.lineWidth = 2;
                    bg.circle(at.x, at.y, displayR * 0.92 * pulse);
                    bg.stroke();
                } else {
                    bg.fillColor = color('#7ef3dc24');
                    bg.circle(at.x, at.y, displayR * 0.95);
                    bg.fill();
                }

                const path = 'weapon_' + weapon.id;
                const skin = (red ? this.skins.get(path + '_red') : undefined) ?? this.skins.get(path);
                const bobTilt = Math.sin(frame.time * 4.2 + index * 1.4) * 14;
                if (skin) {
                    this.picture('w' + wKey, this.bulletSprites, skin, at, displayR, bobTilt);
                } else {
                    this.projectile(at.x, at.y, red ? 13 : 10, frame.time + index, red ? '#ff6979' : weapon.color);
                }
            });
        }

        this.actorOrder.sort((a, b) => b.y - a.y);
        for (let i = 0; i < this.actorOrder.length; i++) {
            this.actorOrder[i].node.setSiblingIndex(i);
        }

        this.drawShots(frame);
        for (const effect of frame.effects) this.drawEffect(effect);
        this.updateAndDrawSparks(dt);
        this.syncWords(frame);

        for (const [id, picture] of this.pictures) {
            if (picture.stamp !== this.stamp) {
                this.pictures.delete(id);
                this.picturePool.give(picture);
            }
        }
    }

    private trackMotion(key: string, x: number, y: number, overrideDirX?: number): MotionState {
        let state = this.entityMotion.get(key);
        if (!state) {
            state = { x, y, dir: 1, moving: false };
            this.entityMotion.set(key, state);
            return state;
        }
        const dx = x - state.x, dy = y - state.y;
        state.moving = Math.hypot(dx, dy) > 0.3;
        if (overrideDirX !== undefined && Math.abs(overrideDirX) > 0.2) {
            state.dir = overrideDirX < 0 ? -1 : 1;
        } else if (Math.abs(dx) > 0.35) {
            state.dir = dx < 0 ? -1 : 1;
        }
        state.x = x;
        state.y = y;
        return state;
    }

    private drawSoftShadow(x: number, y: number, r: number): void {
        const g = this.shadows;
        g.fillColor = color('#060d1546');
        g.ellipse(x, y, r * 1.15, r * 0.42);
        g.fill();
        g.fillColor = color('#04091068');
        g.ellipse(x, y, r * 0.78, r * 0.28);
        g.fill();
    }

    private spawnSparks(x: number, y: number, hex: string, count: number): void {
        for (let i = 0; i < count; i++) {
            if (this.sparks.length >= 48) this.sparks.shift();
            const ang = (Math.PI * 2 * i) / count + Math.random() * 0.6;
            const spd = 85 + Math.random() * 95;
            this.sparks.push({
                x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
                life: 0.22, maxLife: 0.22, hex, size: 3.5 + Math.random() * 2,
            });
        }
    }

    private updateAndDrawSparks(dt: number): void {
        const g = this.effects;
        for (let i = this.sparks.length - 1; i >= 0; i--) {
            const s = this.sparks[i];
            s.life -= dt;
            if (s.life <= 0) {
                this.sparks.splice(i, 1);
                continue;
            }
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.vx *= 0.92;
            s.vy *= 0.92;
            const t = s.life / s.maxLife;
            g.fillColor = color(s.hex + (t > 0.6 ? 'e6' : t > 0.3 ? '99' : '44'));
            g.circle(s.x, s.y, Math.max(1.2, s.size * t));
            g.fill();
        }
    }

    private follow(target: XY | undefined, frame: ViewFrame, hurt: number, dt: number): void {
        const { width, height } = view.getVisibleSize();
        const xLimit = Math.max(0, (this.arena.width - width) / 2);
        const yLimit = Math.max(0, (this.arena.height - height) / 2);
        if (target) {
            const smooth = 1 - Math.exp(-7 * dt);
            this.cameraX += (clamp(target.x, -xLimit, xLimit) - this.cameraX) * smooth;
            this.cameraY += (clamp(target.y, -yLimit, yLimit) - this.cameraY) * smooth;
        }
        this.cameraX = clamp(this.cameraX, -xLimit, xLimit);
        this.cameraY = clamp(this.cameraY, -yLimit, yLimit);
        this.shake *= Math.exp(-21 * dt);
        if (this.lastFeedback) {
            if (hurt > this.lastHurt || frame.feedback.red > this.lastFeedback.red) this.shake = 5.5;
            else if (frame.feedback.critical > this.lastFeedback.critical) this.shake = Math.max(3.25, this.shake);
        }
        this.lastFeedback = { ...frame.feedback };
        this.lastHurt = hurt;
        const oscillation = frame.time * 145;
        this.node.setPosition(
            -this.cameraX + Math.sin(oscillation) * this.shake,
            -this.cameraY + Math.cos(oscillation) * this.shake * .58,
            0,
        );
    }

    private drawFloor(): void {
        const { width, height, floor, grid, rim } = this.arena, g = this.floor;
        const w = width / 2, h = height / 2;
        g.clear();
        g.fillColor = color(floor);
        g.rect(-w, -h, width, height);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = color(grid);
        for (let x = -w; x <= w; x += 72) { g.moveTo(x, -h); g.lineTo(x, h); }
        for (let y = -h; y <= h; y += 72) { g.moveTo(-w, y); g.lineTo(w, y); }
        g.stroke();

        const rg = this.arenaRim;
        rg.clear();
        rg.strokeColor = color(rim + '44');
        rg.lineWidth = 14;
        rg.rect(-w + 7, -h + 7, width - 14, height - 14);
        rg.stroke();
        rg.strokeColor = color(rim + 'cc');
        rg.lineWidth = 4;
        rg.rect(-w + 4, -h + 4, width - 8, height - 8);
        rg.stroke();
    }

    private syncGroundSkin(): void {
        const spriteFrame = this.skins.get('arena_' + this.arena.id);
        if (spriteFrame && this.floorPicture.spriteFrame !== spriteFrame) {
            this.floorPicture.spriteFrame = spriteFrame;
            this.floorPicture.getComponent(UITransform)!.setContentSize(this.arena.width, this.arena.height);
        }
    }

    private drawWarnings(frame: ViewFrame): void {
        const g = this.marks;
        for (const warning of frame.warnings) {
            const { x, y, left } = warning;
            const ratio = clamp(left / this.warningDuration, 0, 1);
            const pulse = 0.5 + 0.5 * Math.sin(left * 22);
            g.fillColor = color(pulse > 0.5 ? '#ff4d6d33' : '#c93b5626');
            g.circle(x, y, 22);
            g.fill();
            g.strokeColor = color('#ff6b8bcc');
            g.lineWidth = 2.5;
            g.circle(x, y, 12 + ratio * 22);
            g.stroke();
            g.lineWidth = 4;
            g.strokeColor = color(pulse > 0.5 ? '#ff6f87' : '#d6566b');
            g.moveTo(x - 11, y - 11); g.lineTo(x + 11, y + 11);
            g.moveTo(x - 11, y + 11); g.lineTo(x + 11, y - 11);
            g.stroke();
        }
        for (const enemy of frame.enemies) {
            if (enemy.action !== 'aim') continue;
            const tx = enemy.x + enemy.dirX * 220, ty = enemy.y + enemy.dirY * 220;
            g.lineWidth = 14;
            g.strokeColor = color('#ff596f30');
            g.moveTo(enemy.x, enemy.y);
            g.lineTo(tx, ty);
            g.stroke();
            g.lineWidth = 3;
            g.strokeColor = color('#ff7389dd');
            g.moveTo(enemy.x, enemy.y);
            g.lineTo(tx, ty);
            g.stroke();
        }
    }

    private drawDrops(frame: ViewFrame): void {
        const g = this.loot;
        for (const kind of Object.keys(dropStyles) as VisibleDrop['kind'][]) {
            const skin = this.skins.get('drop_' + kind);
            const style = dropStyles[kind];
            for (const drop of frame.drops) {
                if (drop.kind !== kind) continue;
                const bob = Math.sin(frame.time * 5 + drop.id * 0.9) * 3.2;
                const dy = drop.y + bob;
                if (skin) {
                    this.picture('d' + drop.id, this.loot.node, skin, { x: drop.x, y: dy }, drop.radius * 1.15);
                    continue;
                }
                const r = drop.radius;
                g.fillColor = color(style.glow);
                g.circle(drop.x, dy, r * 1.45);
                g.fill();
                g.fillColor = color(style.core);
                if (kind === 'box' || kind === 'goldBox') {
                    g.roundRect(drop.x - r, dy - r, 2 * r, 2 * r, 4);
                    g.fill();
                    g.strokeColor = color('#ffffff99');
                    g.lineWidth = 1.5;
                    g.roundRect(drop.x - r, dy - r, 2 * r, 2 * r, 4);
                    g.stroke();
                } else if (kind === 'heal') {
                    g.circle(drop.x, dy, r);
                    g.fill();
                    g.fillColor = color('#ffffffcc');
                    g.circle(drop.x - r * 0.28, dy + r * 0.28, Math.max(2, r * 0.28));
                    g.fill();
                } else {
                    g.moveTo(drop.x, dy + r * 1.1);
                    g.lineTo(drop.x - r, dy);
                    g.lineTo(drop.x, dy - r * 1.1);
                    g.lineTo(drop.x + r, dy);
                    g.close();
                    g.fill();
                }
            }
        }
    }

    private drawShots(frame: ViewFrame): void {
        const g = this.bullets;
        for (const shot of frame.shots) {
            const arc = shot.kind === 'pot' ? Math.sin(Math.PI * (1 - shot.remaining / shot.lifetime)) * 65 : 0;
            const r = shot.kind === 'pot' ? 14 : shot.kind === 'meteor' ? 24 : shot.radius;
            const angle = Math.atan2(shot.vy, shot.vx) + (shot.kind === 'ribbon' ? frame.time * 5 : 0);
            const sx = shot.x, sy = shot.y + arc;
            const skin = this.skins.get('shot_' + shot.kind);
            if (skin) {
                this.picture('b' + shot.id, this.bulletSprites, skin, { x: sx, y: sy }, r, angle * 180 / Math.PI);
                continue;
            }
            if (shot.kind === 'pot' || shot.kind === 'meteor') {
                g.fillColor = color(shot.kind === 'meteor' ? '#ff694433' : '#060d1555');
                g.ellipse(shot.x, shot.y - 4, r * 1.2, r * 0.45);
                g.fill();
            }
            const baseInk = shot.kind === 'hostile'
                ? '#ff6b52'
                : (this.defs.weapons.get(shot.weaponId)?.color ?? '#ff6777');
            const spd = Math.hypot(shot.vx, shot.vy);
            if (spd > 10 && shot.kind !== 'pot') {
                const nx = shot.vx / spd, ny = shot.vy / spd;
                g.strokeColor = color(baseInk + '55');
                g.lineWidth = r * 1.2;
                g.moveTo(sx, sy);
                g.lineTo(sx - nx * r * 2.2, sy - ny * r * 2.2);
                g.stroke();
            }
            g.fillColor = color(baseInk + '44');
            g.circle(sx, sy, r * 1.45);
            g.fill();
            this.projectile(sx, sy, r, angle, baseInk);
            g.fillColor = color('#ffffffcc');
            g.circle(sx, sy, Math.max(2, r * 0.35));
            g.fill();
        }
    }

    private projectile(x: number, y: number, size: number, angle: number, ink: string): void {
        const g = this.bullets, dx = Math.cos(angle) * size, dy = Math.sin(angle) * size;
        g.fillColor = color(ink);
        g.moveTo(x + dx, y + dy);
        g.lineTo(x + dy * .55, y - dx * .55);
        g.lineTo(x - dx, y - dy);
        g.lineTo(x - dy * .55, y + dx * .55);
        g.close();
        g.fill();
    }

    private enemyHealth(enemy: ViewFrame['enemies'][number], isBoss: boolean): void {
        const w = isBoss ? 116 : 76, h = isBoss ? 8 : 6;
        const y = enemy.y + enemy.radius + 14, g = this.bars;
        g.fillColor = color('#0b1520dd');
        g.roundRect(enemy.x - w / 2 - 2, y - 2, w + 4, h + 4, 4);
        g.fill();
        g.strokeColor = color(isBoss ? '#ffd166aa' : '#ffffff44');
        g.lineWidth = 1.2;
        g.roundRect(enemy.x - w / 2 - 2, y - 2, w + 4, h + 4, 4);
        g.stroke();
        const filled = w * clamp(enemy.hp / enemy.maxHp, 0, 1);
        if (filled > 1) {
            g.fillColor = color(isBoss ? '#ff6b8b' : '#ffc577');
            g.roundRect(enemy.x - w / 2, y, filled, h, 3);
            g.fill();
        }
    }

    private drawEffect(e: VisibleEffect): void {
        const age = 1 - e.left / e.duration, g = this.effects;
        const glowColor = color(e.color + '3d');
        const coreColor = color(e.color);
        if (e.kind === 'beam' || e.kind === 'link') {
            const w = e.kind === 'beam' ? e.radius : 4;
            g.strokeColor = glowColor;
            g.lineWidth = w * 2.2;
            g.moveTo(e.x, e.y); g.lineTo(e.toX, e.toY); g.stroke();
            g.strokeColor = coreColor;
            g.lineWidth = w;
            g.moveTo(e.x, e.y); g.lineTo(e.toX, e.toY); g.stroke();
        } else if (e.kind === 'slash') {
            const a = Math.atan2(e.toY - e.y, e.toX - e.x);
            g.strokeColor = glowColor;
            g.lineWidth = 11;
            g.arc(e.x, e.y, e.radius, a - 1.25, a + 1.25, false);
            g.stroke();
            g.strokeColor = coreColor;
            g.lineWidth = 4;
            g.arc(e.x, e.y, e.radius, a - 1.25, a + 1.25, false);
            g.stroke();
        } else {
            const radius = e.kind === 'zone' ? e.radius : e.radius * (.24 + .76 * age);
            if (e.kind === 'sound' && e.radius === 360) {
                for (let i = 0; i < rainbow.length; i++) {
                    g.strokeColor = color(rainbow[i]);
                    g.lineWidth = 3.5;
                    g.circle(e.x, e.y, Math.max(1, radius - i * 5));
                    g.stroke();
                }
            } else {
                g.strokeColor = glowColor;
                g.lineWidth = 9;
                g.circle(e.x, e.y, Math.max(1, radius));
                g.stroke();
                g.strokeColor = coreColor;
                g.lineWidth = 3;
                g.circle(e.x, e.y, Math.max(1, radius));
                if (e.kind === 'ember') {
                    g.moveTo(e.x - radius, e.y); g.lineTo(e.x + radius, e.y);
                    g.moveTo(e.x, e.y - radius); g.lineTo(e.x, e.y + radius);
                }
                g.stroke();
            }
        }
    }

    private syncWords(frame: ViewFrame): void {
        for (const text of frame.floats) {
            let word = this.labels.get(text.id);
            let meta = this.wordMeta.get(text.id);
            if (!word) {
                word = this.wordPool.take();
                this.labels.set(text.id, word);
                word.label.node.active = true;
                word.label.string = text.text;
                word.label.fontSize = text.critical ? 32 : 21;
                word.label.lineHeight = 38;
                meta = { x: text.x, y: text.y, maxLeft: Math.max(0.25, text.left), critical: text.critical };
                this.wordMeta.set(text.id, meta);
            } else if (!meta) {
                meta = { x: text.x, y: text.y, maxLeft: Math.max(0.25, text.left), critical: text.critical };
                this.wordMeta.set(text.id, meta);
            }
            word.stamp = this.stamp;
            const progress = clamp(1 - text.left / meta.maxLeft, 0, 1);
            const pop = progress < 0.22 ? 1.28 - (progress / 0.22) * 0.28 : 1;
            const rise = progress * 28;
            word.label.node.setPosition(text.x, text.y + rise, 0);
            word.label.node.setScale(pop, pop, 1);
            const alpha = Math.round(clamp(text.left / (meta.maxLeft * 0.35), 0, 1) * 255);
            const base = meta.critical ? color('#ffd866') : color('#f5f2ea');
            word.label.color = new Color(base.r, base.g, base.b, alpha);
        }
        for (const [id, word] of this.labels) {
            if (word.stamp !== this.stamp) {
                this.labels.delete(id);
                this.wordMeta.delete(id);
                this.wordPool.give(word);
            }
        }
    }

    private paper(
        id: string,
        at: XY,
        ink: string,
        r: number,
        key: string,
        time: number,
        flash: boolean,
        boss = false,
        floating = false,
        facingDir = 1,
        moving = true,
    ): Picture | undefined {
        const rate = floating ? 3.2 : (moving ? 10 : 3.6);
        const flex = floating ? .018 : (moving ? .065 : .024);
        const wobble = Math.sin(time * rate);
        const sx = (1 + wobble * flex) * facingDir, sy = 1 - wobble * flex;
        this.drawSoftShadow(at.x, at.y - r * .76, r);
        const skin = this.skins.get(key);
        if (skin) {
            // Keep collision/telegraphs fixed; only the approved ghost sprite floats.
            const artY = floating ? { x: at.x, y: at.y + 8 + wobble * 5 } : at;
            const picture = this.picture(
                id, this.actorSprites, skin, artY, floating ? r * 1.16 : r,
                wobble * (floating ? 1.5 : (moving ? 3.6 : 1.1)), flash,
            );
            picture.node.setScale(sx, sy, 1);
            return picture;
        }
        const g = this.actors;
        g.fillColor = color(flash ? '#ffffff' : ink);
        const w = r * Math.abs(sx), h = r * sy;
        if (boss) g.ellipse(at.x, at.y, w, h);
        else g.roundRect(at.x - w, at.y - h, w * 2, h * 2, r * .3);
        g.fill();
        g.fillColor = color('#213540');
        g.rect(at.x - r * .55, at.y + r * .07, r * .31, r * .22);
        g.rect(at.x + r * .23, at.y + r * .07, r * .31, r * .22);
        g.fill();
        return undefined;
    }

    private picture(id: string, parent: Node, skin: SpriteFrame, at: XY, r: number, angle = 0, flash = false): Picture {
        let picture = this.pictures.get(id);
        if (!picture) {
            picture = this.picturePool.take();
            this.pictures.set(id, picture);
            picture.node.setParent(parent);
            picture.node.setScale(1, 1, 1);
            picture.node.active = true;
        } else if (picture.node.parent !== parent) {
            picture.node.setParent(parent);
        }
        picture.node.setScale(1, 1, 1);
        picture.stamp = this.stamp;
        const { width, height } = skin.originalSize;
        const scale = r * 2.45 / Math.max(width, height, 1);
        const w = width * scale, h = height * scale;
        picture.node.setPosition(at.x, at.y, 0);
        picture.node.angle = angle;
        picture.sprite.spriteFrame = skin;
        picture.node.getComponent(UITransform)!.setContentSize(w, h);
        if (flash) {
            if (!picture.flash) picture.flash = this.createFlash(picture.node);
            picture.flash.node.active = true;
            picture.flash.spriteFrame = skin;
            picture.flash.node.getComponent(UITransform)!.setContentSize(w, h);
        } else if (picture.flash) picture.flash.node.active = false;
        return picture;
    }

    // 同一 PNG 的半透明加亮叠层。受击期间原 Sprite 仍在，没有白盒替换。
    private createFlash(parent: Node): Sprite {
        if (!this.flashMaterial) {
            this.flashMaterial = new Material();
            this.flashMaterial.initialize({
                effectName: 'for2d/builtin-sprite',
                defines: { USE_TEXTURE: true },
                states: {
                    blendState: {
                        targets: [{
                            blend: true, blendSrc: gfx.BlendFactor.SRC_ALPHA, blendDst: gfx.BlendFactor.ONE,
                            blendSrcAlpha: gfx.BlendFactor.ZERO, blendDstAlpha: gfx.BlendFactor.ONE,
                        }],
                    },
                },
            });
        }
        const glint = layer(parent, 'Hit flash').addComponent(Sprite);
        glint.sizeMode = Sprite.SizeMode.CUSTOM;
        glint.color = color('#ffffffc8');
        glint.customMaterial = this.flashMaterial;
        return glint;
    }
}
