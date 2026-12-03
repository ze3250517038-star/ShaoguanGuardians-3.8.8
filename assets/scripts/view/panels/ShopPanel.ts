import { BlockInputEvents, Button, Graphics, Label, Node, Sprite } from 'cc';
import { bondCounts, buildStats, configIndex, statKeys, statNames, tagKeys, tagNames, tierNames, weaponName } from '../../core/Rules';
import type { ShopManager } from '../../core/ShopManager';
import type { Tier } from '../../core/Types';
import type { SkinBank } from '../SkinBank';
import { button, color, control, fitSprite, layer, palette, plate, spriteIcon, statText, textAt, tierColors } from '../UI';
import type { Control } from '../UI';

interface OfferRow {
    bg: Graphics;
    icon: Sprite;
    charm: Graphics;
    title: Label;
    detail: Label;
    lock: Control;
    buy: Control;
}

interface WeaponSlotBtn {
    node: Node;
    bg: Graphics;
    icon: Sprite;
    label: Label;
}

interface BondBadge {
    bg: Graphics;
    label: Label;
}

// 四格货架和六个背包槽在进店时创建。交易只刷新这些节点。
export class ShopPanel {
    private readonly wavePill: Label;
    private readonly coinPill: Label;
    private readonly rollPill: Label;
    private readonly offers: OfferRow[];
    private readonly attributes: Label[];
    private readonly bondBadges: BondBadge[];
    private readonly inventory: Label;
    private readonly weapons: WeaponSlotBtn[];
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
    ) {
        this.selected = shop.owner.weapons[0]?.uid ?? 0;
        this.definitions = configIndex(shop.cfg);

        textAt(root, '东街夜市', 0, 514, 40, palette.ink, 640, 60, true);
        const waveBox = plate(root, '波次标签', -208, 462, 200, 38, '#162d3c', '#386278', 12);
        this.wavePill = textAt(waveBox, '', 0, 0, 18, palette.ink, 184);
        const coinBox = plate(root, '灵气标签', 0, 462, 188, 38, '#282212', '#ffd16688', 12);
        this.coinPill = textAt(coinBox, '', 0, 0, 19, palette.gold, 174);
        const rollBox = plate(root, '刷新标签', 208, 462, 200, 38, '#122e2d', '#5ee8c888', 12);
        this.rollPill = textAt(rollBox, '', 0, 0, 18, palette.mint, 184);

        this.offers = Array.from({ length: 4 }, (_, index) => this.offerRow(index));

        const stats = plate(root, '当前八维属性', 0, -10, 654, 136, '#132635', palette.border, 16);
        this.attributes = statKeys.map((_, i) =>
            textAt(stats, '', (i % 4 - 1.5) * 158, 36 - Math.floor(i / 4) * 32, 18, palette.ink, 152, 26));
        this.bondBadges = tagKeys.map((_, i) => {
            const n = layer(stats, '羁绊胶囊', 146, 28, (i - 1.5) * 158, -38);
            const bg = n.addComponent(Graphics);
            const label = textAt(n, '', 0, 0, 15, palette.muted, 138, 24);
            return { bg, label };
        });

        this.inventory = textAt(root, '', 0, -102, 19, palette.ink);
        this.weapons = Array.from({ length: shop.cfg.rules.maxWeapons }, (_, i) => {
            const x = (i % 3 - 1) * 220;
            const y = -152 - Math.floor(i / 3) * 60;
            const n = layer(root, '武器槽', 210, 52, x, y);
            const bg = n.addComponent(Graphics);
            const btn = n.addComponent(Button);
            btn.target = n;
            btn.transition = Button.Transition.SCALE;
            btn.zoomScale = 0.95;
            btn.duration = 0.08;
            n.on(Button.EventType.CLICK, () => {
                const weapon = this.shop.owner.weapons[i];
                if (weapon) {
                    this.selected = weapon.uid;
                    this.refresh();
                }
            });
            const icon = spriteIcon(n, '武器图标', undefined, -76, 0, 38, 38, 'contain');
            const label = textAt(n, '', 20, 0, 16, palette.ink, 142, 42);
            label.horizontalAlign = Label.HorizontalAlign.LEFT;
            return { node: n, bg, icon, label };
        });

        this.merge = control(root, -156, -286, 294, 56, () => {
            const targetWeapon = this.shop.owner.weapons.find(w => w.uid === this.selected)?.weaponId;
            const result = this.shop.merge(this.selected);
            this.notice.string = result.message;
            this.refresh();
            if (result.awakening) this.showAwakening(result.awakening, targetWeapon);
        }, 21);
        this.sell = control(root, 156, -286, 294, 56, () => {
            this.notice.string = this.shop.sell(this.selected);
            this.refresh();
        }, 21);

        this.notice = textAt(root, '选中库存武器可合成或回收', 0, -346, 19, palette.gold, 645);
        this.roll = control(root, -156, -432, 294, 76, () => {
            this.notice.string = this.shop.roll();
            this.refresh();
        }, 24);
        button(root, '进入下一波', 156, -432, 294, 76, onNext, palette.mint, palette.mintInk, 25, '#9effe8');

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
        textAt(card, '奇观觉醒', 0, 128, 42, palette.red, 580, 56, true);
        this.bannerIcon = spriteIcon(card, '红武图标', undefined, 0, 26, 98, 98, 'contain');
        this.bannerName = textAt(card, '', 0, -56, 30, palette.gold, 600, 52, true);
        button(card, '继续整备', 0, -124, 410, 64, () => { this.banner.active = false; }, '#7a3556', palette.ink, 23, '#ff90aa');
        this.banner.active = false;
        this.refresh();
    }

    private offerRow(index: number): OfferRow {
        const row = layer(this.root, '货格 ' + (index + 1), 654, 76, 0, 376 - index * 86);
        const bg = row.addComponent(Graphics);
        const slotFrame = layer(row, '图标框', 56, 56, -284, 0).addComponent(Graphics);
        slotFrame.fillColor = color('#0c1824cc');
        slotFrame.roundRect(-28, -28, 56, 56, 12);
        slotFrame.fill();
        slotFrame.strokeColor = color('#ffffff22');
        slotFrame.lineWidth = 1.5;
        slotFrame.roundRect(-28, -28, 56, 56, 12);
        slotFrame.stroke();

        const icon = spriteIcon(row, '商品图标', undefined, -284, 0, 46, 46, 'contain');
        const charm = layer(row, '风物徽记', 48, 48, -284, 0).addComponent(Graphics);
        const title = textAt(row, '', -58, 15, 21, palette.ink, 370, 32);
        title.horizontalAlign = Label.HorizontalAlign.LEFT;
        const detail = textAt(row, '', -58, -15, 16, palette.muted, 370, 24);
        detail.horizontalAlign = Label.HorizontalAlign.LEFT;

        const lock = control(row, 114, 0, 88, 52, () => {
            this.shop.toggleLock(index);
            this.refresh();
        }, 18);
        const buy = control(row, 238, 0, 136, 52, () => {
            this.notice.string = this.shop.buy(index);
            this.refresh();
        }, 19);
        return { bg, icon, charm, title, detail, lock, buy };
    }

    private drawCharm(g: Graphics, quality: 1 | 2 | 3, sold: boolean): void {
        g.clear();
        const hex = sold ? '#526270' : quality === 3 ? palette.gold : quality === 2 ? palette.purple : palette.blue;
        g.fillColor = color(hex + '33');
        g.circle(0, 0, 18);
        g.fill();
        g.fillColor = color(hex);
        g.moveTo(0, 14);
        g.lineTo(12, 0);
        g.lineTo(0, -14);
        g.lineTo(-12, 0);
        g.close();
        g.fill();
        g.fillColor = color('#ffffffaa');
        g.circle(-3, 4, 3);
        g.fill();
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
            g.roundRect(-73, -14, 146, 28, 8);
            g.fill();
            g.strokeColor = color(tierStroke);
            g.lineWidth = count >= 2 ? 1.8 : 1.2;
            g.roundRect(-73, -14, 146, 28, 8);
            g.stroke();
            badge.label.string = tagNames[tag] + ' ' + count;
            badge.label.color = color(count >= 4 ? palette.gold : count >= 2 ? palette.mint : palette.muted);
        });

        this.inventory.string = '我的武器  ' + p.weapons.length + ' / ' + cfg.rules.maxWeapons;

        this.offers.forEach((row, i) => {
            const offer = shop.slots[i];
            const weapon = this.definitions.weapons.get(offer.dataId);
            const item = this.definitions.items.get(offer.dataId);
            const tierStyle = tierColors[offer.tier as Tier];
            const bg = row.bg;
            bg.clear();
            bg.fillColor = color('#050a1055');
            bg.roundRect(-327, -41, 654, 76, 15);
            bg.fill();
            bg.fillColor = color(offer.sold ? '#141f2a' : tierStyle.fill);
            bg.roundRect(-327, -38, 654, 76, 15);
            bg.fill();
            bg.strokeColor = color(offer.sold ? '#2a3745' : (offer.locked ? palette.gold : tierStyle.stroke));
            bg.lineWidth = offer.locked ? 2.5 : 2;
            bg.roundRect(-327, -38, 654, 76, 15);
            bg.stroke();

            if (offer.kind === 'weapon') {
                row.charm.clear();
                fitSprite(row.icon, this.skins.get('weapon_' + offer.dataId), 46, 46, 'contain');
                row.icon.color = color(offer.sold ? '#556572' : '#ffffff');
            } else {
                fitSprite(row.icon, undefined, 46, 46, 'contain');
                this.drawCharm(row.charm, item!.quality, offer.sold);
            }

            const name = offer.kind === 'weapon' ? weaponName(cfg, offer.dataId, offer.tier) : item!.name;
            const details = offer.kind === 'weapon' ? tagNames[weapon!.tag] + '武器' : statKeys
                .filter(key => item!.bonus[key] !== undefined)
                .map(key => statNames[key] + statText(key, item!.bonus[key]!, true)).join('   ');

            row.title.string = name + ' · ' + tierNames[offer.tier - 1];
            row.title.color = color(offer.sold ? '#657885' : tierStyle.text);
            row.detail.string = details;
            row.detail.color = color(offer.sold ? '#536470' : palette.muted);
            row.lock.set(offer.locked ? '已锁' : '锁定', !offer.sold,
                offer.locked ? '#6b5222' : '#233b49', offer.locked ? palette.gold : palette.ink,
                offer.locked ? palette.gold : '#3a5d70');
            const state = offer.sold ? '售空' : p.coins < offer.price ? '需 ' + offer.price : '购 ' + offer.price;
            row.buy.set(state, shop.canBuy(i), '#205b4c', palette.ink, shop.canBuy(i) ? palette.mint : undefined);
        });

        this.weapons.forEach((slotBtn, i) => {
            const slot = p.weapons[i];
            const g = slotBtn.bg;
            g.clear();
            if (!slot) {
                g.fillColor = color('#101d28cc');
                g.roundRect(-105, -26, 210, 52, 12);
                g.fill();
                g.strokeColor = color('#253948');
                g.lineWidth = 1.5;
                g.roundRect(-105, -26, 210, 52, 12);
                g.stroke();
                fitSprite(slotBtn.icon, undefined, 38, 38, 'contain');
                slotBtn.label.string = '  空槽';
                slotBtn.label.color = color('#546978');
                return;
            }
            const style = tierColors[slot.tier];
            const selected = slot.uid === this.selected;
            g.fillColor = color(style.fill);
            g.roundRect(-105, -26, 210, 52, 12);
            g.fill();
            g.strokeColor = color(selected ? palette.gold : style.stroke);
            g.lineWidth = selected ? 3 : 1.8;
            g.roundRect(-105, -26, 210, 52, 12);
            g.stroke();
            fitSprite(slotBtn.icon, this.skins.get('weapon_' + slot.weaponId), 38, 38, 'contain');
            slotBtn.label.string = weaponName(cfg, slot.weaponId, slot.tier) + ' · ' + tierNames[slot.tier - 1];
            slotBtn.label.color = color(selected ? '#ffffff' : style.text);
        });

        const slot = p.weapons.find(weapon => weapon.uid === this.selected);
        const canMerge = !!slot && slot.tier < 4
            && p.weapons.filter(w => w.weaponId === slot.weaponId && w.tier === slot.tier).length >= 2;
        this.merge.set(canMerge ? '可合成 · 同名同阶' : '同名同阶合成', canMerge,
            canMerge ? '#542d73' : '#253947', canMerge ? '#ffe89e' : palette.muted,
            canMerge ? '#d6a4ff' : undefined);
        this.sell.set(p.weapons.length <= 1 ? '保留最后一把' : '回收 ' + Math.floor((slot?.paid ?? 0) * .5),
            !!slot && p.weapons.length > 1, '#4c323e', palette.ink, '#825264');
        this.roll.set(shop.fee ? '刷新  ' + shop.fee + ' 灵气' : '免费刷新', shop.canRoll,
            '#254556', shop.freeRolls > 0 ? palette.mint : palette.ink,
            shop.freeRolls > 0 ? palette.mint : '#3d667b');
    }

    private showAwakening(name: string, weaponId?: string): void {
        fitSprite(this.bannerIcon, weaponId ? this.skins.get('weapon_' + weaponId) : undefined, 98, 98, 'contain');
        this.bannerName.string = name;
        this.banner.active = true;
    }
}
