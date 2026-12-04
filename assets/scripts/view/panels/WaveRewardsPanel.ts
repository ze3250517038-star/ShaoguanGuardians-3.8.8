import { Graphics, Label, Node } from 'cc';
import { statNames } from '../../core/Rules';
import type { StatKey, Stats } from '../../core/Types';
import { button, color, drawItemEmblem, layer, palette, panelTitle, plate, statText, textAt } from '../UI';

export interface StatPreview {
    now: number;
    next: number;
}

export interface LootRow {
    name: string;
    gold: boolean;
    detail: string;
    statKey?: StatKey;
}

const statAccents: Record<StatKey, string> = {
    maxHp: palette.mint,
    regen: palette.mint,
    damage: palette.coral,
    attackSpeed: palette.gold,
    critRate: palette.red,
    defenseDodge: palette.blue,
    moveSpeed: palette.blue,
    luckHarvest: palette.purple,
};

export class WaveRewardsPanel {
    static upgrade(
        root: Node,
        wave: number,
        count: number,
        bag: number,
        choices: readonly StatKey[],
        bonuses: Stats,
        onPick: (key: StatKey) => void,
        previews?: Partial<Record<StatKey, StatPreview>>,
    ): void {
        panelTitle(root, '波间强化', '第 ' + wave + ' 波已守住 · 本波还可选 ' + count + ' 次强化');
        const bagPill = plate(root, '保温袋提示', 0, 290, bag > 0 ? 560 : 320, 48, '#272213', '#ffd16688', 14);
        textAt(
            bagPill,
            bag > 0
                ? '保温袋暂存灵气：' + bag + ' 颗（下波前 ' + bag + ' 颗双倍）'
                : '保温袋暂存灵气：0 颗',
            0, 0, 20, palette.gold, bag > 0 ? 530 : 290, 30, false, true,
        );

        choices.forEach((key, i) => {
            const x = (i % 2 - 0.5) * 326;
            const y = 114 - Math.floor(i / 2) * 184;
            const accent = statAccents[key];
            const btn = button(root, '', x, y, 312, 164, () => onPick(key), '#162f3e', palette.ink, 22, accent + 'cc');
            const bar = layer(btn, '属性色条', 260, 5, 0, 70).addComponent(Graphics);
            bar.fillColor = color(accent);
            bar.roundRect(-130, -2.5, 260, 5, 2.5);
            bar.fill();

            const pedestal = layer(btn, '徽章底座', 58, 58, -104, 2).addComponent(Graphics);
            pedestal.fillColor = color('#0c1a25');
            pedestal.roundRect(-29, -29, 58, 58, 13);
            pedestal.fill();
            pedestal.strokeColor = color(accent + '66');
            pedestal.lineWidth = 1.6;
            pedestal.roundRect(-29, -29, 58, 58, 13);
            pedestal.stroke();

            const emblem = layer(btn, '属性图标', 56, 56, -104, 2).addComponent(Graphics);
            drawItemEmblem(emblem, key, 2, false);

            textAt(btn, statNames[key], 34, 38, 20, palette.muted, 190, 28, false, true);
            textAt(btn, statText(key, bonuses[key], true), 34, -2, 32, accent, 190, 44, true, true);
            const preview = previews?.[key];
            if (preview) {
                textAt(
                    btn,
                    statText(key, preview.now, false) + '  →  ' + statText(key, preview.next, false),
                    34, -44, 15, palette.ink, 200, 22, false, true,
                );
            }
        });
        textAt(root, '点击任意强化卡立即生效', 0, -214, 18, palette.muted, 500, 26);
    }

    static boxes(root: Node, gold: number, normal: number, onOpen: () => void): void {
        panelTitle(root, '开启盲盒', '金色地标盲盒 ' + gold + ' 个  ·  风物盲盒 ' + normal + ' 个');
        const accent = gold > 0 ? palette.gold : palette.purple;
        const boxCard = plate(root, '盲盒展示', 0, 96, 560, 290, '#162d3d', accent + 'aa', 20);
        const chest = layer(boxCard, '盲盒插画', 240, 200, 0, 42).addComponent(Graphics);
        chest.fillColor = color(gold > 0 ? '#ffd16624' : '#c894ff24');
        chest.circle(0, 0, 76);
        chest.fill();
        chest.strokeColor = color(accent + '55');
        chest.lineWidth = 2;
        chest.circle(0, 0, 62);
        chest.stroke();

        // 宝箱主体与盒盖
        chest.fillColor = color(gold > 0 ? '#4d3514' : '#2a2248');
        chest.roundRect(-46, -34, 92, 62, 12);
        chest.fill();
        chest.strokeColor = color(accent);
        chest.lineWidth = 3;
        chest.roundRect(-46, -34, 92, 62, 12);
        chest.stroke();

        chest.fillColor = color(gold > 0 ? '#6e4d1c' : '#3a2c64');
        chest.roundRect(-50, 14, 100, 24, 9);
        chest.fill();
        chest.strokeColor = color(accent);
        chest.lineWidth = 2.6;
        chest.roundRect(-50, 14, 100, 24, 9);
        chest.stroke();

        // 丝带与菱形锁扣
        chest.fillColor = color(gold > 0 ? '#ffd166' : '#c894ff');
        chest.roundRect(-8, -32, 16, 68, 3);
        chest.fill();
        chest.fillColor = color('#fff4c9');
        chest.moveTo(0, 12);
        chest.lineTo(10, 0);
        chest.lineTo(0, -12);
        chest.lineTo(-10, 0);
        chest.close();
        chest.fill();

        // 周围闪烁星辉
        for (const [sx, sy, sr] of [[-68, 42, 6], [68, 36, 5], [-74, -22, 4], [72, -18, 5]] as const) {
            chest.moveTo(sx, sy + sr);
            chest.lineTo(sx + sr * .6, sy);
            chest.lineTo(sx, sy - sr);
            chest.lineTo(sx - sr * .6, sy);
            chest.close();
        }
        chest.fill();

        const goldPill = plate(boxCard, '金盒数量', -132, -76, 232, 48,
            gold > 0 ? '#312612' : '#13212d', gold > 0 ? '#ffd166cc' : '#324d5e', 12);
        textAt(goldPill, '金色地标盒 × ' + gold, 0, 0, 19, gold > 0 ? palette.gold : palette.muted, 210, 28, false, true);

        const normalPill = plate(boxCard, '风物盒数量', 132, -76, 232, 48,
            normal > 0 ? '#272042' : '#13212d', normal > 0 ? '#c894ffcc' : '#324d5e', 12);
        textAt(normalPill, '风物盲盒 × ' + normal, 0, 0, 19, normal > 0 ? palette.purple : palette.muted, 210, 28, false, true);

        button(root, '开启本波盲盒', 0, -168, 500, 84, onOpen, palette.gold, '#232830', 28, '#ffe9a6');
    }

    static loot(root: Node, loot: readonly LootRow[], onNext: () => void): void {
        panelTitle(root, '开盒收获', '奖励已计入本局属性，金色地标信物已同步点亮图鉴');
        const shown = loot.slice(0, 5);
        if (shown.length === 0) {
            const box = plate(root, '开盒兜底', 0, 60, 624, 92, '#162c3b', '#3b6478', 16);
            textAt(box, '获得常规强化', 0, 0, 24, palette.gold, 560, 40, false, true);
        } else {
            const startY = shown.length <= 1 ? 86 : 86 + (shown.length - 1) * 44;
            shown.forEach((row, i) => {
                const y = startY - i * 88;
                const card = plate(
                    root,
                    '收获项 ' + (i + 1),
                    0, y, 624, 78,
                    row.gold ? '#2b2314' : '#192e3e',
                    row.gold ? '#ffd166cc' : '#a974f5aa',
                    15,
                );
                const pedestal = layer(card, '收获底座', 54, 54, -266, 0).addComponent(Graphics);
                pedestal.fillColor = color('#0c1822');
                pedestal.roundRect(-27, -27, 54, 54, 12);
                pedestal.fill();
                pedestal.strokeColor = color(row.gold ? '#ffd166aa' : '#a974f588');
                pedestal.lineWidth = 1.6;
                pedestal.roundRect(-27, -27, 54, 54, 12);
                pedestal.stroke();

                const iconG = layer(card, '收获徽章', 52, 52, -266, 0).addComponent(Graphics);
                drawItemEmblem(iconG, row.statKey, row.gold ? 3 : 2, false);

                const title = textAt(
                    card,
                    (row.gold ? '★ 金盒传说 · ' : '韶关风物 · ') + row.name,
                    24, 14, 22, row.gold ? palette.gold : palette.ink, 490, 30, row.gold, true,
                );
                title.horizontalAlign = Label.HorizontalAlign.LEFT;
                const detail = textAt(card, row.detail || '已获得局内强化', 24, -16, 17, '#73f0ac', 490, 24, false, true);
                detail.horizontalAlign = Label.HorizontalAlign.LEFT;
            });
        }

        if (loot.length > 5) {
            const extra = plate(root, '更多收获', 0, -160, 480, 38, '#132432', '#355c70', 11);
            textAt(extra, '…其余 ' + (loot.length - 5) + ' 件奖励也已全部生效', 0, 0, 16, palette.muted, 440, 24, false, true);
        }

        button(root, '进入补给商店', 0, -260, 520, 82, onNext, palette.mint, palette.mintInk, 26, '#9effe8');
    }
}
