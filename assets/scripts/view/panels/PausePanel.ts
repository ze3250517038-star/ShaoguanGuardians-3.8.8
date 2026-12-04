import { Graphics, Label, Node } from 'cc';
import { JuiceSettings, toggleJuice } from '../JuiceSettings';
import type { JuiceToggle } from '../JuiceSettings';
import { button, color, layer, palette, plate, textAt } from '../UI';

export class PausePanel {
    constructor(
        root: Node,
        wave: number,
        onContinue: () => void,
        onBack: () => void,
        private readonly onAudioChange?: () => void,
    ) {
        const box = plate(root, '暂停面板', 0, -4, 640, 690, '#152a38', '#4b7b8e', 20);
        const bar = layer(box, '霓虹装饰条', 280, 5, 0, 316).addComponent(Graphics);
        bar.fillColor = color(palette.mint);
        bar.roundRect(-140, -2.5, 280, 5, 2.5);
        bar.fill();

        textAt(box, '守护暂停', 0, 266, 44, palette.ink, 560, 62, true, true);
        const badge = plate(box, '当前波次', 0, 208, 430, 44, '#0f202c', '#355c70', 12);
        textAt(badge, '第 ' + wave + ' 波 · 计时和战斗均已暂停', 0, 0, 19, palette.muted, 400);

        const rows: readonly { label: string; key: JuiceToggle; y: number }[] = [
            { label: '背景音乐', key: 'bgm', y: 138 },
            { label: '战斗音效', key: 'sfx', y: 80 },
            { label: '屏幕震动', key: 'shake', y: 22 },
            { label: '伤害数字', key: 'damageNumbers', y: -36 },
            { label: '粒子特效', key: 'particles', y: -94 },
        ];
        for (const row of rows) {
            this.toggleRow(box, row.label, row.key, row.y);
        }

        textAt(box, '设置自动保存 · 按 ESC 或 P 键可随时暂停/继续', 0, -146, 16, palette.muted, 560);

        button(box, '继续守护', 0, -214, 520, 74, onContinue, palette.mint, palette.mintInk, 28, '#9effe8');
        button(box, '返回选角', 0, -298, 520, 64, onBack, '#233b4a', palette.ink, 22, '#456578');
    }

    private toggleRow(root: Node, label: string, key: JuiceToggle, y: number): void {
        const btn = button(root, '', 0, y, 520, 50, () => {
            toggleJuice(key);
            if (key === 'bgm' || key === 'sfx') this.onAudioChange?.();
            this.paint(nameLabel, pillBg, pillLabel, key);
        }, '#1a3444', palette.ink, 20, '#3b6478');
        const defaultText = btn.getComponentInChildren(Label);
        if (defaultText) defaultText.node.active = false;

        const nameLabel = textAt(btn, label, -120, 0, 20, palette.ink, 240, 32, false, true);
        nameLabel.horizontalAlign = Label.HorizontalAlign.LEFT;

        const pillNode = layer(btn, '状态胶囊', 102, 32, 184, 0);
        const pillBg = pillNode.addComponent(Graphics);
        const pillLabel = textAt(pillNode, '', 0, 0, 17, palette.mint, 92, 24, false, true);
        this.paint(nameLabel, pillBg, pillLabel, key);
    }

    private paint(nameLabel: Label, pillBg: Graphics, pillLabel: Label, key: JuiceToggle): void {
        let status = '开';
        let accent = palette.mint;
        let fill = '#133b37';
        if (key === 'particles') {
            if (JuiceSettings.particles > .6) {
                status = '高';
            } else if (JuiceSettings.particles > .2) {
                status = '低';
                accent = palette.gold;
                fill = '#382c12';
            } else {
                status = '关';
                accent = palette.muted;
                fill = '#212f3b';
            }
        } else {
            const on = key === 'shake' ? !!JuiceSettings.shake
                : key === 'damageNumbers' ? JuiceSettings.damageNumbers
                    : key === 'bgm' ? JuiceSettings.bgm : JuiceSettings.sfx;
            if (!on) {
                status = '关';
                accent = palette.muted;
                fill = '#212f3b';
            }
        }
        nameLabel.color = color(status === '关' ? palette.muted : palette.ink);
        pillBg.clear();
        pillBg.fillColor = color(fill);
        pillBg.roundRect(-51, -16, 102, 32, 9);
        pillBg.fill();
        pillBg.strokeColor = color(accent + (status === '关' ? '66' : 'cc'));
        pillBg.lineWidth = 1.6;
        pillBg.roundRect(-51, -16, 102, 32, 9);
        pillBg.stroke();
        pillLabel.string = status;
        pillLabel.color = color(accent);
    }
}
