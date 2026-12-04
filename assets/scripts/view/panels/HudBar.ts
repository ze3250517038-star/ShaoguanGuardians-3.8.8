import { Button, Graphics, Label, Node, Sprite } from 'cc';
import { buildStats, clamp, configIndex, xpThreshold } from '../../core/Rules';
import type { Config, ViewFrame } from '../../core/Types';
import type { SkinBank } from '../SkinBank';
import { JuiceSettings } from '../JuiceSettings';
import { button, color, colorAlpha, fitSprite, layer, palette, plate, setOutline, spriteIcon, textAt } from '../UI';
import type { Control } from '../UI';

const vignetteBands = [
    { band: 28, alpha: 115 },
    { band: 58, alpha: 68 },
    { band: 96, alpha: 36 },
    { band: 132, alpha: 14 },
] as const;

export class HudBar {
    readonly node: Node;
    private readonly vignette: Graphics;
    private readonly flashLayer: Graphics;
    private readonly heroIcon: Sprite;
    private readonly levelBadge: Label;
    private readonly health: Label;
    private readonly exp: Label;
    private readonly caption: Label;
    private readonly timer: Label;
    private readonly coinVal: Label;
    private readonly bagVal: Label;
    private readonly weaponVal: Label;
    private readonly killVal: Label;
    private readonly firstWaveHint: Label;
    private readonly meters: Graphics;
    private readonly skill: Control;
    private readonly skillSub: Label;
    private readonly skillRing: Graphics;
    private readonly combo: Label;
    private readonly bossPlate: Node;
    private readonly bossFill: Graphics;
    private readonly bossName: Label;
    private readonly bossHp: Label;
    private readonly bossPhase: Label;
    private readonly bannerNode: Node;
    private readonly bannerTitle: Label;
    private readonly bannerSub: Label;
    private readonly danger: Label;
    private readonly coinPop: Label;
    private readonly defs: ReturnType<typeof configIndex>;
    private screenW = 720;
    private screenH = 1280;
    private vignetteY = -630;
    private bannerBaseY = -274;
    private skillBaseY = -980;
    private skillX = 278;
    private smoothHp = 1;
    private hurtFlash = 0;
    private flashLife = 0;
    private flashMax = .3;
    private flashStrength = 0;
    private flashInk = '#ffffff';
    private bannerTimer = 0;
    private bannerMax = 1.25;
    private bannerPriority = 0;
    private bannerInk = palette.gold;
    private comboCount = 0;
    private comboTimer = 0;
    private comboPop = 0;
    private coinTimer = 0;
    private lastCoins = 0;
    private lastLevel = 1;
    private lastWave = 0;
    private lastBossId = 0;
    private lastBossRatio = 1;
    private lastHurtCount = 0;
    private lastHits = -1;
    private lastHeroId = '';

    constructor(
        parent: Node,
        private readonly config: Config,
        private readonly playerId: string,
        private readonly skins: SkinBank,
        onPause: () => void,
        onSkill: () => void,
    ) {
        this.defs = configIndex(config);
        this.node = layer(parent, 'HUD');
        this.flashLayer = layer(this.node, '全屏闪光').addComponent(Graphics);
        this.flashLayer.node.setSiblingIndex(0);
        this.vignette = layer(this.node, '受击红边').addComponent(Graphics);

        const bar = layer(this.node, '状态条', 686, 126, 0, -64);
        const bg = bar.addComponent(Graphics);
        bg.fillColor = color('#07111a77');
        bg.roundRect(-343, -69, 686, 126, 18);
        bg.fill();
        bg.fillColor = color('#0c1b28cc');
        bg.roundRect(-343, -63, 686, 126, 18);
        bg.fill();
        bg.strokeColor = color('#ffffff22');
        bg.lineWidth = 1.5;
        bg.moveTo(-328, 61);
        bg.lineTo(328, 61);
        bg.stroke();
        bg.strokeColor = color('#4e7e94a8');
        bg.lineWidth = 2;
        bg.roundRect(-343, -63, 686, 126, 18);
        bg.stroke();

        const portraitBox = layer(bar, '头像框', 58, 58, -300, 18).addComponent(Graphics);
        portraitBox.fillColor = color('#122636');
        portraitBox.roundRect(-29, -29, 58, 58, 12);
        portraitBox.fill();
        portraitBox.strokeColor = color('#5ee8c888');
        portraitBox.lineWidth = 1.8;
        portraitBox.roundRect(-29, -29, 58, 58, 12);
        portraitBox.stroke();

        this.heroIcon = spriteIcon(bar, '主角头像', undefined, -300, 18, 48, 48, 'contain');
        this.levelBadge = textAt(bar, 'Lv.1', -300, -18, 14, palette.gold, 64, 20, true);

        this.meters = layer(bar, '生命和经验').addComponent(Graphics);
        this.health = textAt(bar, '', -111, 31, 13, palette.ink, 266, 22, true);
        this.health.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.exp = textAt(bar, '', -111, 4, 12, '#dec8ff', 266, 18);
        this.exp.horizontalAlign = Label.HorizontalAlign.LEFT;

        this.caption = textAt(bar, '', 130, 38, 17, palette.muted, 176, 26);
        this.timer = textAt(bar, '', 130, 10, 24, palette.ink, 176, 32, true);

        button(bar, '暂停', 274, 16, 102, 50, onPause, '#223d4e', palette.ink, 20, '#4e7c92');

        this.coinVal = textAt(bar, '', -234, -46, 16, palette.gold, 152, 24);
        this.bagVal = textAt(bar, '', -78, -46, 16, palette.mint, 152, 24);
        this.weaponVal = textAt(bar, '', 80, -46, 16, palette.blue, 152, 24);
        this.killVal = textAt(bar, '', 242, -46, 16, palette.coral, 152, 24);
        this.coinPop = textAt(bar, '', -230, -64, 17, palette.gold, 150, 26, true);
        this.coinPop.node.active = false;

        // Boss 血条：固定在状态条下方，阶段刻度在 50%。
        this.bossPlate = plate(this.node, 'Boss 血条', 0, -190, 574, 58, '#170f18', '#ff6b8b88', 12);
        this.bossFill = layer(this.bossPlate, 'Boss 血量', 548, 20, 0, -10).addComponent(Graphics);
        this.bossName = textAt(this.bossPlate, '', -134, 13, 18, palette.gold, 280, 26, true);
        this.bossName.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.bossHp = textAt(this.bossPlate, '', 210, 13, 14, palette.ink, 124, 24);
        this.bossHp.horizontalAlign = Label.HorizontalAlign.RIGHT;
        this.bossPhase = textAt(this.bossPlate, '', 84, 13, 14, palette.red, 80, 22, true);
        this.bossPlate.active = false;

        this.combo = textAt(this.node, '', 0, -346, 22, palette.gold, 300, 34, true);
        this.combo.node.active = false;

        this.bannerNode = layer(this.node, '波次横幅', 540, 82, 0, this.bannerBaseY);
        const bannerBg = layer(this.bannerNode, '横幅底', 540, 76, 0, 0).addComponent(Graphics);
        bannerBg.fillColor = color('#050d16d9');
        bannerBg.roundRect(-270, -38, 540, 76, 14);
        bannerBg.fill();
        bannerBg.strokeColor = color('#ffd16644');
        bannerBg.lineWidth = 1.6;
        bannerBg.roundRect(-270, -38, 540, 76, 14);
        bannerBg.stroke();
        bannerBg.fillColor = color('#5ee8c824');
        bannerBg.roundRect(-220, 32, 440, 2, 1);
        bannerBg.fill();
        const bannerGlow = layer(this.bannerNode, '横幅光带', 360, 2, 0, -32).addComponent(Graphics);
        bannerGlow.fillColor = color('#5ee8c866');
        bannerGlow.roundRect(-180, -1, 360, 2, 1);
        bannerGlow.fill();
        this.bannerTitle = textAt(this.bannerNode, '', 0, 14, 32, palette.ink, 520, 44, true, true);
        this.bannerSub = textAt(this.bannerNode, '', 0, -19, 17, '#cfe6df', 520, 24, false, true);
        setOutline(this.bannerSub, 2, '#071018');
        this.bannerNode.active = false;

        this.danger = textAt(this.node, '生命垂危 · 拉开距离', 0, -388, 19, palette.red, 420, 30, true, true);
        this.danger.node.active = false;

        this.skillRing = layer(this.node, '绝技充能', 106, 106, this.skillX, this.skillBaseY).addComponent(Graphics);
        this.skill = (() => {
            const c = button(this.node, '', this.skillX, this.skillBaseY, 96, 96, onSkill, '#143b3d', palette.ink, 20, '#5ee8c8') as Node;
            const mainLabel = c.getComponentInChildren(Label)!;
            mainLabel.node.setPosition(0, 8, 0);
            let skillSurface = '';
            const controlLike = {
                node: c,
                set: (title: string, interactable = true, fill = '#143b3d', ink = palette.ink, stroke?: string) => {
                    const key = fill + '|' + (stroke ?? '') + '|' + (interactable ? '1' : '0');
                    if (key !== skillSurface) {
                        skillSurface = key;
                        const g = c.getComponent(Graphics)!;
                        g.clear();
                        g.fillColor = color('#050a1066');
                        g.roundRect(-48, -52, 96, 96, 48);
                        g.fill();
                        g.fillColor = color(interactable ? fill : '#1d2b34');
                        g.roundRect(-48, -48, 96, 96, 48);
                        g.fill();
                        g.strokeColor = color(interactable ? (stroke ?? '#5ee8c8') : '#3a4b56');
                        g.lineWidth = interactable ? 2.4 : 1.5;
                        g.circle(0, 0, 45);
                        g.stroke();
                    }
                    mainLabel.string = title;
                    mainLabel.color = color(interactable ? ink : '#71838e');
                    const btn = c.getComponent(Button);
                    if (btn) btn.interactable = interactable;
                },
            } as Control;
            return controlLike;
        })();
        this.skillSub = textAt(this.skill.node, '就绪', 0, -20, 12, palette.gold, 80, 18, true, true);

        const help = plate(this.node, '首波操作提示', 0, -1100, 608, 48, '#07131ade', '#9ce9d288', 14);
        this.firstWaveHint = textAt(help, '拖动下半屏或按键移动 · 自动开火 · 点右下「韶音」放绝技', 0, 0, 16, palette.ink, 584, 40, false, true);
        help.active = false;
    }

    resetRun(): void {
        this.smoothHp = 1;
        this.hurtFlash = 0;
        this.flashLife = 0;
        this.bannerTimer = 0;
        this.bannerPriority = 0;
        this.comboCount = 0;
        this.comboTimer = 0;
        this.comboPop = 0;
        this.coinTimer = 0;
        this.lastCoins = 0;
        this.lastLevel = 1;
        this.lastWave = 0;
        this.lastBossId = 0;
        this.lastBossRatio = 1;
        this.lastHurtCount = 0;
        this.lastHits = -1;
        this.lastHeroId = '';
        this.bossPlate.active = false;
        this.combo.node.active = false;
        this.bannerNode.active = false;
        this.danger.node.active = false;
        this.coinPop.node.active = false;
        this.drawVignette(1, 0);
        this.drawFlash(0);
    }

    fit(width: number, height: number, safeTop: number): void {
        this.screenW = width;
        this.screenH = height;
        const topY = height / 2 - safeTop - 10;
        this.node.setPosition(0, topY, 0);
        this.vignetteY = -topY;
        this.skillX = Math.min(278, Math.max(160, width / 2 - 72));
        this.skillBaseY = -topY - height / 2 + 178;
        this.bannerBaseY = -274;
        this.skill.node.setPosition(this.skillX, this.skillBaseY);
        this.skillRing.node.setPosition(this.skillX, this.skillBaseY);
        this.bannerNode.setPosition(0, this.bannerBaseY);
        this.firstWaveHint.node.parent!.setPosition(0, -topY - height / 2 + 78, 0);
        this.drawVignette(1, 0);
        this.drawFlash(0);
    }

    render(frame: ViewFrame, dt = 0.05): void {
        let local: ViewFrame['players'][number] | undefined;
        for (const player of frame.players) if (player.playerId === this.playerId) { local = player; break; }
        if (!local) return;

        if (this.lastHeroId !== local.characterId) {
            this.lastHeroId = local.characterId;
            fitSprite(this.heroIcon, this.skins.get('player_' + local.characterId), 48, 48, 'contain');
        }

        const max = buildStats(this.config, local, frame.left).maxHp;
        const targetHp = clamp(local.hp / Math.max(max, 1), 0, 1);
        this.smoothHp += (targetHp - this.smoothHp) * Math.min(1, dt * 10);
        const threshold = xpThreshold(local.level);
        const secs = Math.ceil(frame.left);
        const waveData = this.config.waves[frame.wave - 1];
        const boss = this.findBoss(frame);

        this.firstWaveHint.node.parent!.active = frame.wave === 1 && frame.time < 3.6;
        this.levelBadge.string = 'Lv.' + local.level;
        this.caption.string = '第 ' + frame.wave + ' / ' + this.config.waves.length + ' 波';
        this.timer.string = secs + ' 秒';
        this.timer.color = color(secs <= 3 ? palette.coral : secs <= 10 ? palette.gold : palette.ink);

        this.health.string = '生命 ' + Math.ceil(local.hp) + ' / ' + Math.round(max);
        this.exp.string = '经验 ' + local.xp + ' / ' + threshold;
        this.coinVal.string = '灵气 ' + local.coins;
        this.bagVal.string = '保温袋 ' + frame.bag;
        this.weaponVal.string = '武器 ' + local.weapons.length + '/' + this.config.rules.maxWeapons;
        this.killVal.string = '击败 ' + local.kills;

        this.meters.clear();
        const hpHex = targetHp < 0.25
            ? (Math.sin(frame.time * 14) > 0 ? '#ff4d6d' : '#ff8a9e')
            : targetHp < 0.45 ? '#ffc15e' : palette.mint;
        this.capsule(-252, 20, 282, 22, this.smoothHp, hpHex);
        this.capsule(-252, -16, 282, 7, local.xp / Math.max(threshold, 1), '#b48eff');
        if (waveData) {
            const remaining = clamp(frame.left / Math.max(waveData.duration, 1), 0, 1);
            this.capsule(44, -16, 172, 6, 1 - remaining, '#64c8ff');
        }

        if (local.hurtTime > 0.28) this.hurtFlash = Math.max(this.hurtFlash, 0.72);
        else this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.4);
        this.drawVignette(targetHp, frame.time);

        this.renderCombo(frame, local, dt);
        this.renderBoss(frame, boss, dt);
        this.renderBanner(frame, dt);
        this.renderSkill(frame, local);
        this.renderCoin(local, dt);
        this.renderDanger(targetHp, local, frame.time);

        if (this.lastLevel > 0 && local.level > this.lastLevel) {
            this.banner('升级！', 'Lv.' + local.level + ' · 新强化可选', '#b48eff');
            this.flash('#b48eff', .28);
        }
        this.lastLevel = local.level;
        this.lastHurtCount = local.hurtCount;
        this.lastHits = frame.feedback.hit;
        this.lastCoins = local.coins;
        this.drawFlash(dt);
    }

    /** 大事件由 GameEntry 调用，避免 HUD 猜不到战斗层之外的时机。priority 高的事件不会被低事件顶掉。 */
    banner(title: string, sub: string, ink = palette.gold, priority = 2): void {
        if (priority < this.bannerPriority && this.bannerTimer > 0) return;
        this.bannerPriority = priority;
        this.bannerInk = ink;
        this.bannerTitle.string = title;
        this.bannerTitle.color = color(ink);
        this.bannerSub.string = sub;
        this.bannerSub.color = color(priority >= 3 ? '#ffe9b8' : '#cfe6df');
        this.bannerMax = priority >= 3 ? 1.55 : 1.15;
        this.bannerTimer = this.bannerMax;
        this.bannerNode.active = true;
        this.bannerNode.setScale(.86, .86, 1);
    }

    flash(hex: string, strength = .42): void {
        if (!JuiceSettings.flash) return;
        this.flashInk = hex;
        this.flashStrength = strength;
        this.flashMax = .32;
        this.flashLife = this.flashMax;
    }

    private findBoss(frame: ViewFrame): ViewFrame['enemies'][number] | undefined {
        for (const enemy of frame.enemies) {
            const def = this.defs.enemies.get(enemy.typeId);
            if (def?.grade === 'boss') return enemy;
        }
        return undefined;
    }

    private renderCombo(frame: ViewFrame, local: ViewFrame['players'][number], dt: number): void {
        const prevHits = this.lastHits >= 0 ? this.lastHits : frame.feedback.hit;
        const hitDelta = Math.max(0, frame.feedback.hit - prevHits);
        if (hitDelta > 0) {
            this.comboCount += hitDelta;
            this.comboTimer = 2.1;
            this.comboPop = 1;
        }
        if (local.hurtCount > this.lastHurtCount) {
            this.comboCount = 0;
            this.comboTimer = 0;
        }
        this.comboTimer = Math.max(0, this.comboTimer - dt);
        if (this.comboTimer <= 0) this.comboCount = 0;
        this.comboPop = Math.max(0, this.comboPop - dt * 5);
        this.combo.node.active = this.comboCount >= 3;
        if (!this.combo.node.active) return;
        const tier = this.comboCount >= 30 ? '#ff6b8b' : this.comboCount >= 15 ? '#ffd166' : '#9dffdf';
        this.combo.string = this.comboCount + ' 连击';
        this.combo.color = color(tier);
        const pop = 1 + this.comboPop * .22 + Math.min(.18, this.comboCount * .004);
        this.combo.node.setScale(pop, pop, 1);
        this.combo.node.angle = Math.sin(frame.time * 9) * this.comboPop * 2;
    }

    private renderBoss(frame: ViewFrame, boss: ViewFrame['enemies'][number] | undefined, dt: number): void {
        if (!boss) {
            if (this.lastBossId) {
                this.lastBossId = 0;
                this.bossPlate.active = false;
            }
            return;
        }
        const def = this.defs.enemies.get(boss.typeId);
        if (!def) return;
        const ratio = clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1);
        this.bossPlate.active = true;
        this.bossName.string = def.name;
        this.bossHp.string = Math.ceil(boss.hp) + ' / ' + Math.ceil(boss.maxHp);
        this.bossPhase.string = ratio <= .5 ? '狂暴' : '';
        this.bossPhase.color = color(ratio <= .5 ? palette.red : palette.muted);
        const g = this.bossFill;
        g.clear();
        g.fillColor = color('#28131b');
        g.roundRect(-274, -10, 548, 14, 7);
        g.fill();
        if (ratio > .005) {
            g.fillColor = color(ratio <= .5 ? '#ff4d6d' : '#ff8f6b');
            g.roundRect(-274, -10, 548 * ratio, 14, 7);
            g.fill();
            g.fillColor = color('#ffffff44');
            g.roundRect(-270, -4, Math.max(2, 548 * ratio - 8), 4, 2);
            g.fill();
        }
        g.fillColor = color('#ffffffaa');
        g.rect(-2, -10, 3, 14);
        g.fill();
        if (this.lastBossId !== boss.id) {
            this.lastBossId = boss.id;
            this.lastBossRatio = ratio;
            this.banner('BOSS 来袭', def.name + ' · 注意红圈预警', palette.red, 4);
            this.flash('#ff4d6d', .32);
        } else if (this.lastBossRatio > .5 && ratio <= .5) {
            this.banner('狂暴阶段', def.name + ' · 攻击频率提升', '#ff8f6b', 4);
            this.flash('#ff4d6d', .45);
        }
        this.lastBossRatio = ratio;
    }

    private renderBanner(frame: ViewFrame, dt: number): void {
        if (this.lastWave !== frame.wave) {
            this.lastWave = frame.wave;
            const data = this.config.waves[frame.wave - 1];
            const boss = data?.specials.includes('$boss');
            const elite = !!data?.specials.length && !boss;
            this.banner('第 ' + frame.wave + ' 波', boss ? '最终波 · 撑住 60 秒或击破 Boss' : elite ? '精英来袭 · 优先清理小怪' : '守住夜市 · 别被围住', boss ? palette.red : palette.gold, boss ? 4 : 1);
        }
        if (this.bannerTimer <= 0) {
            this.bannerNode.active = false;
            this.bannerPriority = 0;
            return;
        }
        this.bannerTimer = Math.max(0, this.bannerTimer - dt);
        this.bannerNode.active = true;
        const t = 1 - this.bannerTimer / Math.max(0.2, this.bannerMax);
        const pop = t < .12 ? .86 + (t / .12) * .14 : 1;
        this.bannerNode.setScale(pop, pop, 1);
        const alpha = this.bannerTimer < .35 ? this.bannerTimer / .35 : 1;
        this.bannerTitle.color = colorAlpha(this.bannerInk, alpha);
    }

    private renderSkill(frame: ViewFrame, local: ViewFrame['players'][number]): void {
        const ready = local.ult >= 100;
        const buff = local.ultBuff > 0;
        const label = buff ? '镇魂 ' + Math.ceil(local.ultBuff) + 's' : ready ? '就绪' : Math.floor(local.ult) + '%';
        this.skill.set('韶音', ready || buff, buff ? '#5a3b16' : ready ? '#1d5148' : '#172c33',
            buff ? '#ffe9a6' : ready ? '#eafff9' : '#9fb8bf', buff ? '#ffd166' : ready ? '#5ee8c8' : '#3f5f68');
        this.skillSub.string = label;
        this.skillSub.color = color(buff ? '#ffd166' : ready ? '#9effe8' : '#7f9aa3');
        const g = this.skillRing;
        g.clear();
        g.strokeColor = color('#07101888');
        g.lineWidth = 6;
        g.circle(0, 0, 44);
        g.stroke();
        const ratio = clamp(local.ult / 100, 0, 1);
        g.strokeColor = color(ratio >= 1 ? '#ffd166' : '#5ee8c8aa');
        g.lineWidth = 3.2;
        g.arc(0, 0, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
        g.stroke();
        if (ratio >= 1) {
            const pulse = .5 + .5 * Math.sin(frame.time * 5);
            g.strokeColor = colorAlpha('#ffd166', (55 + pulse * 55) / 255);
            g.lineWidth = 2;
            g.circle(0, 0, 49 + pulse * 3);
            g.stroke();
        }
    }

    private renderCoin(local: ViewFrame['players'][number], dt: number): void {
        const delta = local.coins - this.lastCoins;
        if (delta > 0) {
            this.coinPop.string = '+' + delta;
            this.coinPop.node.active = true;
            this.coinTimer = .55;
        }
        if (this.coinTimer <= 0) {
            this.coinPop.node.active = false;
            return;
        }
        this.coinTimer = Math.max(0, this.coinTimer - dt);
        const t = 1 - this.coinTimer / .55;
        this.coinPop.node.setPosition(-230, -64 + t * 18, 0);
        this.coinPop.color = colorAlpha('#ffd166', 1 - t);
    }

    private renderDanger(hp: number, local: ViewFrame['players'][number], time: number): void {
        const danger = hp < .28 && local.alive;
        this.danger.node.active = danger;
        if (danger) {
            this.danger.string = hp < .16 ? '濒死 · 立刻拉开距离' : '生命垂危 · 找治疗或撤离';
            this.danger.color = color(Math.sin(time * 10) > 0 ? palette.red : '#ffd166');
        }
    }

    private capsule(x: number, y: number, width: number, height: number, ratio: number, ink: string): void {
        const g = this.meters;
        const r = height / 2;
        g.fillColor = color('#162a39');
        g.roundRect(x, y, width, height, r);
        g.fill();
        const filled = width * clamp(ratio, 0, 1);
        if (filled > 1) {
            const drawW = Math.max(height, filled);
            g.fillColor = color(ink);
            g.roundRect(x, y, Math.min(width, drawW), height, r);
            g.fill();
            g.fillColor = color('#ffffff36');
            g.roundRect(x + 3, y + height * 0.56, Math.max(2, Math.min(width, drawW) - 6), Math.max(2, height * 0.24), 2);
            g.fill();
        }
    }

    private drawVignette(hp: number, time: number): void {
        const g = this.vignette;
        g.clear();
        const low = hp < .28 ? (.26 + .12 * (0.5 + 0.5 * Math.sin(time * 8))) : 0;
        const intensity = Math.max(this.hurtFlash, low);
        if (intensity <= 0.02) return;
        const hw = this.screenW / 2, hh = this.screenH / 2, cy = this.vignetteY;
        // 多层递减透明度，避免硬红边。
        for (const layer of vignetteBands) {
            const band = layer.band;
            g.fillColor = colorAlpha('#ff3858', clamp(intensity, 0, 1) * layer.alpha / 255);
            g.rect(-hw, cy + hh - band, this.screenW, band);
            g.rect(-hw, cy - hh, this.screenW, band);
            g.rect(-hw, cy - hh + band, band, this.screenH - band * 2);
            g.rect(hw - band, cy - hh + band, band, this.screenH - band * 2);
            g.fill();
        }
    }

    private drawFlash(dt: number): void {
        const g = this.flashLayer;
        g.clear();
        if (this.flashLife <= 0) return;
        this.flashLife = Math.max(0, this.flashLife - dt);
        const t = this.flashLife / Math.max(.001, this.flashMax);
        g.fillColor = colorAlpha(this.flashInk, clamp(t, 0, 1) * this.flashStrength);
        g.rect(-this.screenW / 2, this.vignetteY - this.screenH / 2, this.screenW, this.screenH);
        g.fill();
    }
}
