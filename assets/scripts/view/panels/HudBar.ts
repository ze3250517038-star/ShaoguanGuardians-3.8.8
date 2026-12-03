import { Graphics, Label, Node, Sprite } from 'cc';
import { buildStats, clamp, xpThreshold } from '../../core/Rules';
import type { Config, ViewFrame } from '../../core/Types';
import type { SkinBank } from '../SkinBank';
import { button, color, fitSprite, layer, palette, spriteIcon, textAt } from '../UI';

export class HudBar {
    readonly node: Node;
    private readonly vignette: Graphics;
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
    private readonly meters: Graphics;
    private screenW = 720;
    private screenH = 1280;
    private vignetteY = -630;
    private smoothHp = 1;
    private hurtFlash = 0;
    private lastHeroId = '';

    constructor(
        parent: Node,
        private readonly config: Config,
        private readonly playerId: string,
        private readonly skins: SkinBank,
        onPause: () => void,
    ) {
        this.node = layer(parent, 'HUD');
        this.vignette = layer(this.node, '受击红边').addComponent(Graphics);

        const bar = layer(this.node, '状态条', 686, 114, 0, -58);
        const bg = bar.addComponent(Graphics);
        bg.fillColor = color('#07111a77');
        bg.roundRect(-343, -61, 686, 114, 18);
        bg.fill();
        bg.fillColor = color('#0c1b28cc');
        bg.roundRect(-343, -57, 686, 114, 18);
        bg.fill();
        bg.strokeColor = color('#ffffff22');
        bg.lineWidth = 1.5;
        bg.moveTo(-328, 55);
        bg.lineTo(328, 55);
        bg.stroke();
        bg.strokeColor = color('#4e7e94a8');
        bg.lineWidth = 2;
        bg.roundRect(-343, -57, 686, 114, 18);
        bg.stroke();

        const portraitBox = layer(bar, '头像框', 58, 58, -300, 14).addComponent(Graphics);
        portraitBox.fillColor = color('#122636');
        portraitBox.roundRect(-29, -29, 58, 58, 12);
        portraitBox.fill();
        portraitBox.strokeColor = color('#5ee8c888');
        portraitBox.lineWidth = 1.8;
        portraitBox.roundRect(-29, -29, 58, 58, 12);
        portraitBox.stroke();

        this.heroIcon = spriteIcon(bar, '主角头像', undefined, -300, 14, 48, 48, 'contain');
        this.levelBadge = textAt(bar, 'Lv.1', -300, -14, 14, palette.gold, 64, 20, true);

        this.meters = layer(bar, '生命和经验').addComponent(Graphics);
        this.health = textAt(bar, '', -118, 25, 14, palette.ink, 272, 22, true);
        this.exp = textAt(bar, '', -118, -8, 13, '#dec8ff', 272, 20, true);

        this.caption = textAt(bar, '', 126, 32, 17, palette.muted, 176, 26);
        this.timer = textAt(bar, '', 126, 4, 24, palette.ink, 176, 32, true);

        button(bar, '暂停', 274, 16, 102, 46, onPause, '#223d4e', palette.ink, 20, '#4e7c92');

        this.coinVal = textAt(bar, '', -234, -39, 16, palette.gold, 152, 24);
        this.bagVal = textAt(bar, '', -78, -39, 16, palette.mint, 152, 24);
        this.weaponVal = textAt(bar, '', 80, -39, 16, palette.blue, 152, 24);
        this.killVal = textAt(bar, '', 242, -39, 16, palette.coral, 152, 24);
    }

    fit(width: number, height: number, safeTop: number): void {
        this.screenW = width;
        this.screenH = height;
        const topY = height / 2 - safeTop - 10;
        this.node.setPosition(0, topY, 0);
        this.vignetteY = -topY;
        this.drawVignette();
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

        this.levelBadge.string = 'Lv.' + local.level;
        this.caption.string = '第 ' + frame.wave + ' / ' + this.config.waves.length + ' 波';
        this.timer.string = secs + ' 秒';
        if (secs <= 10) {
            const pulse = Math.sin(frame.time * 10) > 0;
            this.timer.color = color(pulse ? palette.coral : palette.gold);
        } else {
            this.timer.color = color(palette.ink);
        }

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
        this.capsule(-257, 16, 278, 18, this.smoothHp, hpHex);
        this.capsule(-257, -14, 278, 9, local.xp / Math.max(threshold, 1), '#b48eff');

        if (local.hurtTime > 0.28) this.hurtFlash = Math.max(this.hurtFlash, 0.72);
        else this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.4);
        this.drawVignette();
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

    private drawVignette(): void {
        const g = this.vignette;
        g.clear();
        if (this.hurtFlash <= 0.02) return;
        const alpha = Math.round(clamp(this.hurtFlash, 0, 1) * 115).toString(16).padStart(2, '0');
        g.fillColor = color('#ff3858' + alpha);
        const hw = this.screenW / 2, hh = this.screenH / 2, cy = this.vignetteY;
        const band = 32;
        g.rect(-hw, cy + hh - band, this.screenW, band);
        g.rect(-hw, cy - hh, this.screenW, band);
        g.rect(-hw, cy - hh + band, band, this.screenH - band * 2);
        g.rect(hw - band, cy - hh + band, band, this.screenH - band * 2);
        g.fill();
    }
}
