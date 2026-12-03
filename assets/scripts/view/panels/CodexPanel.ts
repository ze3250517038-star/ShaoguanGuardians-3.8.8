import { Graphics, Label, Node } from 'cc';
import type { Config, SaveData, Tab } from '../../core/Types';
import type { SkinBank } from '../SkinBank';
import { button, color, control, fitSprite, layer, palette, panelTitle, plate, spriteIcon, textAt } from '../UI';

const headings: Record<Tab, string> = { spirits: '幻灵录', local: '韶城风物集', wonders: '奇观红武录' };
const hints: Record<Tab, string> = {
    spirits: '首次击败幻灵点亮',
    local: '首次购买风物或从金盒开出地标信物',
    wonders: '首次合成四阶红武点亮',
};

export class CodexPanel {
    constructor(root: Node, cfg: Config, save: SaveData, skins: SkinBank, onBack: () => void) {
        let page = 0, tab: Tab = 'spirits';
        const tabs: Tab[] = ['spirits', 'local', 'wonders'];
        const lit = new Set(save.lit);
        const groups = Object.fromEntries(tabs.map(key => [key, cfg.codex.filter(row => row.tab === key)]));

        panelTitle(root, '韶关风物图鉴', '已点亮 ' + lit.size + ' / ' + cfg.codex.length + '   ·   每项 +1% 伤害和 +1 开局灵气');
        const hint = textAt(root, '', 0, 314, 18, palette.muted, 630);

        const rows = Array.from({ length: 8 }, (_, i) => {
            const card = plate(root, '图鉴条目', 0, 246 - 70 * i, 638, 58, palette.card, palette.border, 14);
            const iconBox = layer(card, '图标槽', 44, 44, -278, 0).addComponent(Graphics);
            iconBox.fillColor = color('#0c1824');
            iconBox.roundRect(-22, -22, 44, 44, 10);
            iconBox.fill();
            const icon = spriteIcon(card, '图鉴图标', undefined, -278, 0, 38, 38, 'contain');
            const badge = layer(card, '风物徽章', 38, 38, -278, 0).addComponent(Graphics);
            const name = textAt(card, '', -42, 0, 21, palette.ink, 390, 38);
            name.horizontalAlign = Label.HorizontalAlign.LEFT;
            const stateBg = layer(card, '状态框', 112, 32, 242, 0).addComponent(Graphics);
            const state = textAt(card, '', 242, 0, 16, palette.mint, 104, 28);
            return { card, icon, badge, name, stateBg, state };
        });

        const counter = textAt(root, '', 0, -334, 20, palette.ink);
        const tabControls = tabs.map((key, i) => control(root, (i - 1) * 218, 376, 204, 54, () => {
            tab = key;
            page = 0;
            render();
        }, 20));
        const prevBtn = control(root, -209, -334, 174, 54, () => {
            page = Math.max(0, page - 1);
            render();
        }, 20);
        const nextBtn = control(root, 209, -334, 174, 54, () => {
            page = Math.min(Math.ceil(groups[tab].length / 8) - 1, page + 1);
            render();
        }, 20);
        button(root, '返回选角', 0, -456, 560, 74, onBack, palette.mint, palette.mintInk, 24, '#9effe8');

        function render(): void {
            const entries = groups[tab];
            const totalPages = Math.max(1, Math.ceil(entries.length / 8));
            hint.string = headings[tab] + '  /  ' + hints[tab];
            counter.string = (page + 1) + ' / ' + totalPages;

            tabs.forEach((key, i) => {
                const active = key === tab;
                tabControls[i].set(headings[key], true,
                    active ? '#194a44' : '#182f40',
                    active ? palette.mint : palette.muted,
                    active ? palette.mint : '#325a70');
            });

            prevBtn.set('上一页', page > 0, '#214052', palette.ink);
            nextBtn.set('下一页', page < totalPages - 1, '#214052', palette.ink);

            rows.forEach((row, i) => {
                const entry = entries[page * 8 + i];
                row.card.active = !!entry;
                if (!entry) return;

                const isLit = lit.has(entry.id);
                const key = tab === 'spirits' ? 'enemy_' + entry.sourceId
                    : tab === 'wonders' ? 'weapon_' + entry.sourceId : '';
                if (key) {
                    row.badge.clear();
                    fitSprite(row.icon, skins.get(key), 38, 38, 'contain');
                    row.icon.color = color(isLit ? '#ffffff' : '#243542');
                } else {
                    fitSprite(row.icon, undefined, 38, 38, 'contain');
                    const bg = row.badge;
                    bg.clear();
                    bg.fillColor = color(isLit ? '#ffd166' : '#354857');
                    bg.moveTo(0, 12);
                    bg.lineTo(11, 0);
                    bg.lineTo(0, -12);
                    bg.lineTo(-11, 0);
                    bg.close();
                    bg.fill();
                }

                row.name.string = entry.name;
                row.name.color = color(isLit ? palette.ink : '#6f8794');

                const sb = row.stateBg;
                sb.clear();
                sb.fillColor = color(isLit ? '#16423d' : '#192632');
                sb.roundRect(-56, -16, 112, 32, 9);
                sb.fill();
                sb.strokeColor = color(isLit ? palette.mint : '#344756');
                sb.lineWidth = 1.5;
                sb.roundRect(-56, -16, 112, 32, 9);
                sb.stroke();

                row.state.string = isLit ? '已点亮' : '待点亮';
                row.state.color = color(isLit ? palette.mint : '#6b808e');
            });
        }

        render();
    }
}
