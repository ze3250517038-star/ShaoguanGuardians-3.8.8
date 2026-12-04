import { Graphics, Label, Node } from 'cc';
import { JuiceSettings, toggleJuice } from '../JuiceSettings';
import type { JuiceToggle } from '../JuiceSettings';
import { button, color, layer, palette, plate, textAt } from '../UI';

export class PausePanel {
    constructor(root: Node, wave: number, onContinue: () => void, onBack: () => void) {
        const box = plate(root, '暂停面板', 0, -12, 640, 592, '#152a38', '#4b7b8e', 20);
        const bar = layer(box, '霓虹装饰条', 280, 5, 0, 268).addComponent(Graphics);
        bar.fillColor = color(palette.mint);
        bar.roundRect(-140, -2.5, 280, 5, 2.5);
        bar.fill();

        textAt(box, '守护暂停', 0, 218, 44, palette.ink, 560, 62, true);
        const badge = plate(box, '当前波次', 0, 158, 420, 44, '#0f202c', '#355c70', 12);
        textAt(badge, '第 ' + wave + ' 波 · 计时和战斗均已暂停', 0, 0, 19, palette.muted, 390);

        this.toggleRow(box, '屏幕震动', 'shake', 92);
        this.toggleRow(box, '伤害数字', 'damageNumbers', 22);
        this.toggleRow(box, '粒子特效', 'particles', -48);

        textAt(box, '设置立即生效 · 低配设备建议关闭粒子或震屏', 0, -98, 16, palette.muted, 560);

        button(box, '继续守护', 0, -168, 520, 76, onContinue, palette.mint, palette.mintInk, 28, '#9effe8');
        button(box, '返回选角', 0, -254, 520, 66, onBack, '#233b4a', palette.ink, 22, '#456578');
    }

    private toggleRow(root: Node, label: string, key: JuiceToggle, y: number): void {
        const btn = button(root, '', 0, y, 520, 56, () => {
            toggleJuice(key);
            this.paint(btn, label, key);
        }, '#1a3444', palette.ink, 21, '#3b6478');
        this.paint(btn, label, key);
    }

    private paint(node: Node, label: string, key: JuiceToggle): void {
        const on = key === 'particles' ? JuiceSettings.particles > .6
            : key === 'shake' ? !!JuiceSettings.shake : JuiceSettings.damageNumbers;
        const text = node.getComponentInChildren(Label);
        if (text) {
            text.string = label + ' · ' + (on ? '开' : key === 'particles' ? '低' : '关');
            text.color = color(on ? palette.mint : palette.muted);
        }
    }
}
