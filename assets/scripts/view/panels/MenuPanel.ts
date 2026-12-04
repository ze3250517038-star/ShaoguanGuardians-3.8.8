import { Button, Graphics, Label, Node } from 'cc';
import { canUseArena, canUseCharacter, configIndex } from '../../core/Rules';
import type { Config, SaveData, Trait } from '../../core/Types';
import type { SkinBank } from '../SkinBank';
import { button, clippedSpriteIcon, color, fitSprite, layer, palette, panelTitle, plate, spriteIcon, textAt } from '../UI';

export interface Selection { characterId: string; arenaId: string; }
const descriptions: Record<Trait, string> = {
    deadline: '初始气运 +15\n波末 10 秒移速与攻速 +40%',
    opera: '非遗武器暴击率 +15%\n每 12 次暴击触发全屏音波震场',
    rebound: '最大生命与身法收益 +30%\n受击或闪避时触发反震冲击',
};

function makeCardButton(parent: Node, x: number, y: number, w: number, h: number, onClick: () => void): Node {
    const n = layer(parent, 'Card button', w, h, x, y);
    n.addComponent(Graphics);
    const btn = n.addComponent(Button);
    btn.target = n;
    btn.transition = Button.Transition.SCALE;
    btn.zoomScale = 0.95;
    btn.duration = 0.08;
    n.on(Button.EventType.CLICK, onClick);
    return n;
}

export class MenuPanel {
    constructor(
        root: Node,
        cfg: Config,
        save: SaveData,
        selection: Selection,
        skins: SkinBank,
        onStart: () => void,
        onCodex: () => void,
        onArenaBackdrop?: (arenaId: string) => void,
        resumeInfo?: { label: string; onResume: () => void },
    ) {
        const index = configIndex(cfg);
        panelTitle(root, '韶关守卫者', '单人守护  ·  十二波夜市挑战');

        const card = plate(root, '角色展示卡', 0, 232, 650, 256, palette.card, palette.border, 18);
        const pedestal = layer(card, '角色底座', 190, 190, -196, 0).addComponent(Graphics);
        pedestal.fillColor = color('#5ee8c818');
        pedestal.circle(0, 0, 90);
        pedestal.fill();
        pedestal.fillColor = color('#0d1c28');
        pedestal.circle(0, 0, 80);
        pedestal.fill();
        pedestal.strokeColor = color('#5ee8c866');
        pedestal.lineWidth = 2.5;
        pedestal.circle(0, 0, 80);
        pedestal.stroke();

        const heroPortrait = spriteIcon(card, '主角立绘', undefined, -196, 0, 162, 162, 'contain');
        const name = textAt(card, '', 110, 70, 34, palette.ink, 360, 50, true);
        name.horizontalAlign = Label.HorizontalAlign.LEFT;

        const weaponPill = plate(card, '初始武器栏', 110, 12, 360, 56, '#132838', '#356070', 12);
        const weaponIcon = spriteIcon(weaponPill, '初始武器图标', undefined, -142, 0, 42, 42, 'contain');
        const weaponLabel = textAt(weaponPill, '', 26, 0, 20, palette.mint, 276, 36);
        weaponLabel.horizontalAlign = Label.HorizontalAlign.LEFT;

        const trait = textAt(card, '', 110, -62, 19, palette.muted, 360, 76);
        trait.horizontalAlign = Label.HorizontalAlign.LEFT;
        trait.enableWrapText = true;

        const notice = textAt(root, '拖动屏幕下半区移动，武器会自动开火', 0, resumeInfo ? -414 : -402, 19, palette.muted);

        const heroCards = cfg.characters.map((hero, i) => {
            const node = makeCardButton(root, (i - (cfg.characters.length - 1) / 2) * 218, 48, 206, 80, () => {
                if (canUseCharacter(cfg, save, hero.id)) {
                    selection.characterId = hero.id;
                    notice.string = '已选守护者：' + hero.name;
                    render();
                } else {
                    const need = Math.ceil(cfg.codex.length * hero.unlockRatio) - save.lit.length;
                    notice.string = '还需点亮 ' + need + ' 项风物图鉴解锁';
                }
            });
            const thumb = spriteIcon(node, '头像', skins.get('player_' + hero.id), -64, 0, 50, 50, 'contain');
            const label = textAt(node, '', 26, 0, 19, palette.ink, 120, 62);
            label.enableWrapText = true;
            return { node, g: node.getComponent(Graphics)!, thumb, label };
        });

        textAt(root, '选择守护场地', 0, -12, 19, palette.muted);

        const arenaCards = cfg.arenas.map((arena, i) => {
            const node = makeCardButton(root, (i - (cfg.arenas.length - 1) / 2) * 326, -78, 314, 92, () => {
                if (canUseArena(cfg, save, arena.id)) {
                    selection.arenaId = arena.id;
                    notice.string = '已选场地：' + arena.name;
                    onArenaBackdrop?.(arena.id);
                    render();
                } else {
                    notice.string = '通关「百年东街霓虹夜市」后解锁丹霞赤壁';
                }
            });
            const preview = clippedSpriteIcon(node, '场地预览', skins.get('arena_' + arena.id), 0, 0, 306, 84, 'cover', 14);
            const scrim = layer(node, '遮罩', 314, 92).addComponent(Graphics);
            const title = textAt(node, arena.name, 0, 13, 21, palette.ink, 290, 34, true);
            const bossName = index.enemies.get(arena.boss)?.name ?? arena.boss;
            const sub = textAt(node, '关底 · ' + bossName, 0, -18, 15, palette.gold, 290, 24);
            return { node, preview, scrim, title, sub };
        });

        if (resumeInfo) {
            button(root, resumeInfo.label, 0, -176, 604, 68, resumeInfo.onResume, '#4c3512', '#ffe99e', 20, palette.gold);
        }

        button(root, '开始守护', 0, resumeInfo ? -258 : -210, 604, resumeInfo ? 72 : 82, onStart, palette.mint, palette.mintInk, 29, '#a3ffea');

        const codexBtn = button(root, '风物图鉴   ' + save.lit.length + ' / ' + cfg.codex.length,
            0, resumeInfo ? -342 : -316, 604, resumeInfo ? 68 : 72, onCodex, '#1a3648', palette.ink, 23, '#3c687e');
        const ratio = cfg.codex.length > 0 ? save.lit.length / cfg.codex.length : 0;
        if (ratio > 0) {
            const codexText = codexBtn.getComponentInChildren(Label);
            if (codexText) codexText.node.setPosition(0, 5, 0);
            const bar = layer(codexBtn, '图鉴进度条', 560, 6, 0, resumeInfo ? -22 : -24).addComponent(Graphics);
            bar.fillColor = color('#0d1d28');
            bar.roundRect(-280, -3, 560, 6, 3);
            bar.fill();
            bar.fillColor = color(palette.mint);
            bar.roundRect(-280, -3, Math.max(8, 560 * ratio), 6, 3);
            bar.fill();
        }

        textAt(root, '最高守卫记录：第 ' + save.bestWave + ' 波', 0, resumeInfo ? -454 : -448, 17, palette.muted);

        function render(): void {
            const active = index.characters.get(selection.characterId)!;
            const startWeapon = index.weapons.get(active.startWeapon)!;
            fitSprite(heroPortrait, skins.get('player_' + active.id), 162, 162, 'contain');
            name.string = active.name;
            fitSprite(weaponIcon, skins.get('weapon_' + startWeapon.id), 42, 42, 'contain');
            weaponLabel.string = '初始武器 · ' + startWeapon.name;
            trait.string = descriptions[active.trait];

            cfg.characters.forEach((hero, i) => {
                const available = canUseCharacter(cfg, save, hero.id);
                const selected = hero.id === selection.characterId;
                const row = heroCards[i];
                const g = row.g;
                g.clear();
                g.fillColor = color('#050a1066');
                g.roundRect(-103, -43, 206, 80, 14);
                g.fill();
                g.fillColor = color(selected ? '#194a44' : (available ? '#182f40' : '#14202b'));
                g.roundRect(-103, -40, 206, 80, 14);
                g.fill();
                g.strokeColor = color(selected ? palette.mint : (available ? '#355c70' : '#283644'));
                g.lineWidth = selected ? 2.5 : 2;
                g.roundRect(-103, -40, 206, 80, 14);
                g.stroke();

                row.thumb.color = color(available ? '#ffffff' : '#3a4956');
                row.label.string = available
                    ? hero.name
                    : hero.name + '\n图鉴 ' + save.lit.length + '/' + Math.ceil(cfg.codex.length * hero.unlockRatio);
                row.label.color = color(selected ? palette.mint : (available ? palette.ink : palette.muted));
            });

            cfg.arenas.forEach((arena, i) => {
                const available = canUseArena(cfg, save, arena.id);
                const selected = arena.id === selection.arenaId;
                const row = arenaCards[i];
                row.preview.color = color(available ? '#ffffff' : '#4a5866');
                const g = row.scrim;
                g.clear();
                g.fillColor = color('#050a1066');
                g.roundRect(-157, -50, 314, 92, 14);
                g.fill();
                g.fillColor = color(available ? (selected ? '#08202466' : '#08131eaa') : '#09111ad8');
                g.roundRect(-157, -46, 314, 92, 14);
                g.fill();
                g.strokeColor = color(selected ? palette.mint : (available ? '#3c677c' : '#2a3846'));
                g.lineWidth = selected ? 3 : 2;
                g.roundRect(-157, -46, 314, 92, 14);
                g.stroke();

                row.title.string = (available ? '' : '锁 · ') + arena.name;
                row.title.color = color(selected ? palette.mint : (available ? palette.ink : palette.muted));
                row.sub.string = available ? ('关底 · ' + (index.enemies.get(arena.boss)?.name ?? arena.boss)) : '通关百年东街后解锁';
                row.sub.color = color(available ? palette.gold : palette.muted);
            });
        }

        render();
    }
}
