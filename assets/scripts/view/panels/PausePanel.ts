import { Graphics, Node } from 'cc';
import { button, color, layer, palette, plate, textAt } from '../UI';

export class PausePanel {
    constructor(root: Node, wave: number, onContinue: () => void, onBack: () => void) {
        const box = plate(root, '暂停面板', 0, 0, 620, 448, '#152a38', '#4b7b8e', 20);
        const bar = layer(box, '霓虹装饰条', 260, 5, 0, 198).addComponent(Graphics);
        bar.fillColor = color(palette.mint);
        bar.roundRect(-130, -2.5, 260, 5, 2.5);
        bar.fill();

        textAt(box, '守护暂停', 0, 138, 42, palette.ink, 540, 60, true);
        const badge = plate(box, '当前波次', 0, 68, 380, 44, '#0f202c', '#355c70', 12);
        textAt(badge, '第 ' + wave + ' 波 · 计时和战斗均已暂停', 0, 0, 20, palette.muted, 350);
        button(box, '继续守护', 0, -34, 500, 76, onContinue, palette.mint, palette.mintInk, 28, '#9effe8');
        button(box, '返回选角', 0, -138, 500, 70, onBack, '#233b4a', palette.ink, 23, '#456578');
    }
}
