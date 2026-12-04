import { _decorator, Color, Component, gfx, Graphics, Label, Material, Node, Sprite, UITransform, view } from 'cc';
import type { SpriteFrame } from 'cc';
import type { ArenaData, BattleFeedback, Config, ViewFrame, XY } from '../core/Types';
import { clamp, configIndex, weaponAnchor } from '../core/Rules';
import { ObjectPool } from '../core/ObjectPool';
import type { SkinBank } from './SkinBank';
import { BattleJuice } from './BattleJuice';
import { JuiceSettings } from './JuiceSettings';
import { bossGround, drawCreatureEvent, enemyPoseFx, hostileTrace, spiritTrace } from './CreatureVfx';
import { color, layer, setOutline, textAt } from './UI';
import { drawWeaponFx, drawWeaponHalo, drawWeaponTrail } from './WeaponVfx';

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
    private floorScrim!: Graphics;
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
    private trauma = 0;
    private zoom = 0;
    private dustClock = 0;
    private juice!: BattleJuice;
    private readonly lastEnemyHp = new Map<number, number>();
    private readonly lastEnemyPos = new Map<number, XY>();
    private readonly lastEnemyInk = new Map<number, string>();
    private readonly lastEnemyBig = new Set<number>();
    private readonly lastBossHp = new Map<number, number>();
    private readonly aliveIds = new Set<number>();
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
        this.floorScrim = layer(this.node, 'Ground Scrim').addComponent(Graphics);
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
        this.juice = new BattleJuice(this.marks, this.effects);

        this.picturePool = new ObjectPool<Picture>(() => {
            const node = layer(this.actorSprites, 'PNG');
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            return { node, sprite, stamp: 0 };
        }, picture => { picture.node.active = false; }, 480, picture => picture.node.destroy());

        this.wordPool = new ObjectPool<Word>(() => {
            const label = textAt(this.words, '', 0, 0, 23, '#ffffff', 180, 60, true, true);
            label.overflow = Label.Overflow.CLAMP;
            label.cacheMode = Label.CacheMode.CHAR;
            return { label, stamp: 0 };
        }, word => { word.label.node.active = false; }, 96, word => word.label.node.destroy());
    }

    reset(arena: ArenaData): void {
        this.arena = arena;
        this.cameraX = this.cameraY = this.trauma = this.zoom = this.lastHurt = 0;
        this.lastFeedback = undefined;
        this.node.setPosition(0, 0, 0);
        this.node.setScale(1, 1, 1);
        this.node.angle = 0;
        this.clearTransient();
        this.juice.reset(arena);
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
        this.actorOrder.length = 0;
        this.lastEnemyHp.clear();
        this.lastEnemyPos.clear();
        this.lastEnemyInk.clear();
        this.lastEnemyBig.clear();
        this.lastBossHp.clear();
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
        const prevFeedback = this.lastFeedback;
        const critNow = !!prevFeedback && frame.feedback.critical > prevFeedback.critical;
        const hurtNow = (local?.hurtCount ?? 0) > this.lastHurt;
        this.follow(local?.alive ? local : firstAlive, frame, local?.hurtCount ?? 0, dt);
        if (hurtNow && local) {
            this.trauma = Math.min(1, this.trauma + .62);
            this.juice.impact(local.x, local.y, '#ff6b8b', 1.6, false);
        }
        this.syncGroundSkin();

        for (const batch of [this.marks, this.shadows, this.loot, this.actors, this.bars, this.bullets, this.effects]) {
            batch.clear();
        }
        this.actorOrder.length = 0;
        this.aliveIds.clear();

        this.juice.ambient(frame, dt);
        this.drawWarnings(frame);
        this.drawDrops(frame);

        for (const prop of frame.props) {
            this.drawSoftShadow(prop.x, prop.y - prop.radius * 0.72, prop.radius * 1.15);
            const skin = this.skins.get('prop_' + frame.arenaId);
            if (skin) {
                const pic = this.picture('prop' + prop.id, this.actorSprites, skin, prop, prop.radius);
                this.actorOrder.push({ node: pic.node, y: prop.y });
            } else {
                const r = prop.radius;
                this.actors.fillColor = color('#050a0f66');
                this.actors.ellipse(prop.x, prop.y - r * .72, r * 1.05, r * .34);
                this.actors.fill();
                this.actors.fillColor = color('#2a333b');
                this.actors.roundRect(prop.x - r, prop.y - r, r * 2, r * 2, 6);
                this.actors.fill();
                this.actors.fillColor = color('#45525a');
                this.actors.roundRect(prop.x - r + 2, prop.y - r + 2, r * 2 - 4, r * 2 - 4, 5);
                this.actors.fill();
                this.actors.fillColor = color('#c9a86a26');
                this.actors.roundRect(prop.x - r + 3, prop.y + r * .12, r * 2 - 6, r * .62, 3);
                this.actors.fill();
                this.actors.strokeColor = color('#8fa7a899');
                this.actors.lineWidth = 1.2;
                this.actors.moveTo(prop.x - r + 3, prop.y - r * .16);
                this.actors.lineTo(prop.x + r - 3, prop.y - r * .16);
                this.actors.stroke();
                this.actors.strokeColor = color('#ffffff22');
                this.actors.roundRect(prop.x - r, prop.y - r, r * 2, r * 2, 6);
                this.actors.stroke();
            }
        }

        const aliveIds = this.aliveIds;
        for (const enemy of frame.enemies) {
            aliveIds.add(enemy.id);
            const def = this.defs.enemies.get(enemy.typeId);
            if (!def) continue;

            const prevHp = this.lastEnemyHp.get(enemy.id);
            if (prevHp === undefined) {
                this.juice.spawn(enemy.x, enemy.y, def.color);
            } else if (enemy.hp < prevHp - .5) {
                const drop = prevHp - enemy.hp;
                this.juice.impact(enemy.x, enemy.y, def.color,
                    clamp(.75 + drop / Math.max(18, enemy.maxHp * .22), .75, 2.1), critNow);
            }
            this.lastEnemyHp.set(enemy.id, enemy.hp);
            this.lastEnemyPos.set(enemy.id, { x: enemy.x, y: enemy.y });
            this.lastEnemyInk.set(enemy.id, def.color);
            if (def.grade !== 'normal') this.lastEnemyBig.add(enemy.id);
            if (def.grade === 'boss') {
                const old = this.lastBossHp.get(enemy.id);
                if (old !== undefined && old > enemy.maxHp * .5 && enemy.hp <= enemy.maxHp * .5) {
                    this.juice.phase(enemy.x, enemy.y, '#ff4d6d');
                    this.trauma = Math.min(1, this.trauma + .95);
                    this.zoom = Math.max(this.zoom, .035);
                }
                this.lastBossHp.set(enemy.id, enemy.hp);
            }

            const hintDir = (enemy.action === 'aim' || enemy.action === 'rush') && Math.abs(enemy.dirX) > 0.2
                ? enemy.dirX : undefined;
            const motion = this.trackMotion('e' + enemy.id, enemy.x, enemy.y, hintDir);
            const pic = this.paper(
                'e' + enemy.id, enemy, def.color, enemy.radius, 'enemy_' + def.id,
                frame.time + enemy.id * 0.37, enemy.flash > 0, def.grade === 'boss',
                def.id === 'lionKing', motion.dir, motion.moving,
            );
            if (pic) {
                if (def.id === "lionKing" && (enemy.action === "aim" || enemy.action === "rush")) {
                    const aim = enemy.action === "aim";
                    const pace = aim ? clamp(1 - enemy.timer / .72, 0, 1) : 1;
                    const dir = Math.abs(enemy.dirX) > .18 ? Math.sign(enemy.dirX) : motion.dir;
                    pic.node.setScale(dir * (1 + pace * (aim ? .08 : .12)), 1 - pace * (aim ? .16 : .10), 1);
                    pic.node.angle = dir * (aim ? 9 : -12) * pace;
                }
                this.actorOrder.push({ node: pic.node, y: enemy.y });
            }

            if (def.grade === 'boss') {
                const pulse = .5 + .5 * Math.sin(frame.time * 4.2 + enemy.id);
                this.marks.strokeColor = color(enemy.hp <= enemy.maxHp * .5 ? '#ff4d6dcc' : '#ffd166aa');
                this.marks.lineWidth = 2.4;
                this.marks.circle(enemy.x, enemy.y - enemy.radius * .7, enemy.radius * (1.05 + pulse * .12));
                this.marks.stroke();
                this.marks.strokeColor = color('#ffd16655');
                this.marks.lineWidth = 1.2;
                this.marks.circle(enemy.x, enemy.y - enemy.radius * .7, enemy.radius * (1.3 + pulse * .18));
                this.marks.stroke();
            }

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
            enemyPoseFx(this.effects, enemy, frame.time);
            if (def.grade !== 'normal') this.enemyHealth(enemy, def.grade === 'boss');

            const isFlashing = enemy.flash > 0;
            if (isFlashing && !this.prevFlashing.has(enemy.id)) {
                this.juice.impact(enemy.x, enemy.y, def.color, 1, false);
                this.prevFlashing.add(enemy.id);
            } else if (!isFlashing) {
                this.prevFlashing.delete(enemy.id);
            }
        }
        for (const [id, pos] of this.lastEnemyPos) {
            if (aliveIds.has(id)) continue;
            const hp = this.lastEnemyHp.get(id) ?? 0;
            if (frame.phase === 'battle' && frame.left > .6 && hp > 0)
                this.juice.death(pos.x, pos.y, this.lastEnemyInk.get(id) ?? '#ffd166', this.lastEnemyBig.has(id));
            this.lastEnemyHp.delete(id);
            this.lastEnemyPos.delete(id);
            this.lastEnemyInk.delete(id);
            this.lastEnemyBig.delete(id);
            this.lastBossHp.delete(id);
        }
        for (const id of this.prevFlashing) if (!aliveIds.has(id)) this.prevFlashing.delete(id);

        for (const player of frame.players) {
            if (!player.alive) continue;
            const def = this.defs.characters.get(player.characterId);
            if (!def) continue;
            if (player.playerId === localId) {
                this.marks.strokeColor = color("#70f4d5cc");
                this.marks.lineWidth = 2.4;
                this.marks.ellipse(player.x, player.y - player.radius * .66, player.radius * 1.02, 6);
                this.marks.stroke();
                // 绝技充能环：满值时金色呼吸，释放后回到青色。
                const ratio = clamp(player.ult / 100, 0, 1);
                this.marks.strokeColor = color('#07101899');
                this.marks.lineWidth = 5;
                this.marks.arc(player.x, player.y - player.radius * .66, player.radius * 1.32, -Math.PI / 2, Math.PI * 1.5, false);
                this.marks.stroke();
                this.marks.strokeColor = color(ratio >= 1 ? '#ffd166' : '#5ee8c8aa');
                this.marks.lineWidth = 2.8;
                if (ratio > .01)
                    this.marks.arc(player.x, player.y - player.radius * .66, player.radius * 1.32, -Math.PI / 2,
                        -Math.PI / 2 + Math.PI * 2 * ratio, false);
                this.marks.stroke();
                if (player.ultBuff > 0) {
                    this.marks.strokeColor = color('#ffd16688');
                    this.marks.lineWidth = 2;
                    this.marks.circle(player.x, player.y, player.radius * (1.55 + Math.sin(frame.time * 9) * .08));
                    this.marks.stroke();
                }
            }
            const motion = this.trackMotion('p' + player.playerId, player.x, player.y);
            if (player.playerId === localId && motion.moving) {
                this.dustClock -= dt;
                if (this.dustClock <= 0) {
                    this.juice.dust(player.x, player.y, motion.dir);
                    this.dustClock = .12;
                }
            }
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
                const orbitAt = {
                    x: player.x + (at.x - player.x) * 1.24,
                    y: player.y + (at.y - player.y) * 1.24,
                };
                const wKey = player.playerId + '/' + slot.uid;
                const prevCd = this.prevCooldowns.get(wKey) ?? slot.cooldown;
                if (slot.cooldown > prevCd + 0.05) {
                    this.weaponPops.set(wKey, 1);
                    this.juice.muzzle(orbitAt.x, orbitAt.y, Math.atan2(orbitAt.y - player.y, orbitAt.x - player.x), red ? '#ff8fa8' : weapon.color);
                }
                this.prevCooldowns.set(wKey, slot.cooldown);
                const pop = Math.max(0, (this.weaponPops.get(wKey) ?? 0) - dt * 6);
                this.weaponPops.set(wKey, pop);

                const baseR = red ? 16 : 13;
                const displayR = baseR * (1 + pop * 0.24);
                drawWeaponHalo(this.bullets, weapon.id, orbitAt, displayR, slot.tier, frame.time, index);

                const path = 'weapon_' + weapon.id;
                const skin = (red ? this.skins.get(path + '_red') : undefined) ?? this.skins.get(path);
                const bobTilt = Math.sin(frame.time * 4.2 + index * 1.4) * 14;
                if (skin) {
                    this.picture('w' + wKey, this.bulletSprites, skin, orbitAt, displayR, bobTilt);
                } else {
                    this.projectile(orbitAt.x, orbitAt.y, red ? 11 : 9, frame.time + index, red ? '#ff6979' : weapon.color);
                }
            });
        }

        this.actorOrder.sort((a, b) => b.y - a.y);
        for (let i = 0; i < this.actorOrder.length; i++) {
            this.actorOrder[i].node.setSiblingIndex(i);
        }

        this.drawShots(frame);
        for (const effect of frame.effects) this.drawEffect(effect);
        this.juice.update(dt, frame.time);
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
        g.fillColor = color('#040a1066');
        g.ellipse(x, y, r * 1.12, r * 0.40);
        g.fill();
        g.fillColor = color('#02060a99');
        g.ellipse(x, y, r * 0.78, r * 0.27);
        g.fill();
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
        if (this.lastFeedback) {
            if (frame.feedback.red > this.lastFeedback.red) this.trauma = Math.min(1, this.trauma + .16);
            if (frame.feedback.critical > this.lastFeedback.critical) {
                this.trauma = Math.min(1, this.trauma + .34);
                this.zoom = Math.max(this.zoom, .012);
            }
        }
        this.lastFeedback = { ...frame.feedback };
        this.lastHurt = hurt;
        this.trauma = Math.max(0, this.trauma - dt * 1.65);
        this.zoom *= Math.exp(-13 * dt);
        const shake = this.trauma * this.trauma * 24 * JuiceSettings.shake;
        const angle = Math.sin(frame.time * 91) * this.trauma * 2.2 * JuiceSettings.shake;
        this.node.angle = angle;
        this.node.setScale(1 + this.zoom, 1 + this.zoom, 1);
        this.node.setPosition(
            -this.cameraX + Math.sin(frame.time * 143) * shake,
            -this.cameraY + Math.cos(frame.time * 127) * shake * .62,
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

        const sg = this.floorScrim;
        sg.clear();
        sg.fillColor = color(this.arena.id === 'danxia' ? '#140a1246' : '#07111c58');
        sg.rect(-w, -h, width, height);
        sg.fill();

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
            const radius = 12 + ratio * 22;
            const hot = ratio < .45;
            g.fillColor = color(hot ? '#26061278' : '#1b08125c');
            g.circle(x, y, radius);
            g.fill();
            g.strokeColor = color(hot ? '#ff3b6b' : '#ff6b7a');
            g.lineWidth = hot ? 3.5 : 2.5;
            g.circle(x, y, radius);
            g.stroke();
            // 旋转刻度代替“调试叉号”，读起来像倒计时危险区。
            g.lineWidth = 3;
            g.strokeColor = color(hot ? '#fff3d6' : '#ffd1b3');
            const spin = -left * 3.2;
            for (let i = 0; i < 8; i++) {
                const a = spin + i * Math.PI / 4;
                g.moveTo(x + Math.cos(a) * radius * .55, y + Math.sin(a) * radius * .55);
                g.lineTo(x + Math.cos(a) * radius * .92, y + Math.sin(a) * radius * .92);
            }
            g.stroke();
            g.fillColor = color(hot ? '#fff3d6' : '#ff7b89');
            g.circle(x, y, 2.6 + pulse * 1.8);
            g.fill();
        }
        for (const enemy of frame.enemies) {
            if (enemy.action !== 'aim') continue;
            const def = this.defs.enemies.get(enemy.typeId);
            if (!def) continue;
            const dx = enemy.dirX, dy = enemy.dirY;
            if (Math.hypot(dx, dy) < 0.5) continue;
            const distance = def.speed * 3.6 * .45 * (def.grade === 'boss' || enemy.slowed <= 0 ? 1 : .48);
            const limitX = this.arena.width / 2 - enemy.radius;
            const limitY = this.arena.height / 2 - enemy.radius;
            const tx = clamp(enemy.x + dx * distance, -limitX, limitX);
            const ty = clamp(enemy.y + dy * distance, -limitY, limitY);
            const safety = enemy.radius + (frame.players[0]?.radius ?? 18);
            const boss = def.grade === "boss";
            const progress = clamp(1 - enemy.timer / (boss ? .72 : .55), 0, 1);
            const alpha = Math.round((boss ? 68 : 54) + progress * 64).toString(16).padStart(2, "0");
            g.lineWidth = safety * 2;
            g.strokeColor = color((boss ? "#ff2950" : "#ff6448") + alpha);
            g.moveTo(enemy.x, enemy.y); g.lineTo(tx, ty); g.stroke();
            g.fillColor = g.strokeColor;
            g.circle(tx, ty, safety); g.fill();
            g.lineWidth = boss ? 3.5 : 2.5;
            g.strokeColor = color(boss ? "#ffe7c8f5" : "#ffdcb8dd");
            for (const side of [-1, 1]) {
                const ox = -dy * safety * side, oy = dx * safety * side;
                g.moveTo(enemy.x + ox, enemy.y + oy); g.lineTo(tx + ox, ty + oy);
            }
            g.stroke();
            const length = Math.hypot(tx - enemy.x, ty - enemy.y);
            for (let d = 42; d < length + 3; d += 44) {
                const x = enemy.x + dx * d, y = enemy.y + dy * d;
                g.moveTo(x - dx * 10 - dy * 9, y - dy * 10 + dx * 9);
                g.lineTo(x, y);
                g.lineTo(x - dx * 10 + dy * 9, y - dy * 10 - dx * 9);
            }
            if (length >= 39) g.stroke();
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
                if (kind === 'bean' || kind === 'gold') {
                    let px = drop.x + 999, py = drop.y, near = 132 ** 2;
                    for (const p of frame.players) {
                        if (!p.alive || (drop.ownerId && p.playerId !== drop.ownerId)) continue;
                        const dist = (p.x - drop.x) ** 2 + (p.y - drop.y) ** 2;
                        if (dist < near) { near = dist; px = p.x; py = p.y; }
                    }
                    spiritTrace(g, drop, dy, frame.time, px, py);
                }
                if (skin) {
                    this.picture('d' + drop.id, this.loot.node, skin, { x: drop.x, y: dy }, drop.radius * 1.15);
                    continue;
                }
                const r = drop.radius;
                const beat = .5 + .5 * Math.sin(frame.time * 4.6 + drop.id);
                g.strokeColor = color(style.glow);
                g.lineWidth = 1.4;
                g.circle(drop.x, dy, r * (1.55 + beat * .16));
                g.stroke();
                g.fillColor = color(style.glow);
                g.circle(drop.x, dy, r * 1.35);
                g.fill();
                g.fillColor = color(style.core);
                if (kind === 'box' || kind === 'goldBox') {
                    g.roundRect(drop.x - r, dy - r * .78, 2 * r, 1.56 * r, 3);
                    g.fill();
                    g.fillColor = color('#ffffff55');
                    g.roundRect(drop.x - r, dy + r * .22, 2 * r, r * .56, 3);
                    g.fill();
                    g.fillColor = color(kind === 'goldBox' ? '#ff9f43' : '#6ff2a8');
                    g.rect(drop.x - r * .18, dy - r * .78, r * .36, r * 1.56);
                    g.fill();
                    g.strokeColor = color('#ffffffaa');
                    g.lineWidth = 1;
                    g.roundRect(drop.x - r, dy - r * .78, 2 * r, 1.56 * r, 3);
                    g.stroke();
                } else if (kind === 'heal') {
                    g.circle(drop.x, dy, r * .9);
                    g.fill();
                    g.fillColor = color('#ffffffdd');
                    g.roundRect(drop.x - r * .13, dy - r * .48, r * .26, r * .96, 2);
                    g.fill();
                    g.roundRect(drop.x - r * .48, dy - r * .13, r * .96, r * .26, 2);
                    g.fill();
                } else if (kind === 'bean') {
                    g.ellipse(drop.x, dy, r * 1.1, r * .78);
                    g.fill();
                    g.strokeColor = color('#0a3c2eaa');
                    g.lineWidth = 1.4;
                    g.moveTo(drop.x - r * .5, dy + r * .5);
                    g.lineTo(drop.x - r * .4, dy - r * .5);
                    g.stroke();
                    g.fillColor = color('#ffffff88');
                    g.ellipse(drop.x + r * .32, dy + r * .28, r * .22, r * .12);
                    g.fill();
                } else if (kind === 'gold') {
                    g.circle(drop.x, dy, r * .92);
                    g.fill();
                    g.strokeColor = color('#8a5a0a99');
                    g.lineWidth = 1.2;
                    g.circle(drop.x, dy, r * .66);
                    g.stroke();
                    g.fillColor = color('#fff6cfcc');
                    g.circle(drop.x + r * .26, dy + r * .3, r * .18);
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
            if (shot.kind === "hostile") {
                hostileTrace(g, shot, sx, sy, r, frame.time);
            }
            if (shot.kind !== 'hostile') drawWeaponTrail(g, shot, sx, sy, r, frame.time);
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
        if (e.kind === 'hazard' || e.kind === 'hazardBurst' || (e.kind === 'ring' && (e.weaponId === 'lionKing' || e.weaponId === 'cliffLord'))) { bossGround(e.kind === 'hazard' ? this.marks : this.effects, e); return; }
        if (e.weaponId.startsWith('foe:') || e.weaponId.startsWith('pickup:')) { drawCreatureEvent(this.effects, e); return; }
        if (e.kind === 'ult' || e.kind === 'phase') {
            const g = this.effects;
            const t = clamp(1 - e.left / e.duration, 0, 1);
            const ease = 1 - (1 - t) * (1 - t);
            const radius = e.radius * (.16 + .84 * ease);
            const fade = (1 - t) * (1 - t);
            const alpha = Math.round(fade * 255).toString(16).padStart(2, '0');
            const discAlpha = Math.round(fade * 92).toString(16).padStart(2, '0');
            const colors = e.kind === 'phase' ? ['#ff4d6d', '#ffd166', '#ffffff'] : ['#64efd4', '#ffd166', '#ff8fca', '#ffffff'];
            g.fillColor = color(colors[0] + discAlpha);
            g.circle(e.x, e.y, Math.max(1, radius * .94));
            g.fill();
            for (let i = 0; i < colors.length; i++) {
                g.strokeColor = color(colors[i] + alpha);
                g.lineWidth = Math.max(2, (e.kind === 'phase' ? 14 : 12) - i * 2.4);
                g.circle(e.x, e.y, Math.max(1, radius - i * 11));
                g.stroke();
            }
            const spokes = e.kind === 'phase' ? 16 : 24;
            for (let i = 0; i < spokes; i++) {
                const a = i / spokes * Math.PI * 2 + t * .85;
                g.strokeColor = color(colors[i % colors.length] + alpha);
                g.lineWidth = 2.6;
                g.moveTo(e.x + Math.cos(a) * radius * .24, e.y + Math.sin(a) * radius * .24);
                g.lineTo(e.x + Math.cos(a) * radius, e.y + Math.sin(a) * radius);
                g.stroke();
            }
            return;
        }
        if (drawWeaponFx(this.effects, e)) return;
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
        if (!JuiceSettings.damageNumbers) {
            for (const word of this.labels.values()) this.wordPool.give(word);
            this.labels.clear();
            this.wordMeta.clear();
            return;
        }
        for (const text of frame.floats) {
            let word = this.labels.get(text.id);
            let meta = this.wordMeta.get(text.id);
            if (!word) {
                word = this.wordPool.take();
                this.labels.set(text.id, word);
                word.label.node.active = true;
                word.label.string = text.text;
                word.label.isBold = true;
                word.label.fontSize = text.critical ? 38 : 23;
                word.label.lineHeight = 44;
                setOutline(word.label, text.critical ? 3 : 2, '#071018');
                meta = { x: text.x, y: text.y, maxLeft: Math.max(0.25, text.left), critical: text.critical };
                this.wordMeta.set(text.id, meta);
            } else if (!meta) {
                meta = { x: text.x, y: text.y, maxLeft: Math.max(0.25, text.left), critical: text.critical };
                this.wordMeta.set(text.id, meta);
            }
            word.stamp = this.stamp;
            const progress = clamp(1 - text.left / meta.maxLeft, 0, 1);
            const pop = progress < 0.22 ? 1.34 - (progress / 0.22) * 0.34 : 1;
            const rise = progress * 30;
            word.label.node.setPosition(text.x + (meta.critical ? Math.sin(text.id) * 6 : 0), text.y + rise, 0);
            word.label.node.angle = meta.critical ? Math.sin(text.id * 1.7) * 4 * (1 - progress) : 0;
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
        const visR = boss ? (floating ? r * 1.24 : r * 1.18) : (id.startsWith('p') ? r * 1.42 : r * 1.30);
        this.drawSoftShadow(at.x, at.y - visR * .58, visR);
        const skin = this.skins.get(key);
        if (skin) {
            // Keep collision/telegraphs fixed; only the approved ghost sprite floats.
            const artY = floating ? { x: at.x, y: at.y + 8 + wobble * 5 } : at;
            const picture = this.picture(
                id, this.actorSprites, skin, artY, visR,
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
