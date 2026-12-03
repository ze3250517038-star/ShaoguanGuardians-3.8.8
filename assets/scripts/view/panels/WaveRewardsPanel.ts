import { Graphics, Label, Node } from 'cc';
import { statNames } from '../../core/Rules';
import type { StatKey, Stats } from '../../core/Types';
import { button, color, layer, palette, panelTitle, plate, statText, textAt } from '../UI';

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
    ): void {
        panelTitle(root, '波间强化', '第 ' + wave + ' 波已守住 · 本波还可选 ' + count + ' 次强化');
        const bagPill = plate(root, '保温袋提示', 0, 304, 340, 52, '#272213', '#ffd16688', 14);
        textAt(bagPill, '保温袋暂存灵气：' + bag + ' 颗', 0, 0, 23, palette.gold, 310);

        choices.forEach((key, i) => {
            const x = (i % 2 - 0.5) * 318;
            const y = 112 - Math.floor(i / 2) * 156;
            const accent = statAccents[key];
            const btn = button(root, '', x, y, 298, 126, () => onPick(key), '#17303e', palette.ink, 22, accent + 'bb');
            const bar = layer(btn, '属性色条', 250, 5, 0, 48).addComponent(Graphics);
            bar.fillColor = color(accent);
            bar.roundRect(-125, -2.5, 250, 5, 2.5);
            bar.fill();
            textAt(btn, statNames[key], 0, 18, 22, palette.muted, 260);
            textAt(btn, statText(key, bonuses[key], true), 0, -22, 32, accent, 260, 44, true);
        });

        if (bag > 0) {
            textAt(root, '下波前 ' + bag + ' 颗击杀掉落灵气自动翻倍', 0, -242, 19, palette.muted);
        }
    }

    static boxes(root: Node, gold: number, normal: number, onOpen: () => void): void {
        panelTitle(root, '开启盲盒', '金色地标盲盒 ' + gold + ' 个  ·  风物盲盒 ' + normal + ' 个');
        const boxCard = plate(root, '盲盒展示', 0, 88, 520, 240, '#192f3e', '#ffd16688', 20);
        const halo = layer(boxCard, '盲盒光环', 180, 180, 0, 30).addComponent(Graphics);
        halo.fillColor = color(gold > 0 ? '#ffd16628' : '#c894ff28');
        halo.circle(0, 0, 74);
        halo.fill();
        halo.strokeColor = color(gold > 0 ? palette.gold : palette.purple);
        halo.lineWidth = 3;
        halo.roundRect(-34, -30, 68, 56, 12);
        halo.stroke();
        halo.fillColor = color(gold > 0 ? '#ffd16644' : '#c894ff44');
        halo.roundRect(-34, -30, 68, 56, 12);
        halo.fill();
        textAt(boxCard, '待开启收获', 0, -68, 24, palette.ink, 460);
        button(root, '开启本波盲盒', 0, -142, 480, 84, onOpen, palette.gold, '#232830', 28, '#ffe9a6');
    }

    static loot(root: Node, loot: readonly string[], onNext: () => void): void {
        panelTitle(root, '开盒收获', '奖励已计入本局属性，地标信物同时点亮图鉴');
        const box = plate(root, '开盒列表', 0, 86, 620, 240, '#162c3b', '#ffd16688', 18);
        const label = textAt(box, loot.join('\n') || '获得常规强化', 0, 0, 25, palette.gold, 560, 200);
        label.enableWrapText = true;
        label.lineHeight = 38;
        button(root, '进入东街夜市', 0, -162, 520, 82, onNext, palette.mint, palette.mintInk, 26, '#9effe8');
    }
}
