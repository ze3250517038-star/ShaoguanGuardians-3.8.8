import { _decorator, Component, gfx, Graphics, Label, Material, Node, Sprite, UITransform, view } from 'cc';
import type { SpriteFrame } from 'cc';
import type { ArenaData, BattleFeedback, Config, ViewFrame, XY } from '../core/Types';
import { clamp, configIndex, weaponAnchor } from '../core/Rules';
import { ObjectPool } from '../core/ObjectPool';
import type { SkinBank } from './SkinBank';
import { BattleJuice } from './BattleJuice';
import { JuiceSettings } from './JuiceSettings';
import { bossGround, drawCreatureEvent, drawSpecialEffect, enemyPoseFx, hostileOverlay, hostileTrace, spiritTrace } from './CreatureVfx';
import { color, colorAlpha, layer, setOutline, textAt } from './UI';
import { drawWeaponFx, drawWeaponHalo, drawWeaponTrail } from './WeaponVfx';

const { ccclass } = _decorator;
type VisibleEffect = ViewFrame['effects'][number];
type VisibleDrop = ViewFrame['drops'][number];
interface Picture {
    node: Node;
    sprite: Sprite;
    transform: UITransform;
    flash?: Sprite;
    flashTransform?: UITransform;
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
    private dangerOverlay!: Graphics;
    private words!: Node;
    private cameraX = 0;
    private cameraY = 0;
    private viewWidth = 720;
    private viewHeight = 1280;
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
    private readonly seenUlts = new Set<number>();
    private readonly aliveUltIds = new Set<number>();
    private hasFeedback = false;
    private readonly lastFeedback: BattleFeedback = { shot: 0, hit: 0, pickup: 0, critical: 0, red: 0 };
    private readonly tmpPos: XY = { x: 0, y: 0 };
    private lastHurt = 0;
    private stamp = 0;
    private readonly pictures = new Map<string, Picture>();
    private readonly labels = new Map<number, Word>();
    private readonly eventLabels = new Map<number, Word>();
    private readonly entityMotion = new Map<string, MotionState>();
    private readonly prevCooldowns = new Map<string, number>();
    private readonly weaponPops = new Map<string, number>();
    private readonly wordMeta = new Map<number, { x: number; y: number; maxLeft: number; critical: boolean }>();
    private readonly actorOrder: { node: Node; y: number }[] = [];
    private dynamicBatches: Graphics[] = [];
    private picturePool!: ObjectPool<Picture>;
    private wordPool!: ObjectPool<Word>;
    private eventLabelPool!: ObjectPool<Word>;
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
        this.dangerOverlay = layer(this.node, 'DangerOverlay').addComponent(Graphics);
        this.words = layer(this.node, 'Numbers');
        this.dynamicBatches = [this.marks, this.shadows, this.loot, this.actors, this.bars, this.bullets, this.effects, this.dangerOverlay];
        this.juice = new BattleJuice(this.marks, this.effects);

        this.picturePool = new ObjectPool<Picture>(() => {
            const node = layer(this.actorSprites, 'PNG');
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            return { node, sprite, transform: node.getComponent(UITransform)!, stamp: 0 };
        }, picture => { picture.node.active = false; }, 480, picture => picture.node.destroy());

        this.wordPool = new ObjectPool<Word>(() => {
            const label = textAt(this.words, '', 0, 0, 23, '#ffffff', 180, 60, true, true);
            label.overflow = Label.Overflow.CLAMP;
            label.cacheMode = Label.CacheMode.CHAR;
            return { label, stamp: 0 };
        }, word => { word.label.node.active = false; }, 96, word => word.label.node.destroy());

        this.eventLabelPool = new ObjectPool<Word>(() => {
            const label = textAt(this.words, '', 0, 0, 16, '#ffffff', 220, 32, true, true);
            label.overflow = Label.Overflow.CLAMP;
            label.cacheMode = Label.CacheMode.CHAR;
            return { label, stamp: 0 };
        }, word => { word.label.node.active = false; }, 8, word => word.label.node.destroy());
    }

    reset(arena: ArenaData): void {
        this.arena = arena;
        this.cameraX = this.cameraY = this.trauma = this.zoom = this.lastHurt = 0;
        this.hasFeedback = false;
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
        for (const word of this.eventLabels.values()) this.eventLabelPool.give(word);
        this.pictures.clear();
        this.labels.clear();
        this.eventLabels.clear();
        this.entityMotion.clear();
        this.prevCooldowns.clear();
        this.weaponPops.clear();
        this.wordMeta.clear();
        this.actorOrder.length = 0;
        this.lastEnemyHp.clear();
        this.lastEnemyPos.clear();
        this.lastEnemyInk.clear();
        this.lastEnemyBig.clear();
        this.lastBossHp.clear();
        this.seenUlts.clear();
        this.aliveUltIds.clear();
        for (const batch of this.dynamicBatches) {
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
        const critNow = this.hasFeedback && frame.feedback.critical > this.lastFeedback.critical;
        const hurtNow = (local?.hurtCount ?? 0) > this.lastHurt;
        this.follow(local?.alive ? local : firstAlive, frame, local?.hurtCount ?? 0, dt);
        if (hurtNow && local) {
            this.trauma = Math.min(1, this.trauma + .66);
            this.juice.hurt(local.x, local.y);
        }
        this.syncGroundSkin();

        for (const batch of this.dynamicBatches) {
            batch.clear();
        }
        this.actorOrder.length = 0;
        this.aliveIds.clear();

        this.juice.ambient(frame, dt);
        this.drawWarnings(frame);
        this.drawDrops(frame);
        this.drawArenaEvents(frame);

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
        let hasBoss = false;
        for (const enemy of frame.enemies) {
            aliveIds.add(enemy.id);
            const def = this.defs.enemies.get(enemy.typeId);
            if (!def) continue;
            if (def.grade === 'boss') hasBoss = true;

            const prevHp = this.lastEnemyHp.get(enemy.id);
            if (prevHp === undefined) {
                this.juice.spawn(enemy.x, enemy.y, def.color);
            } else if (enemy.hp < prevHp - .5) {
                const drop = prevHp - enemy.hp;
                this.juice.impact(enemy.x, enemy.y, def.color,
                    clamp(.75 + drop / Math.max(18, enemy.maxHp * .22), .75, 2.1), critNow);
            }
            this.lastEnemyHp.set(enemy.id, enemy.hp);
            const prevPos = this.lastEnemyPos.get(enemy.id);
            if (prevPos) {
                prevPos.x = enemy.x;
                prevPos.y = enemy.y;
            } else {
                this.lastEnemyPos.set(enemy.id, { x: enemy.x, y: enemy.y });
            }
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
                const fierce = enemy.hp <= enemy.maxHp * .5;
                this.marks.strokeColor = color(fierce ? '#ff4d6ddd' : '#ffd166aa');
                this.marks.lineWidth = fierce ? 3.0 : 2.4;
                this.marks.circle(enemy.x, enemy.y - enemy.radius * .7, enemy.radius * (1.05 + pulse * .12));
                this.marks.stroke();
                this.marks.strokeColor = color(fierce ? '#ffd16688' : '#ffd16655');
                this.marks.lineWidth = fierce ? 1.8 : 1.2;
                this.marks.circle(enemy.x, enemy.y - enemy.radius * .7, enemy.radius * (1.3 + pulse * .18));
                this.marks.stroke();
                if (fierce) {
                    const spin = frame.time * 1.9;
                    const baseY = enemy.y - enemy.radius * .7;
                    const rIn = enemy.radius * 1.24, rOut = enemy.radius * (1.44 + pulse * .10);
                    this.marks.strokeColor = color('#ff2e4dcc');
                    this.marks.lineWidth = 2.4;
                    for (let k = 0; k < 4; k++) {
                        const a = spin + k * Math.PI * .5;
                        this.marks.moveTo(enemy.x + Math.cos(a) * rIn, baseY + Math.sin(a) * rIn * .45);
                        this.marks.lineTo(enemy.x + Math.cos(a) * rOut, baseY + Math.sin(a) * rOut * .45);
                    }
                    this.marks.stroke();
                }
            } else if (def.grade === 'elite') {
                this.marks.strokeColor = colorAlpha(def.color, .58);
                this.marks.lineWidth = 2.0;
                this.marks.ellipse(enemy.x, enemy.y - enemy.radius * .66, enemy.radius * 1.15, enemy.radius * .46);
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
            enemyPoseFx(this.dangerOverlay, enemy, frame.time);
            if (def.grade !== 'normal') this.enemyHealth(enemy, def.grade === 'boss');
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
                this.marks.lineWidth = ratio >= 1 ? 3.2 : 2.8;
                if (ratio > .01)
                    this.marks.arc(player.x, player.y - player.radius * .66, player.radius * 1.32, -Math.PI / 2,
                        -Math.PI / 2 + Math.PI * 2 * ratio, false);
                this.marks.stroke();
                if (ratio >= 1 && player.ultBuff <= 0) {
                    const readyPulse = .5 + .5 * Math.sin(frame.time * 6.5);
                    this.marks.strokeColor = colorAlpha('#ffd166', .25 + readyPulse * .35);
                    this.marks.lineWidth = 1.8;
                    this.marks.circle(player.x, player.y - player.radius * .66, player.radius * (1.46 + readyPulse * .12));
                    this.marks.stroke();
                }
                if (player.hurtTime > 0) {
                    const blink = .5 + .5 * Math.sin(frame.time * 28);
                    this.dangerOverlay.strokeColor = color('#060d14cc');
                    this.dangerOverlay.lineWidth = 5.0;
                    this.dangerOverlay.circle(player.x, player.y, player.radius * 1.46);
                    this.dangerOverlay.stroke();
                    this.dangerOverlay.strokeColor = colorAlpha('#b8f8ff', .42 + blink * .54);
                    this.dangerOverlay.lineWidth = 2.6;
                    this.dangerOverlay.circle(player.x, player.y, player.radius * 1.46);
                    this.dangerOverlay.stroke();
                }
                // Top-pass player contrast locator ring: stays legible above 6-weapon VFX & active Ult.
                const hurtOrReady = player.hurtTime > 0 || ratio >= 1;
                const locatorR = player.radius * 1.16;
                this.dangerOverlay.strokeColor = color('#060d14b8');
                this.dangerOverlay.lineWidth = hurtOrReady ? 5.2 : 4.2;
                this.dangerOverlay.circle(player.x, player.y, locatorR);
                this.dangerOverlay.stroke();
                this.dangerOverlay.strokeColor = color(player.hurtTime > 0 ? '#ffffff' : ratio >= 1 ? '#ffd166' : '#64efd4');
                this.dangerOverlay.lineWidth = hurtOrReady ? 2.6 : 2.0;
                this.dangerOverlay.circle(player.x, player.y, locatorR);
                this.dangerOverlay.stroke();
                if (player.ultCharges > 0) {
                    const charges = Math.min(3, Math.floor(player.ultCharges));
                    const orbitR = player.radius * 1.56;
                    const spin = frame.time * 3.4;
                    for (let c = 0; c < charges; c++) {
                        const a = spin + c * (Math.PI * 2 / charges);
                        const bx = player.x + Math.cos(a) * orbitR;
                        const by = player.y + Math.sin(a) * orbitR;
                        this.dangerOverlay.fillColor = color('#060d14dd');
                        this.dangerOverlay.circle(bx, by, 6.2);
                        this.dangerOverlay.fill();
                        this.dangerOverlay.fillColor = color('#ffd166');
                        this.dangerOverlay.circle(bx, by, 4.4);
                        this.dangerOverlay.fill();
                        this.dangerOverlay.fillColor = color('#fff8d6');
                        this.dangerOverlay.circle(bx, by, 2.0);
                        this.dangerOverlay.fill();
                    }
                }
                if (player.ultBuff > 0) {
                    const spin = frame.time * 5.4;
                    const auraR = player.radius * (1.58 + Math.sin(frame.time * 9) * .08);
                    this.marks.strokeColor = colorAlpha('#ffd166', .65);
                    this.marks.lineWidth = 2.4;
                    this.marks.arc(player.x, player.y, auraR, spin, spin + Math.PI * .78, false);
                    this.marks.moveTo(player.x + Math.cos(spin + Math.PI) * auraR, player.y + Math.sin(spin + Math.PI) * auraR);
                    this.marks.arc(player.x, player.y, auraR, spin + Math.PI, spin + Math.PI * 1.78, false);
                    this.marks.stroke();
                    this.marks.strokeColor = colorAlpha(def.color, .60);
                    this.marks.lineWidth = 1.8;
                    this.marks.arc(player.x, player.y, auraR * 1.12, -spin, -spin + Math.PI * .7, false);
                    this.marks.moveTo(player.x + Math.cos(-spin + Math.PI) * auraR * 1.12, player.y + Math.sin(-spin + Math.PI) * auraR * 1.12);
                    this.marks.arc(player.x, player.y, auraR * 1.12, -spin + Math.PI, -spin + Math.PI * 1.7, false);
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

            for (let index = 0; index < player.weapons.length; index++) {
                const slot = player.weapons[index];
                const weapon = this.defs.weapons.get(slot.weaponId);
                if (!weapon) continue;
                const red = slot.tier === 4;
                const at = weaponAnchor(player, index, player.weapons.length, frame.time, weapon.pattern === 'book' && red);
                const ox = player.x + (at.x - player.x) * 1.24;
                const oy = player.y + (at.y - player.y) * 1.24;
                this.tmpPos.x = ox;
                this.tmpPos.y = oy;
                const wKey = player.playerId + '/' + slot.uid;
                const prevCd = this.prevCooldowns.get(wKey) ?? slot.cooldown;
                if (slot.cooldown > prevCd + 0.05) {
                    this.weaponPops.set(wKey, 1);
                    this.juice.muzzle(ox, oy, Math.atan2(oy - player.y, ox - player.x), red ? '#ff8fa8' : weapon.color);
                }
                this.prevCooldowns.set(wKey, slot.cooldown);
                const pop = Math.max(0, (this.weaponPops.get(wKey) ?? 0) - dt * 6);
                this.weaponPops.set(wKey, pop);

                const baseR = red ? 16 : 13;
                const displayR = baseR * (1 + pop * 0.24);
                drawWeaponHalo(this.bullets, weapon.id, this.tmpPos, displayR, slot.tier, frame.time, index);

                const path = 'weapon_' + weapon.id;
                const skin = (red ? this.skins.get(path + '_red') : undefined) ?? this.skins.get(path);
                const bobTilt = Math.sin(frame.time * 4.2 + index * 1.4) * 14;
                if (skin) {
                    this.picture('w' + wKey, this.bulletSprites, skin, this.tmpPos, displayR, bobTilt);
                } else {
                    this.projectile(ox, oy, red ? 11 : 9, frame.time + index, red ? '#ff6979' : weapon.color);
                }
            }
        }

        this.actorOrder.sort((a, b) => b.y - a.y);
        for (let i = 0; i < this.actorOrder.length; i++) {
            const node = this.actorOrder[i].node;
            if (node.getSiblingIndex() !== i) node.setSiblingIndex(i);
        }

        this.drawShots(frame);
        this.aliveUltIds.clear();
        for (const effect of frame.effects) {
            if (effect.kind === 'ult') {
                this.aliveUltIds.add(effect.id);
                if (!this.seenUlts.has(effect.id)) {
                    this.seenUlts.add(effect.id);
                    this.juice.ult(effect.x, effect.y, effect.color);
                    this.trauma = Math.min(1, this.trauma + .75);
                    this.zoom = Math.max(this.zoom, .028);
                }
            }
            this.drawEffect(effect);
        }
        for (const id of this.seenUlts) {
            if (!this.aliveUltIds.has(id)) this.seenUlts.delete(id);
        }
        this.juice.update(dt, frame.time);
        this.drawEdgeIndicators(frame, hasBoss);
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
        this.viewWidth = width;
        this.viewHeight = height;
        const xLimit = Math.max(0, (this.arena.width - width) / 2);
        const yLimit = Math.max(0, (this.arena.height - height) / 2);
        if (target) {
            const smooth = 1 - Math.exp(-7 * dt);
            this.cameraX += (clamp(target.x, -xLimit, xLimit) - this.cameraX) * smooth;
            this.cameraY += (clamp(target.y, -yLimit, yLimit) - this.cameraY) * smooth;
        }
        this.cameraX = clamp(this.cameraX, -xLimit, xLimit);
        this.cameraY = clamp(this.cameraY, -yLimit, yLimit);
        if (this.hasFeedback) {
            if (frame.feedback.red > this.lastFeedback.red) this.trauma = Math.min(1, this.trauma + .16);
            if (frame.feedback.critical > this.lastFeedback.critical) {
                this.trauma = Math.min(1, this.trauma + .34);
                this.zoom = Math.max(this.zoom, .012);
            }
        }
        this.hasFeedback = true;
        this.lastFeedback.shot = frame.feedback.shot;
        this.lastFeedback.hit = frame.feedback.hit;
        this.lastFeedback.pickup = frame.feedback.pickup;
        this.lastFeedback.critical = frame.feedback.critical;
        this.lastFeedback.red = frame.feedback.red;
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
        const top = this.dangerOverlay;
        for (const warning of frame.warnings) {
            const { x, y, left } = warning;
            const ratio = clamp(left / this.warningDuration, 0, 1);
            const pulse = 0.5 + 0.5 * Math.sin(left * 22);
            const radius = 12 + ratio * 22;
            const hot = ratio < .45;
            g.fillColor = color(hot ? '#26061278' : '#1b08125c');
            g.circle(x, y, radius);
            g.fill();
            top.strokeColor = color('#12040ab8');
            top.lineWidth = hot ? 5.6 : 4.6;
            top.circle(x, y, radius);
            top.stroke();
            top.strokeColor = color(hot ? '#ff3b6b' : '#ff6b7a');
            top.lineWidth = hot ? 3.4 : 2.5;
            top.circle(x, y, radius);
            top.stroke();
            // 旋转刻度代替“调试叉号”，读起来像倒计时危险区。
            top.lineWidth = 2.8;
            top.strokeColor = color(hot ? '#fff3d6' : '#ffd1b3');
            const spin = -left * 3.2;
            for (let i = 0; i < 8; i++) {
                const a = spin + i * Math.PI / 4;
                top.moveTo(x + Math.cos(a) * radius * .55, y + Math.sin(a) * radius * .55);
                top.lineTo(x + Math.cos(a) * radius * .92, y + Math.sin(a) * radius * .92);
            }
            top.stroke();
            top.fillColor = color(hot ? '#fff3d6' : '#ff7b89');
            top.circle(x, y, 2.6 + pulse * 1.8);
            top.fill();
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
            const boss = def.grade === 'boss';
            const progress = clamp(1 - enemy.timer / (boss ? .72 : .55), 0, 1);
            const nearBeat = progress > .72;

            // Ground pass: elongated capsule fill beneath actors.
            const fillCol = colorAlpha(boss ? '#ff2950' : '#ff6448', (boss ? .26 : .20) + progress * .24);
            g.lineWidth = safety * 2;
            g.strokeColor = fillCol;
            g.moveTo(enemy.x, enemy.y); g.lineTo(tx, ty); g.stroke();
            g.fillColor = fillCol;
            g.circle(enemy.x, enemy.y, safety);
            g.circle(tx, ty, safety);
            g.fill();

            // Top pass: dark-backed capsule outline + directional chevrons + final-beat flash above VFX.
            const heading = Math.atan2(dy, dx);
            const length = Math.hypot(tx - enemy.x, ty - enemy.y);
            this.strokeCapsule(top, enemy.x, enemy.y, tx, ty, dx, dy, safety, heading, boss ? 6.0 : 5.0, '#09030ab8');
            this.strokeCapsule(
                top, enemy.x, enemy.y, tx, ty, dx, dy, safety, heading,
                nearBeat ? (boss ? 3.8 : 3.0) : (boss ? 3.0 : 2.2),
                nearBeat ? '#fff5d6' : (boss ? '#ffe7c8f5' : '#ffdcb8dd'),
            );
            if (length >= 39) {
                top.strokeColor = color('#09030aa8');
                top.lineWidth = 4.6;
                this.strokeChevrons(top, enemy.x, enemy.y, dx, dy, length);
                top.strokeColor = color(nearBeat ? '#fff5d6' : (boss ? '#ffe7c8f5' : '#ffdcb8dd'));
                top.lineWidth = nearBeat ? 2.8 : 2.2;
                this.strokeChevrons(top, enemy.x, enemy.y, dx, dy, length);
            }
        }
    }

    private strokeCapsule(
        g: Graphics, x0: number, y0: number, x1: number, y1: number,
        dx: number, dy: number, r: number, heading: number, lineWidth: number, hex: string,
    ): void {
        g.lineWidth = lineWidth;
        g.strokeColor = color(hex);
        for (const side of [-1, 1]) {
            const ox = -dy * r * side, oy = dx * r * side;
            g.moveTo(x0 + ox, y0 + oy);
            g.lineTo(x1 + ox, y1 + oy);
        }
        g.moveTo(x1 + dy * r, y1 - dx * r);
        g.arc(x1, y1, r, heading - Math.PI / 2, heading + Math.PI / 2, false);
        g.moveTo(x0 - dy * r, y0 + dx * r);
        g.arc(x0, y0, r, heading + Math.PI / 2, heading + Math.PI * 1.5, false);
        g.stroke();
    }

    private strokeChevrons(g: Graphics, x0: number, y0: number, dx: number, dy: number, length: number): void {
        for (let d = 42; d < length + 3; d += 44) {
            const x = x0 + dx * d, y = y0 + dy * d;
            g.moveTo(x - dx * 10 - dy * 9, y - dy * 10 + dx * 9);
            g.lineTo(x, y);
            g.lineTo(x - dx * 10 + dy * 9, y - dy * 10 - dx * 9);
        }
        g.stroke();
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
                    this.tmpPos.x = drop.x;
                    this.tmpPos.y = dy;
                    this.picture('d' + drop.id, this.loot.node, skin, this.tmpPos, drop.radius * 1.15);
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
                hostileOverlay(this.dangerOverlay, shot, sx, sy, r, frame.time);
            }
            if (shot.kind === 'pot' || shot.kind === 'meteor') {
                const progress = clamp(1 - shot.remaining / Math.max(0.01, shot.lifetime), 0, 1);
                const landingR = shot.kind === 'meteor' ? 108 : shot.radius * (shot.tier === 4 ? 1.8 : 1);
                if (shot.kind === 'meteor') {
                    this.marks.fillColor = colorAlpha('#ff3b6b', .10 + progress * .16);
                    this.marks.circle(shot.toX, shot.toY, landingR * (.45 + progress * .55));
                    this.marks.fill();
                    this.marks.strokeColor = colorAlpha('#ffd6a7', .42 + progress * .48);
                    this.marks.lineWidth = 2.2;
                    this.marks.circle(shot.toX, shot.toY, landingR);
                    this.marks.stroke();
                } else {
                    this.shadows.fillColor = color('#050a1055');
                    this.shadows.ellipse(shot.x, shot.y - 4, r * 1.1, r * .42);
                    this.shadows.fill();
                }
            }
            if (shot.kind !== 'hostile') drawWeaponTrail(g, shot, sx, sy, r, frame.time);
            const skin = this.skins.get('shot_' + shot.kind);
            if (skin) {
                this.tmpPos.x = sx;
                this.tmpPos.y = sy;
                this.picture('b' + shot.id, this.bulletSprites, skin, this.tmpPos, r, angle * 180 / Math.PI);
                continue;
            }
            const baseInk = shot.kind === 'hostile'
                ? '#ff6b52'
                : (this.defs.weapons.get(shot.weaponId)?.color ?? '#ff6777');
            const spd = Math.hypot(shot.vx, shot.vy);
            if (spd > 10 && shot.kind !== 'pot') {
                const nx = shot.vx / spd, ny = shot.vy / spd;
                g.strokeColor = colorAlpha(baseInk, .34);
                g.lineWidth = r * 1.2;
                g.moveTo(sx, sy);
                g.lineTo(sx - nx * r * 2.2, sy - ny * r * 2.2);
                g.stroke();
            }
            g.fillColor = colorAlpha(baseInk, .28);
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
        if (e.kind === 'hazard' || e.kind === 'hazardBurst' || (e.kind === 'ring' && (e.weaponId === 'lionKing' || e.weaponId === 'cliffLord'))) {
            bossGround(e.kind === 'hazard' ? this.marks : this.effects, e, e.kind === 'hazard' || e.kind === 'ring' ? this.dangerOverlay : undefined);
            return;
        }
        if (e.weaponId.startsWith('foe:') || e.weaponId.startsWith('pickup:')) { drawCreatureEvent(this.effects, e); return; }
        if (drawSpecialEffect(this.marks, this.effects, e)) return;
        if (e.kind === 'ult' || e.kind === 'phase') {
            const g = this.effects;
            const t = clamp(1 - e.left / e.duration, 0, 1);
            const ease = 1 - (1 - t) * (1 - t);
            const radius = e.radius * (.16 + .84 * ease);
            const fade = (1 - t) * (1 - t);
            const colors = e.kind === 'phase' ? ['#ff4d6d', '#ffd166', '#ffffff'] : ['#64efd4', '#ffd166', '#ff8fca', '#ffffff'];
            g.fillColor = colorAlpha(colors[0], fade * .36);
            g.circle(e.x, e.y, Math.max(1, radius * .94));
            g.fill();
            for (let i = 0; i < colors.length; i++) {
                g.strokeColor = colorAlpha(colors[i], fade);
                g.lineWidth = Math.max(2, (e.kind === 'phase' ? 14 : 12) - i * 2.4);
                g.circle(e.x, e.y, Math.max(1, radius - i * 11));
                g.stroke();
            }
            const spokes = e.kind === 'phase' ? 16 : 24;
            for (let i = 0; i < spokes; i++) {
                const a = i / spokes * Math.PI * 2 + t * .85;
                g.strokeColor = colorAlpha(colors[i % colors.length], fade);
                g.lineWidth = 2.6;
                g.moveTo(e.x + Math.cos(a) * radius * .24, e.y + Math.sin(a) * radius * .24);
                g.lineTo(e.x + Math.cos(a) * radius, e.y + Math.sin(a) * radius);
                g.stroke();
            }
            return;
        }
        if (drawWeaponFx(this.effects, e)) return;
        const age = 1 - e.left / e.duration, g = this.effects;
        const glowColor = colorAlpha(e.color, .24);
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

    private drawArenaEvents(frame: ViewFrame): void {
        const events = frame.arenaEvents;
        if (events && events.length > 0) {
            const skin = this.skins.get('prop_' + frame.arenaId);
            const marks = this.marks;
            const actors = this.actors;
            const bars = this.bars;
            for (const ev of events) {
                const isCoins = ev.kind === 'fruitCoins';
                const ink = isCoins ? '#ffd166' : '#5ee8c8';
                const ratio = clamp(ev.left / Math.max(0.01, ev.duration), 0, 1);
                const pulse = .5 + .5 * Math.sin(frame.time * 5.2 + ev.id);

                this.drawSoftShadow(ev.x, ev.y - ev.radius * .68, ev.radius * 1.1);

                // Ground ring & countdown arc strictly on `marks` (below `dangerOverlay` so Boss hazards stay dominant).
                marks.fillColor = colorAlpha(ink, .11 + pulse * .06);
                marks.circle(ev.x, ev.y, ev.radius);
                marks.fill();
                marks.strokeColor = colorAlpha(ink, .58);
                marks.lineWidth = 2.0;
                marks.circle(ev.x, ev.y, ev.radius);
                marks.stroke();
                marks.strokeColor = color('#07101888');
                marks.lineWidth = 4.2;
                marks.circle(ev.x, ev.y, ev.radius - 3);
                marks.stroke();
                if (ratio > .01) {
                    marks.strokeColor = colorAlpha(ink, .92);
                    marks.lineWidth = 2.4;
                    marks.arc(ev.x, ev.y, ev.radius - 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
                    marks.stroke();
                }

                if (skin) {
                    this.tmpPos.x = ev.x;
                    this.tmpPos.y = ev.y;
                    const pic = this.picture('ev' + ev.id, this.actorSprites, skin, this.tmpPos, ev.radius * 1.05);
                    this.actorOrder.push({ node: pic.node, y: ev.y });
                } else {
                    const r = ev.radius * .68;
                    if (ev.kind === 'teaHeal') {
                        actors.fillColor = color('#1e3844');
                        actors.roundRect(ev.x - r, ev.y - r * .75, r * 2, r * 1.5, 5);
                        actors.fill();
                        actors.fillColor = color('#5ee8c8');
                        actors.roundRect(ev.x - r * 1.08, ev.y + r * .35, r * 2.16, r * .48, 4);
                        actors.fill();
                        actors.strokeColor = color('#fff4cc');
                        actors.lineWidth = 1.6;
                        actors.roundRect(ev.x - r, ev.y - r * .75, r * 2, r * 1.5, 5);
                        actors.stroke();
                    } else {
                        actors.fillColor = color('#5a392c');
                        actors.roundRect(ev.x - r * .24, ev.y - r * .82, r * .48, r * .92, 3);
                        actors.fill();
                        actors.fillColor = colorAlpha(ink, .88);
                        actors.circle(ev.x, ev.y + r * .22, r * .88);
                        actors.fill();
                        actors.strokeColor = color('#fff5d6cc');
                        actors.lineWidth = 1.6;
                        actors.circle(ev.x, ev.y + r * .22, r * .88);
                        actors.stroke();
                    }
                }

                // Distinct floating emblem badge above the stall/tree (`+` cross for heal, gold diamond for coin fruit).
                const by = ev.y + ev.radius + 14 + Math.sin(frame.time * 4.5 + ev.id) * 2.5;
                bars.fillColor = color('#071018dd');
                bars.circle(ev.x, by, 11.5);
                bars.fill();
                bars.strokeColor = color(ink);
                bars.lineWidth = 1.8;
                bars.circle(ev.x, by, 10.5);
                bars.stroke();
                if (isCoins) {
                    bars.fillColor = color('#ffd166');
                    bars.moveTo(ev.x, by + 6);
                    bars.lineTo(ev.x + 5.2, by);
                    bars.lineTo(ev.x, by - 6);
                    bars.lineTo(ev.x - 5.2, by);
                    bars.close();
                    bars.fill();
                    bars.fillColor = color('#fff6cf');
                    bars.circle(ev.x, by, 2.2);
                    bars.fill();
                } else {
                    bars.fillColor = color('#5ee8c8');
                    bars.roundRect(ev.x - 1.7, by - 5.5, 3.4, 11, 1);
                    bars.roundRect(ev.x - 5.5, by - 1.7, 11, 3.4, 1);
                    bars.fill();
                }

                let word = this.eventLabels.get(ev.id);
                if (!word) {
                    word = this.eventLabelPool.take();
                    this.eventLabels.set(ev.id, word);
                    word.label.node.active = true;
                }
                word.stamp = this.stamp;
                if (word.label.string !== ev.label) word.label.string = ev.label;
                word.label.color = colorAlpha(ink, Math.min(1, ev.left * 2));
                word.label.node.setPosition(ev.x, ev.y - ev.radius - 16, 0);
            }
        }
        for (const [id, word] of this.eventLabels) {
            if (word.stamp !== this.stamp) {
                this.eventLabels.delete(id);
                this.eventLabelPool.give(word);
            }
        }
    }

    private drawEdgeIndicators(frame: ViewFrame, hasBoss: boolean): void {
        for (const enemy of frame.enemies) {
            const def = this.defs.enemies.get(enemy.typeId);
            if (!def || def.grade === 'normal') continue;
            const isBoss = def.grade === 'boss';
            const fierce = isBoss && (enemy.hp <= enemy.maxHp * .5 || enemy.action === 'aim');
            const pulse = .5 + .5 * Math.sin(frame.time * (fierce ? 12 : 6));
            this.drawEdgeMarker(
                enemy.x, enemy.y,
                isBoss ? 15 : 11,
                isBoss ? (fierce ? '#ff2e4d' : '#ff4d6d') : def.color,
                isBoss ? '#ffd166' : '#ffe9b8',
                pulse, isBoss ? 6.5 : 5, isBoss ? 2.4 : 1.8,
            );
        }
        for (const drop of frame.drops) {
            if (drop.kind !== 'goldBox') continue;
            const pulse = .5 + .5 * Math.sin(frame.time * 5 + drop.id);
            this.drawEdgeMarker(drop.x, drop.y, 9, '#ffd166', '#fff5cc', pulse, 4.2, 1.5);
        }
        if (!hasBoss && frame.arenaEvents) {
            for (const ev of frame.arenaEvents) {
                const pulse = .5 + .5 * Math.sin(frame.time * 5 + ev.id);
                this.drawEdgeMarker(
                    ev.x, ev.y, 8.5,
                    ev.kind === 'fruitCoins' ? '#ffd166' : '#5ee8c8',
                    '#ffffff', pulse, 4.0, 1.4,
                );
            }
        }
    }

    private drawEdgeMarker(
        targetX: number, targetY: number, r: number,
        fillHex: string, rimHex: string, pulse: number, wing: number, rimWidth: number,
    ): void {
        const halfW = this.viewWidth * 0.5;
        const halfH = this.viewHeight * 0.5;
        const dx = targetX - this.cameraX;
        const dy = targetY - this.cameraY;
        if (dx > -halfW + 18 && dx < halfW - 18 && dy > -halfH + 36 && dy < halfH - 135) return;

        const rx = Math.max(60, halfW - 40);
        const ryTop = Math.max(60, halfH - Math.min(228, this.viewHeight * 0.21));
        const ryBot = Math.max(60, halfH - 96);
        const s = Math.min(
            dx !== 0 ? rx / Math.abs(dx) : Infinity,
            dy > 0 ? ryTop / dy : dy < 0 ? ryBot / -dy : Infinity,
        );
        const ix = this.cameraX + dx * s;
        const iy = this.cameraY + dy * s;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const nx = dx / dist, ny = dy / dist;
        const g = this.dangerOverlay;

        g.fillColor = color('#071018dd');
        g.circle(ix, iy, r + 3);
        g.fill();
        g.fillColor = colorAlpha(fillHex, .82 + pulse * .18);
        g.moveTo(ix, iy + r);
        g.lineTo(ix + r * .82, iy);
        g.lineTo(ix, iy - r);
        g.lineTo(ix - r * .82, iy);
        g.close();
        g.fill();
        g.strokeColor = colorAlpha(rimHex, .75 + pulse * .25);
        g.lineWidth = rimWidth;
        g.circle(ix, iy, r + 1.5);
        g.stroke();

        const tipDist = r + 10 + pulse * 3;
        const baseDist = r + 2 + pulse * 3;
        g.fillColor = colorAlpha(rimHex, .85 + pulse * .15);
        g.moveTo(ix + nx * tipDist, iy + ny * tipDist);
        g.lineTo(ix + nx * baseDist - ny * wing, iy + ny * baseDist + nx * wing);
        g.lineTo(ix + nx * baseDist + ny * wing, iy + ny * baseDist - nx * wing);
        g.close();
        g.fill();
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
            const alphaRatio = clamp(text.left / (meta.maxLeft * 0.35), 0, 1);
            word.label.color = colorAlpha(meta.critical ? '#ffd866' : '#f5f2ea', alphaRatio);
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
        if (picture.sprite.spriteFrame !== skin) picture.sprite.spriteFrame = skin;
        picture.transform.setContentSize(w, h);
        if (flash) {
            if (!picture.flash) {
                picture.flash = this.createFlash(picture.node);
                picture.flashTransform = picture.flash.node.getComponent(UITransform)!;
            }
            picture.flash.node.active = true;
            if (picture.flash.spriteFrame !== skin) picture.flash.spriteFrame = skin;
            picture.flashTransform!.setContentSize(w, h);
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
