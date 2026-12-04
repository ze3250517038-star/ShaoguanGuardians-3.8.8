import { BlockInputEvents, Button, Graphics, Label, Node, Sprite } from 'cc';
import { bondCounts, buildStats, configIndex, statKeys, statNames, tagKeys, tagNames, tierNames, weaponName } from '../../core/Rules';
import type { ShopManager } from '../../core/ShopManager';
import type { StatKey, Tier } from '../../core/Types';
import type { SkinBank } from '../SkinBank';
import { button, color, control, drawItemEmblem, fitSprite, layer, palette, plate, spriteIcon, statText, textAt, tierColors } from '../UI';
import type { Control } from '../UI';

interface OfferCard {
    bg: Graphics;
    tagLabel: Label;
    icon: Sprite;
    charm: Graphics;
    title: Label;
    detail: Label;
    lock: Control;
    buy: Control;
}

interface WeaponTile {
    node: Node;
    bg: Graphics;
    icon: Sprite;
    emptyMark: Label;
    label: Label;
}

interface BondBadge {
    bg: Graphics;
    label: Label;
}

// 2×2 大卡货架 + 底部单行 6 格紧凑武器栏（土豆兄弟式高对比卡片布局）。
export class ShopPanel {
    private readonly wavePill: Label;
    private readonly coinPill: Label;
    private readonly rollPill: Label;
    private readonly offers: OfferCard[];
    private readonly attributes: Label[];
    private readonly bondBadges: BondBadge[];
    private readonly inventory: Label;
    private readonly selectedInfo: Label;
    private readonly weapons: WeaponTile[];
    private readonly merge: Control;
    private readonly sell: Control;
    private readonly roll: Control;
    private readonly notice: Label;
    private readonly banner: Node;
    private readonly bannerIcon: Sprite;
    private readonly bannerName: Label;
    private readonly definitions: ReturnType<typeof configIndex>;
    private selected: number;

    constructor(
        private readonly root: Node,
        private readonly shop: ShopManager,
        private readonly wave: number,
        private readonly skins: SkinBank,
        onNext: () => void,
        arenaId: string,
    ) {
        this.selected = shop.owner.weapons[0]?.uid ?? 0;
        this.definitions = configIndex(shop.cfg);

        textAt(root, arenaId === 'danxia' ? '丹霞补给站' : '东街夜市', 0, 516, 40, palette.ink, 640, 58, true, true);
        const waveBox = plate(root, '波次标签', -222, 466, 174, 40, '#162d3c', '#386278', 12);
        this.wavePill = textAt(waveBox, '', 0, 0, 17, palette.ink, 160, 28, false, true);
        const coinBox = plate(root, '灵气标签', 0, 466, 224, 44, '#2c2210', '#ffd166aa', 13);
        this.coinPill = textAt(coinBox, '', 0, 0, 22, palette.gold, 208, 34, true, true);
        const rollBox = plate(root, '刷新标签', 222, 466, 174, 40, '#122e2d', '#5ee8c888', 12);
        this.rollPill = textAt(rollBox, '', 0, 0, 17, palette.mint, 160, 28, false, true);

        this.offers = Array.from({ length: 4 }, (_, index) => this.offerCard(index));

        const stats = plate(root, '当前八维属性', 0, -28, 654, 112, '#132635', palette.border, 15);
        this.attributes = statKeys.map((_, i) =>
            textAt(stats, '', (i % 4 - 1.5) * 158, 32 - Math.floor(i / 4) * 28, 17, palette.ink, 152, 24, false, true));
        this.bondBadges = tagKeys.map((_, i) => {
            const n = layer(stats, '羁绊胶囊', 148, 28, (i - 1.5) * 158, -32);
            const bg = n.addComponent(Graphics);
            const label = textAt(n, '', 0, 0, 15, palette.muted, 140, 22, false, true);
            return { bg, label };
        });

        this.inventory = textAt(root, '', -208, -98, 17, palette.muted, 240, 24, false, true);
        this.inventory.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.selectedInfo = textAt(root, '', 90, -98, 16, palette.ink, 456, 24, false, true);
        this.selectedInfo.horizontalAlign = Label.HorizontalAlign.RIGHT;

        this.weapons = Array.from({ length: shop.cfg.rules.maxWeapons }, (_, i) => {
            const x = (i - 2.5) * 109;
            const y = -160;
            const n = layer(root, '武器方格', 100, 98, x, y);
            const bg = n.addComponent(Graphics);
            const btn = n.addComponent(Button);
            btn.target = n;
            btn.transition = Button.Transition.SCALE;
            btn.zoomScale = 0.94;
            btn.duration = 0.08;
            n.on(Button.EventType.CLICK, () => {
                const weapon = this.shop.owner.weapons[i];
                if (weapon) {
                    this.selected = weapon.uid;
                    this.refresh();
                }
            });
            const icon = spriteIcon(n, '武器图标', undefined, 0, 11, 56, 56, 'contain');
            const emptyMark = textAt(n, '+', 0, 4, 24, '#445b6c', 60, 32, false, true);
            const label = textAt(n, '', 0, -33, 13, palette.ink, 94, 22, true, true);
            return { node: n, bg, icon, emptyMark, label };
        });

        this.merge = control(root, -156, -264, 294, 56, () => {
            const targetWeapon = this.shop.owner.weapons.find(w => w.uid === this.selected)?.weaponId;
            const result = this.shop.merge(this.selected);
            this.notice.string = result.message;
            this.refresh();
            if (result.awakening) this.showAwakening(result.awakening, targetWeapon);
        }, 20);
        this.sell = control(root, 156, -264, 294, 56, () => {
            this.notice.string = this.shop.sell(this.selected);
            this.refresh();
        }, 20);

        this.notice = textAt(root, '选中下方武器格可合成或回收', 0, -328, 18, palette.gold, 645, 28, false, true);
        this.roll = control(root, -156, -418, 294, 78, () => {
            this.notice.string = this.shop.roll();
            this.refresh();
        }, 24);
        button(root, '进入下一波', 156, -418, 294, 78, onNext, palette.mint, palette.mintInk, 26, '#a6ffea');

        const shade = plate(root, '觉醒遮罩', 0, 0, 720, 1090, '#09101ae8', '#00000000', 0);
        shade.addComponent(BlockInputEvents);
        this.banner = shade;
        const card = plate(shade, '奇观觉醒', 0, 40, 648, 360, '#301a2d', '#ff6b8b', 20);
        const halo = layer(card, '觉醒光环', 140, 140, 0, 26).addComponent(Graphics);
        halo.fillColor = color('#ff5f822b');
        halo.circle(0, 0, 68);
        halo.fill();
        halo.strokeColor = color('#ffd166aa');
        halo.lineWidth = 2.5;
        halo.circle(0, 0, 56);
        halo.stroke();
        textAt(card, '奇观觉醒', 0, 128, 42, palette.red, 580, 56, true, true);
        this.bannerIcon = spriteIcon(card, '红武图标', undefined, 0, 26, 98, 98, 'contain');
        this.bannerName = textAt(card, '', 0, -56, 30, palette.gold, 600, 52, true, true);
        button(card, '继续整备', 0, -124, 410, 64, () => { this.banner.active = false; }, '#7a3556', palette.ink, 23, '#ff90aa');
        this.banner.active = false;
        this.refresh();
    }

    private offerCard(index: number): OfferCard {
        const col = index % 2;
        const rowIdx = Math.floor(index / 2);
        const x = col === 0 ? -166 : 166;
        const y = rowIdx === 0 ? 344 : 138;
        const card = layer(this.root, '货卡 ' + (index + 1), 318, 192, x, y);
        const bg = card.addComponent(Graphics);

        const tagLabel = textAt(card, '', 0, 77, 14, palette.muted, 290, 22, false, true);

        const pedestal = layer(card, '图标底座', 68, 68, 0, 30).addComponent(Graphics);
        pedestal.fillColor = color('#0b1622dd');
        pedestal.roundRect(-34, -34, 68, 68, 14);
        pedestal.fill();
        pedestal.strokeColor = color('#ffffff26');
        pedestal.lineWidth = 1.6;
        pedestal.roundRect(-34, -34, 68, 68, 14);
        pedestal.stroke();

        const icon = spriteIcon(card, '商品图标', undefined, 0, 30, 54, 54, 'contain');
        const charm = layer(card, '风物徽记', 56, 56, 0, 30).addComponent(Graphics);
        const title = textAt(card, '', 0, -16, 19, palette.ink, 294, 28, true, true);
        const detail = textAt(card, '', 0, -40, 14, palette.mint, 296, 22, false, true);

        const lock = control(card, -100, -72, 86, 38, () => {
            this.shop.toggleLock(index);
            this.refresh();
        }, 16);
        const buy = control(card, 48, -72, 196, 38, () => {
            this.notice.string = this.shop.buy(index);
            this.refresh();
        }, 17);
        return { bg, tagLabel, icon, charm, title, detail, lock, buy };
    }

    private refresh(): void {
        const { shop } = this, p = shop.owner, cfg = shop.cfg;
        if (!p.weapons.some(weapon => weapon.uid === this.selected)) this.selected = p.weapons[0]?.uid ?? 0;

        this.wavePill.string = '第 ' + this.wave + ' 波整备';
        this.coinPill.string = '灵气 ' + p.coins;
        this.rollPill.string = '免费刷新 ' + shop.freeRolls;

        const stats = buildStats(cfg, p, Infinity);
        this.attributes.forEach((label, i) => {
            const key = statKeys[i];
            label.string = statNames[key] + ' ' + statText(key, stats[key], false);
        });

        const counts = bondCounts(cfg, p);
        tagKeys.forEach((tag, i) => {
            const badge = this.bondBadges[i];
            const count = counts[tag];
            const g = badge.bg;
            g.clear();
            const tierFill = count >= 4 ? '#3a2c12' : count >= 2 ? '#143c38' : '#182b3a';
            const tierStroke = count >= 4 ? palette.gold : count >= 2 ? palette.mint : '#2e4a5e';
            g.fillColor = color(tierFill);
            g.roundRect(-74, -14, 148, 28, 8);
            g.fill();
            g.strokeColor = color(tierStroke);
            g.lineWidth = count >= 2 ? 2 : 1.2;
            g.roundRect(-74, -14, 148, 28, 8);
            g.stroke();
            badge.label.string = tagNames[tag] + ' ' + count;
            badge.label.color = color(count >= 4 ? palette.gold : count >= 2 ? palette.mint : palette.muted);
        });

        this.inventory.string = '武器栏  ' + p.weapons.length + ' / ' + cfg.rules.maxWeapons;

        this.offers.forEach((row, i) => {
            const offer = shop.slots[i];
            const weapon = this.definitions.weapons.get(offer.dataId);
            const item = this.definitions.items.get(offer.dataId);
            const tierStyle = tierColors[offer.tier as Tier];
            const bg = row.bg;
            bg.clear();
            bg.fillColor = color('#050a1070');
            bg.roundRect(-159, -100, 318, 192, 16);
            bg.fill();
            bg.fillColor = color(offer.sold ? '#141f2a' : tierStyle.fill);
            bg.roundRect(-159, -96, 318, 192, 16);
            bg.fill();

            const bondTag = weapon?.tag;
            const bondNow = bondTag ? counts[bondTag] : 0;
            const synergy = offer.kind === 'weapon' && !offer.sold && bondTag
                && (bondNow === 1 || bondNow === 3 || bondNow === 5);

            bg.strokeColor = color(offer.sold ? '#2a3745' : (offer.locked || synergy ? palette.gold : tierStyle.stroke));
            bg.lineWidth = offer.locked || synergy ? 3 : 2.2;
            bg.roundRect(-159, -96, 318, 192, 16);
            bg.stroke();

            if (!offer.sold) {
                bg.strokeColor = color('#ffffff1f');
                bg.lineWidth = 1.4;
                bg.moveTo(-142, 94);
                bg.lineTo(142, 94);
                bg.stroke();
            }

            if (offer.kind === 'weapon' && weapon) {
                row.charm.clear();
                fitSprite(row.icon, this.skins.get('weapon_' + offer.dataId), 54, 54, 'contain');
                row.icon.color = color(offer.sold ? '#4c5b67' : '#ffffff');
                row.tagLabel.string = tierNames[offer.tier - 1] + '阶 · ' + tagNames[weapon.tag] + (synergy ? ' ★凑羁绊' : '');
                row.tagLabel.color = color(offer.sold ? '#5b6c79' : synergy ? palette.gold : tierStyle.text);
                const rank = weapon.ranks[offer.tier - 1];
                row.detail.string = '伤 ' + rank.damage + ' · ' + (1 / rank.cooldown).toFixed(1) + '/秒 · 程 ' + rank.range;
                row.detail.color = color(offer.sold ? '#51606b' : palette.muted);
            } else if (item) {
                fitSprite(row.icon, undefined, 54, 54, 'contain');
                const primaryKey = statKeys.find(key => item.bonus[key] !== undefined) as StatKey | undefined;
                drawItemEmblem(row.charm, primaryKey, item.quality, offer.sold);
                row.tagLabel.string = tierNames[offer.tier - 1] + '阶 · 韶关风物';
                row.tagLabel.color = color(offer.sold ? '#5b6c79' : tierStyle.text);
                row.detail.string = statKeys
                    .filter(key => item.bonus[key] !== undefined)
                    .map(key => statNames[key] + ' ' + statText(key, item.bonus[key]!, true)).join(' · ');
                row.detail.color = color(offer.sold ? '#51606b' : '#73f0ac');
            }

            const name = offer.kind === 'weapon' ? weaponName(cfg, offer.dataId, offer.tier) : item!.name;
            row.title.string = name;
            row.title.color = color(offer.sold ? '#657885' : tierStyle.text);
            row.lock.set(offer.locked ? '已锁' : '锁定', !offer.sold,
                offer.locked ? '#6b5222' : '#233b49', offer.locked ? palette.gold : palette.ink,
                offer.locked ? palette.gold : '#3a5d70');
            const state = offer.sold ? '已售空' : p.coins < offer.price ? '灵气不足 ' + offer.price : '购入 ' + offer.price;
            row.buy.set(state, shop.canBuy(i), '#205b4c', palette.ink, shop.canBuy(i) ? palette.mint : undefined);
        });

        this.weapons.forEach((slotBtn, i) => {
            const slot = p.weapons[i];
            const g = slotBtn.bg;
            g.clear();
            if (!slot) {
                g.fillColor = color('#0f1c27cc');
                g.roundRect(-50, -49, 100, 98, 13);
                g.fill();
                g.strokeColor = color('#263a49');
                g.lineWidth = 1.6;
                g.roundRect(-50, -49, 100, 98, 13);
                g.stroke();
                fitSprite(slotBtn.icon, undefined, 56, 56, 'contain');
                slotBtn.emptyMark.node.active = true;
                slotBtn.label.string = '空槽';
                slotBtn.label.color = color('#4d6272');
                return;
            }
            const style = tierColors[slot.tier];
            const selected = slot.uid === this.selected;
            g.fillColor = color(style.fill);
            g.roundRect(-50, -49, 100, 98, 13);
            g.fill();
            g.strokeColor = color(selected ? palette.gold : style.stroke);
            g.lineWidth = selected ? 3.2 : 2;
            g.roundRect(-50, -49, 100, 98, 13);
            g.stroke();
            slotBtn.emptyMark.node.active = false;
            fitSprite(slotBtn.icon, this.skins.get('weapon_' + slot.weaponId), 56, 56, 'contain');
            slotBtn.label.string = weaponName(cfg, slot.weaponId, slot.tier);
            slotBtn.label.color = color(selected ? '#ffffff' : style.text);
        });

        const slot = p.weapons.find(weapon => weapon.uid === this.selected);
        if (slot) {
            const def = this.definitions.weapons.get(slot.weaponId)!;
            const rank = def.ranks[slot.tier - 1];
            this.selectedInfo.string = weaponName(cfg, slot.weaponId, slot.tier)
                + '·' + tierNames[slot.tier - 1]
                + '  伤' + rank.damage + '  ' + (1 / rank.cooldown).toFixed(1) + '/秒';
            this.selectedInfo.color = color(tierColors[slot.tier].text);
        } else {
            this.selectedInfo.string = '';
        }

        const canMerge = !!slot && slot.tier < 4
            && p.weapons.filter(w => w.weaponId === slot.weaponId && w.tier === slot.tier).length >= 2;
        this.merge.set(canMerge ? '★ 同名同阶合成' : '同名同阶合成', canMerge,
            canMerge ? '#542d73' : '#253947', canMerge ? '#ffe89e' : palette.muted,
            canMerge ? '#d6a4ff' : undefined);
        this.sell.set(p.weapons.length <= 1 ? '保留最后一把' : '回收 +' + Math.floor((slot?.paid ?? 0) * .5),
            !!slot && p.weapons.length > 1, '#4c323e', palette.ink, '#825264');
        this.roll.set(shop.fee ? '刷新货架  ' + shop.fee + ' 灵气' : '免费刷新货架', shop.canRoll,
            '#254556', shop.freeRolls > 0 ? palette.mint : palette.ink,
            shop.freeRolls > 0 ? palette.mint : '#3d667b');
    }

    private showAwakening(name: string, weaponId?: string): void {
        fitSprite(this.bannerIcon, weaponId ? this.skins.get('weapon_' + weaponId) : undefined, 98, 98, 'contain');
        this.bannerName.string = name;
        this.banner.active = true;
    }
}
