import { Graphics, Node } from 'cc';
import type { Tier } from '../../core/Types';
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
    ) {
        panelTitle(root, poster.title, poster.summary[0]);

        const card = plate(root, '结算卡', 0, 178, 636, 324, '#152b39', '#3d6b80', 18);
        if (skins && characterId) {
            spriteIcon(card, '角色头像', skins.get('player_' + characterId), -218, 56, 128, 128, 'contain');
            textAt(card, poster.summary[1], 88, 92, 31, palette.ink, 360, 48, true, true);
            textAt(card, poster.summary[2], 88, 36, 23, palette.mint, 360, 34, false, true);
            textAt(card, poster.summary[3], 88, -8, 21, palette.muted, 360);
        } else {
            textAt(card, poster.summary[1], 0, 96, 32, palette.ink, 580, 48, true, true);
            textAt(card, poster.summary[2], 0, 36, 24, palette.mint, 580, 36, false, true);
            textAt(card, poster.summary[3], 0, -14, 22, palette.muted, 580);
        }

        const lootBox = plate(card, '收获栏', 0, -94, 580, 92, '#0f202c', '#305060', 12);
        const lootLabel = textAt(lootBox, loot.join('  /  ') || '本局风物进度已结算', 0, 0, 20, palette.gold, 540, 74, false, true);
        lootLabel.enableWrapText = true;

        const armory = plate(root, '本局武装', 0, -56, 636, 108, '#122432', '#325a70', 15);
        if (weapons && weapons.length > 0 && skins) {
            weapons.slice(0, 6).forEach((w, i) => {
                const count = Math.min(weapons.length, 6);
                const x = (i - (count - 1) / 2) * 100;
                const style = tierColors[w.tier];
                const slot = layer(armory, '结算武器槽', 90, 82, x, 0);
                const bg = slot.addComponent(Graphics);
                bg.fillColor = color(style.fill);
                bg.roundRect(-45, -41, 90, 82, 11);
                bg.fill();
                bg.strokeColor = color(style.stroke);
                bg.lineWidth = 1.8;
                bg.roundRect(-45, -41, 90, 82, 11);
                bg.stroke();
                spriteIcon(slot, '武装图标', skins.get('weapon_' + w.id), 0, 10, 44, 44, 'contain');
                textAt(slot, w.name, 0, -27, 12, style.text, 84, 18, true, true);
            });
        } else {
            const weaponsText = poster.weapons.map(w => w.name).join('   ·   ') || '未携带额外武器';
            const wLabel = textAt(armory, weaponsText, 0, 0, 18, palette.muted, 590, 76, false, true);
            wLabel.enableWrapText = true;
        }

        const status = textAt(root, storageOK ? '' : '存档暂存于本机内存', 0, -134, 17, palette.muted);
        const save = control(root, 0, -214, 545, 72, async () => {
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
            button(root, '再来一局', 0, -310, 545, 76, onRetry, palette.mint, palette.mintInk, 26, '#9effe8');
            button(root, '返回选角', 0, -402, 545, 64, onBack, '#224152', palette.ink, 23, '#3c687e');
        } else {
            button(root, '返回选角', 0, -322, 545, 76, onBack, palette.mint, palette.mintInk, 26, '#9effe8');
        }
    }
}
