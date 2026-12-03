import { Node } from 'cc';
import type { PosterData } from '../../platform/PlatformAdapter';
import type { SkinBank } from '../SkinBank';
import { button, control, palette, panelTitle, plate, spriteIcon, textAt } from '../UI';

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
    ) {
        panelTitle(root, poster.title, poster.summary[0]);

        const card = plate(root, '结算卡', 0, 168, 636, 336, '#152b39', '#3d6b80', 18);
        if (skins && characterId) {
            spriteIcon(card, '角色头像', skins.get('player_' + characterId), -218, 58, 128, 128, 'contain');
            textAt(card, poster.summary[1], 88, 92, 31, palette.ink, 360, 48, true);
            textAt(card, poster.summary[2], 88, 36, 23, palette.mint, 360);
            textAt(card, poster.summary[3], 88, -10, 21, palette.muted, 360);
        } else {
            textAt(card, poster.summary[1], 0, 96, 32, palette.ink, 580, 48, true);
            textAt(card, poster.summary[2], 0, 36, 24, palette.mint, 580);
            textAt(card, poster.summary[3], 0, -14, 22, palette.muted, 580);
        }

        const lootBox = plate(card, '收获栏', 0, -96, 580, 96, '#0f202c', '#305060', 12);
        const lootLabel = textAt(lootBox, loot.join('  /  ') || '本局风物进度已结算', 0, 0, 21, palette.gold, 540, 78);
        lootLabel.enableWrapText = true;

        const weaponsText = poster.weapons.map(w => w.name).join('   ·   ');
        if (weaponsText) {
            const wLabel = textAt(root, weaponsText, 0, -48, 18, palette.muted, 620, 54);
            wLabel.enableWrapText = true;
        }

        const status = textAt(root, storageOK ? '' : '存档暂存于本机内存', 0, -106, 18, palette.muted);
        const save = control(root, 0, -212, 545, 76, async () => {
            save.set('正在生成战报…', false);
            try {
                const message = await savePoster();
                if (root.isValid) status.string = message;
            } catch (error: unknown) {
                if (root.isValid) status.string = error instanceof Error ? error.message : '战报保存失败，请稍后重试';
            } finally {
                if (root.isValid) save.set('保存本局战报', true, '#224152', palette.ink);
            }
        }, 24);
        save.set('保存本局战报', true, '#224152', palette.ink);
        button(root, '返回选角', 0, -326, 545, 76, onBack, palette.mint, palette.mintInk, 26, '#9effe8');
    }
}
