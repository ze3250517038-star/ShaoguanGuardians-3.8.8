import { Graphics, Label, Node } from 'cc';
import type { ResultInsights, Tier } from '../../core/Types';
import type { PosterData } from '../../platform/PlatformAdapter';
import type { SkinBank } from '../SkinBank';
import { button, color, control, layer, palette, panelTitle, plate, spriteIcon, textAt, tierColors } from '../UI';

export class ResultPanel {
    constructor(
        root: Node,
        poster: PosterData,
        loot: readonly string[],
        storageOK: boolean,
        savePoster: () => Promise<string>,
        onBack: () => void,
        skins?: SkinBank,
        characterId?: string,
        onRetry?: () => void,
        weapons?: readonly { id: string; name: string; tier: Tier }[],
        insights?: ResultInsights,
    ) {
        panelTitle(root, poster.title, poster.summary[0]);

        const card = plate(root, '结算卡', 0, insights ? 262 : 178, 636, insights ? 276 : 324, '#152b39', '#3d6b80', 18);
        if (skins && characterId) {
            const py = insights ? 52 : 56;
            const pr = insights ? 58 : 68;
            const pedestal = layer(card, '角色底座', pr * 2 + 8, pr * 2 + 8, -218, py).addComponent(Graphics);
            pedestal.fillColor = color('#0c1a25');
            pedestal.circle(0, 0, pr);
            pedestal.fill();
            pedestal.strokeColor = color('#5ee8c866');
            pedestal.lineWidth = 2;
            pedestal.circle(0, 0, pr);
            pedestal.stroke();
            const ps = insights ? 104 : 120;
            spriteIcon(card, '角色头像', skins.get('player_' + characterId), -218, py, ps, ps, 'contain');
            textAt(card, poster.summary[1], 76, insights ? 86 : 92, insights ? 28 : 31, palette.ink, 390, 44, true, true);
            textAt(card, poster.summary[2], 76, insights ? 40 : 36, insights ? 21 : 23, palette.mint, 390, 32, false, true);
            textAt(card, poster.summary[3], 76, insights ? 2 : -8, insights ? 19 : 21, palette.muted, 390);
        } else {
            textAt(card, poster.summary[1], 0, insights ? 88 : 96, insights ? 29 : 32, palette.ink, 580, 44, true, true);
            textAt(card, poster.summary[2], 0, insights ? 40 : 36, insights ? 22 : 24, palette.mint, 580, 34, false, true);
            textAt(card, poster.summary[3], 0, insights ? 0 : -14, insights ? 20 : 22, palette.muted, 580);
        }

        const lootBox = plate(card, '收获栏', 0, insights ? -76 : -94, 580, insights ? 84 : 92, '#0f202c', '#305060', 12);
        const lootLabel = textAt(lootBox, loot.join('  /  ') || '本局风物进度已结算', 0, 0, insights ? 18 : 20, palette.gold, 540, insights ? 68 : 74, false, true);
        lootLabel.enableWrapText = true;

        if (insights) {
            const review = plate(root, '本局复盘', 0, 40, 636, 132, '#112230', '#386074', 15);
            const rows: readonly { text: string; ink: string; y: number }[] = [
                { text: insights.topWeaponLine, ink: palette.gold, y: 40 },
                { text: insights.lastHurtLine, ink: palette.coral, y: 0 },
                { text: insights.nextGoalLine, ink: palette.mint, y: -40 },
            ];
            for (const row of rows) {
                const dot = layer(review, '复盘标识', 12, 12, -296, row.y).addComponent(Graphics);
                dot.fillColor = color(row.ink);
                dot.moveTo(0, 5);
                dot.lineTo(5, 0);
                dot.lineTo(0, -5);
                dot.lineTo(-5, 0);
                dot.close();
                dot.fill();
                const label = textAt(review, row.text, 10, row.y, 17, row.ink, 588, 26, false, true);
                label.horizontalAlign = Label.HorizontalAlign.LEFT;
            }
        }

        const armory = plate(root, '本局武装', 0, insights ? -96 : -56, 636, insights ? 98 : 108, '#122432', '#325a70', 15);
        if (weapons && weapons.length > 0 && skins) {
            const slotH = insights ? 76 : 82;
            weapons.slice(0, 6).forEach((w, i) => {
                const count = Math.min(weapons.length, 6);
                const x = (i - (count - 1) / 2) * 100;
                const style = tierColors[w.tier];
                const slot = layer(armory, '结算武器槽', 90, slotH, x, 0);
                const bg = slot.addComponent(Graphics);
                bg.fillColor = color(style.fill);
                bg.roundRect(-45, -slotH / 2, 90, slotH, 11);
                bg.fill();
                bg.strokeColor = color(style.stroke);
                bg.lineWidth = 1.8;
                bg.roundRect(-45, -slotH / 2, 90, slotH, 11);
                bg.stroke();
                const skin = (w.tier === 4 ? skins.get('weapon_' + w.id + '_red') : undefined)
                    ?? skins.get('weapon_' + w.id);
                spriteIcon(slot, '武装图标', skin, 0, 9, 42, 42, 'contain');
                textAt(slot, w.name, 0, -slotH / 2 + 13, 12, style.text, 84, 18, true, true);
            });
        } else {
            const weaponsText = poster.weapons.map(w => w.name).join('   ·   ') || '未携带额外武器';
            const wLabel = textAt(armory, weaponsText, 0, 0, 18, palette.muted, 590, 72, false, true);
            wLabel.enableWrapText = true;
        }

        const status = textAt(root, storageOK ? '' : '存档暂存于本机内存', 0, insights ? -172 : -134, 17, palette.muted);
        const save = control(root, 0, insights ? -234 : -214, 545, insights ? 68 : 72, async () => {
            save.set('正在生成战报…', false);
            try {
                const message = await savePoster();
                if (root.isValid) status.string = message;
            } catch (error: unknown) {
                if (root.isValid) status.string = error instanceof Error ? error.message : '战报保存失败，请稍后重试';
            } finally {
                if (root.isValid) save.set('保存本局战报', true, '#224152', palette.ink);
            }
        }, 23);
        save.set('保存本局战报', true, '#224152', palette.ink);
        if (onRetry) {
            button(root, '再来一局', 0, insights ? -322 : -310, 545, insights ? 72 : 76, onRetry, palette.mint, palette.mintInk, 26, '#9effe8');
            button(root, '返回选角', 0, insights ? -410 : -402, 545, insights ? 62 : 64, onBack, '#224152', palette.ink, 23, '#3c687e');
        } else {
            button(root, '返回选角', 0, insights ? -334 : -322, 545, insights ? 72 : 76, onBack, palette.mint, palette.mintInk, 26, '#9effe8');
        }
    }
}
