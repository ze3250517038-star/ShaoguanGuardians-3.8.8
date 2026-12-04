import { Button, Graphics, Label, Node, Sprite } from 'cc';
import { configIndex, statKeys, statNames, tagNames } from '../../core/Rules';
import type { Config, SaveData, StatKey, Tab } from '../../core/Types';
import type { SkinBank } from '../SkinBank';
import { button, color, control, drawItemEmblem, fitSprite, layer, palette, panelTitle, plate, spriteIcon, statText, textAt } from '../UI';

const headings: Record<Tab, string> = { spirits: '幻灵录', local: '韶城风物集', wonders: '奇观红武录' };
const hints: Record<Tab, string> = {
    spirits: '首次击败幻灵即可点亮图鉴',
    local: '购买风物或开出地标盲盒点亮',
    wonders: '合成四阶奇观红武点亮',
};
const PAGE_SIZE = 12;

interface CodexTile {
    node: Node;
    bg: Graphics;
    icon: Sprite;
    emblem: Graphics;
    title: Label;
    tag: Label;
}

export class CodexPanel {
    constructor(root: Node, cfg: Config, save: SaveData, skins: SkinBank, onBack: () => void) {
        let page = 0, tab: Tab = 'spirits', selectedIdx = 0;
        const tabs: Tab[] = ['spirits', 'local', 'wonders'];
        const lit = new Set(save.lit);
        const index = configIndex(cfg);
        const groups = Object.fromEntries(tabs.map(key => [key, cfg.codex.filter(row => row.tab === key)]));

        panelTitle(root, '韶关风物图鉴', '已点亮 ' + lit.size + ' / ' + cfg.codex.length + '   ·   每项 +1% 伤害和 +1 开局灵气');
        const hint = textAt(root, '', 0, 336, 17, palette.muted, 630, 24);

        const tiles: CodexTile[] = Array.from({ length: PAGE_SIZE }, (_, i) => {
            const col = i % 4;
            const row = Math.floor(i / 4);
            const x = (col - 1.5) * 162;
            const y = 260 - row * 116;
            const n = layer(root, '图鉴方格', 150, 106, x, y);
            const bg = n.addComponent(Graphics);
            const btn = n.addComponent(Button);
            btn.target = n;
            btn.transition = Button.Transition.SCALE;
            btn.zoomScale = 0.94;
            btn.duration = 0.08;
            n.on(Button.EventType.CLICK, () => {
                selectedIdx = page * PAGE_SIZE + i;
                render();
            });
            const icon = spriteIcon(n, '图标', undefined, 0, 14, 56, 56, 'contain');
            const emblem = layer(n, '徽记', 56, 56, 0, 14).addComponent(Graphics);
            const title = textAt(n, '', 0, -24, 14, palette.ink, 138, 22, true, true);
            const tag = textAt(n, '', 0, -42, 11, palette.mint, 138, 16, false, true);
            return { node: n, bg, icon, emblem, title, tag };
        });

        const drawer = plate(root, '图鉴详情卡', 0, -138, 646, 148, '#132635', palette.border, 16);
        const detailBox = layer(drawer, '详情图标框', 86, 86, -248, 0).addComponent(Graphics);
        detailBox.fillColor = color('#0c1824');
        detailBox.roundRect(-43, -43, 86, 86, 14);
        detailBox.fill();
        detailBox.strokeColor = color('#ffffff24');
        detailBox.lineWidth = 1.6;
        detailBox.roundRect(-43, -43, 86, 86, 14);
        detailBox.stroke();

        const detailIcon = spriteIcon(drawer, '详情图标', undefined, -248, 0, 68, 68, 'contain');
        const detailEmblem = layer(drawer, '详情徽记', 68, 68, -248, 0).addComponent(Graphics);
        const detailTitle = textAt(drawer, '', 60, 36, 24, palette.ink, 480, 34, true, true);
        detailTitle.horizontalAlign = Label.HorizontalAlign.LEFT;
        const detailMeta = textAt(drawer, '', 60, 2, 17, palette.mint, 480, 26, false, true);
        detailMeta.horizontalAlign = Label.HorizontalAlign.LEFT;
        const detailDesc = textAt(drawer, '', 60, -38, 16, palette.muted, 480, 48);
        detailDesc.horizontalAlign = Label.HorizontalAlign.LEFT;
        detailDesc.enableWrapText = true;

        const counter = textAt(root, '', 0, -264, 19, palette.ink, 160, 28, false, true);
        const tabControls = tabs.map((key, i) => control(root, (i - (tabs.length - 1) / 2) * 218, 382, 204, 52, () => {
            tab = key;
            page = 0;
            selectedIdx = 0;
            render();
        }, 19));
        const prevBtn = control(root, -209, -264, 174, 52, () => {
            page = Math.max(0, page - 1);
            selectedIdx = page * PAGE_SIZE;
            render();
        }, 19);
        const nextBtn = control(root, 209, -264, 174, 52, () => {
            page = Math.min(Math.ceil(groups[tab].length / PAGE_SIZE) - 1, page + 1);
            selectedIdx = page * PAGE_SIZE;
            render();
        }, 19);
        button(root, '返回选角', 0, -396, 560, 76, onBack, palette.mint, palette.mintInk, 25, '#9effe8');

        function render(): void {
            const entries = groups[tab];
            const totalPages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
            if (selectedIdx >= entries.length) selectedIdx = page * PAGE_SIZE;
            hint.string = headings[tab] + '  ·  ' + hints[tab];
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

            tiles.forEach((tile, i) => {
                const idx = page * PAGE_SIZE + i;
                const entry = entries[idx];
                tile.node.active = !!entry;
                if (!entry) return;

                const isLit = lit.has(entry.id);
                const isSelected = idx === selectedIdx;
                const g = tile.bg;
                g.clear();
                g.fillColor = color('#050a1066');
                g.roundRect(-75, -56, 150, 106, 13);
                g.fill();
                g.fillColor = color(isLit ? '#193344' : '#101c26');
                g.roundRect(-75, -53, 150, 106, 13);
                g.fill();
                g.strokeColor = color(isSelected ? palette.gold : (isLit ? '#4d8a92' : '#263847'));
                g.lineWidth = isSelected ? 3 : 1.6;
                g.roundRect(-75, -53, 150, 106, 13);
                g.stroke();

                const key = tab === 'spirits' ? 'enemy_' + entry.sourceId
                    : tab === 'wonders' ? 'weapon_' + entry.sourceId : '';
                if (key) {
                    tile.emblem.clear();
                    fitSprite(tile.icon, skins.get(key), 56, 56, 'contain');
                    tile.icon.color = color(isLit ? '#ffffff' : '#0f1820');
                } else {
                    fitSprite(tile.icon, undefined, 56, 56, 'contain');
                    const item = index.items.get(entry.sourceId);
                    const primary = item ? statKeys.find(k => item.bonus[k] !== undefined) : undefined;
                    drawItemEmblem(tile.emblem, primary, item?.quality ?? 1, !isLit);
                }

                tile.title.string = isLit ? entry.name : '???';
                tile.title.color = color(isLit ? palette.ink : '#536776');
                tile.tag.string = isLit ? '已收录' : '未发现';
                tile.tag.color = color(isLit ? palette.mint : '#485b6a');
            });

            const focus = entries[selectedIdx];
            if (!focus) return;
            const focusLit = lit.has(focus.id);
            const focusKey = tab === 'spirits' ? 'enemy_' + focus.sourceId
                : tab === 'wonders' ? 'weapon_' + focus.sourceId : '';
            if (focusKey) {
                detailEmblem.clear();
                fitSprite(detailIcon, skins.get(focusKey), 68, 68, 'contain');
                detailIcon.color = color(focusLit ? '#ffffff' : '#0f1820');
            } else {
                fitSprite(detailIcon, undefined, 68, 68, 'contain');
                const item = index.items.get(focus.sourceId);
                const primary = item ? statKeys.find(k => item.bonus[k] !== undefined) : undefined;
                drawItemEmblem(detailEmblem, primary, item?.quality ?? 1, !focusLit);
            }

            if (!focusLit) {
                detailTitle.string = '未解锁 · ???';
                detailTitle.color = color(palette.muted);
                detailMeta.string = '解锁条件：' + hints[tab];
                detailMeta.color = color(palette.gold);
                detailDesc.string = '继续挑战夜晚夜市或丹霞赤壁即可收录该图鉴并获得 +1% 伤害与 +1 开局灵气。';
                return;
            }

            detailTitle.string = focus.name;
            detailTitle.color = color(palette.ink);
            if (tab === 'spirits') {
                const enemy = index.enemies.get(focus.sourceId);
                const gradeLabel = enemy?.grade === 'boss' ? '关底 Boss' : enemy?.grade === 'elite' ? '精英幻灵' : '普通幻灵';
                detailMeta.string = enemy ? gradeLabel + '  ·  基础生命 ' + enemy.hp + '  ·  速度 ' + enemy.speed : gradeLabel;
                detailMeta.color = color(enemy?.grade === 'boss' ? palette.red : palette.mint);
                detailDesc.string = '已激活图鉴永久增益：开局灵气 +1，全能伤害 +1%。';
            } else if (tab === 'wonders') {
                const weapon = index.weapons.get(focus.sourceId);
                const redRank = weapon?.ranks[3];
                detailMeta.string = weapon ? '四阶红武 · ' + tagNames[weapon.tag] + '系' : '奇观红武';
                detailMeta.color = color(palette.red);
                detailDesc.string = redRank
                    ? '红阶基础伤害 ' + redRank.damage + ' · 攻速 ' + (1 / redRank.cooldown).toFixed(1) + '/秒 · 射程 ' + redRank.range
                    : '奇观红武已收录。';
            } else {
                const item = index.items.get(focus.sourceId);
                detailMeta.string = item ? (item.grade === 'legend' ? '传说地标信物' : '常规风物 · 品质 ' + item.quality) : '韶城风物';
                detailMeta.color = color(palette.gold);
                detailDesc.string = item
                    ? Object.entries(item.bonus).map(([k, v]) => statNames[k as StatKey] + ' ' + statText(k as StatKey, v!, true)).join('   ')
                    : '';
            }
        }

        render();
    }
}
