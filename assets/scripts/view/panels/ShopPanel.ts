import { BlockInputEvents, Button, Graphics, Label, Node, Sprite } from 'cc';
import { bondCounts, buildStats, configIndex, nextWaveIntel, statKeys, statNames, tagKeys, tagNames, tierNames, weaponName } from '../../core/Rules';
import type { ShopManager } from '../../core/ShopManager';
import type { StatKey, Tier } from '../../core/Types';
import type { SoundCue } from '../../platform/AudioManager';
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
    mergeBadge: Label;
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
    private readonly bondTriggers: BondBadge[];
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
        private readonly onCue?: (cue: SoundCue) => void,
        private readonly onMutate?: () => void,
    ) {
        this.selected = shop.owner.weapons[0]?.uid ?? 0;
        this.definitions = configIndex(shop.cfg);

        textAt(root, arenaId === 'danxia' ? '丹霞补给站' : '东街夜市', 0, 518, 38, palette.ink, 640, 52, true, true);
        const waveBox = plate(root, '波次标签', -222, 468, 174, 40, '#162d3c', '#386278', 12);
        this.wavePill = textAt(waveBox, '', 0, 0, 17, palette.ink, 160, 28, false, true);
        const coinBox = plate(root, '灵气标签', 0, 468, 224, 42, '#2c2210', '#ffd166aa', 13);
        this.coinPill = textAt(coinBox, '', 0, 0, 22, palette.gold, 208, 32, true, true);
        const rollBox = plate(root, '刷新标签', 222, 468, 174, 40, '#122e2d', '#5ee8c888', 12);
        this.rollPill = textAt(rollBox, '', 0, 0, 17, palette.mint, 160, 28, false, true);

        const intel = nextWaveIntel(shop.cfg, arenaId, this.wave);
        const intelStyle = intel?.grade === 'boss'
            ? { fill: '#2f1320', stroke: '#ff6b8bcc', accent: '#ff6b8b', head: '#ffd8e0', tip: '#ffb3c4' }
            : intel?.grade === 'elite'
                ? { fill: '#2b2110', stroke: '#ffd166cc', accent: '#ffd166', head: '#ffe9a6', tip: '#e6cfa0' }
                : { fill: '#112836', stroke: '#5ee8c899', accent: '#5ee8c8', head: '#d8fff6', tip: '#9cb7c1' };
        const intelBox = plate(root, '下一波情报条', 0, 414, 654, 54, intelStyle.fill, intelStyle.stroke, 12);
        const intelBar = layer(intelBox, '情报色条', 6, 36, -314, 0).addComponent(Graphics);
        intelBar.fillColor = color(intelStyle.accent);
        intelBar.roundRect(-3, -18, 6, 36, 3);
        intelBar.fill();
        const intelHead = textAt(intelBox, intel ? intel.headline : '守卫整备 · 准备迎战', 8, 12, 16, intelStyle.head, 608, 22, true, true);
        intelHead.horizontalAlign = Label.HorizontalAlign.LEFT;
        const intelTip = textAt(intelBox, intel ? intel.tip : '挑选合适武器与风物强化阵容', 8, -12, 14, intelStyle.tip, 608, 20, false, true);
        intelTip.horizontalAlign = Label.HorizontalAlign.LEFT;

        this.offers = Array.from({ length: 4 }, (_, index) => this.offerCard(index));

        const stats = plate(root, '当前八维属性', 0, -80, 654, 134, '#132635', palette.border, 15);
        this.attributes = statKeys.map((_, i) =>
            textAt(stats, '', (i % 4 - 1.5) * 158, 46 - Math.floor(i / 4) * 26, 17, palette.ink, 152, 22, false, true));
        this.bondBadges = tagKeys.map((_, i) => {
            const n = layer(stats, '羁绊胶囊', 148, 28, (i - 1.5) * 158, -12);
            const bg = n.addComponent(Graphics);
            const label = textAt(n, '', 0, 0, 15, palette.muted, 140, 22, false, true);
            return { bg, label };
        });
        this.bondTriggers = [-160, 160].map(x => {
            const n = layer(stats, '四件触发说明', 306, 24, x, -45);
            const bg = n.addComponent(Graphics);
            const label = textAt(n, '', 0, 0, 13, palette.muted, 294, 20, false, true);
            return { bg, label };
        });

        this.inventory = textAt(root, '', -224, -164, 17, palette.muted, 200, 24, false, true);
        this.inventory.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.selectedInfo = textAt(root, '', 104, -164, 16, palette.ink, 432, 24, false, true);
        this.selectedInfo.horizontalAlign = Label.HorizontalAlign.RIGHT;

        this.weapons = Array.from({ length: shop.cfg.rules.maxWeapons }, (_, i) => {
            const x = (i - 2.5) * 109;
            const y = -228;
            const n = layer(root, '武器方格', 100, 96, x, y);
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
            const icon = spriteIcon(n, '武器图标', undefined, 0, 8, 50, 50, 'contain');
            const emptyMark = textAt(n, '+', 0, 4, 24, '#445b6c', 60, 32, false, true);
            const mergeBadge = textAt(n, '可合', 26, 36, 12, '#ffe89e', 44, 18, true, true);
            mergeBadge.node.active = false;
            const label = textAt(n, '', 0, -33, 13, palette.ink, 94, 22, true, true);
            return { node: n, bg, icon, emptyMark, mergeBadge, label };
        });

        this.merge = control(root, -156, -326, 294, 54, () => {
            const targetWeapon = this.shop.owner.weapons.find(w => w.uid === this.selected)?.weaponId;
            const result = this.shop.merge(this.selected);
            this.notice.string = result.message;
            if (result.awakening) this.onCue?.('red');
            else if (result.message.startsWith('合成成功')) this.onCue?.('buy');
            this.refresh();
            if (result.awakening || result.message.startsWith('合成成功')) this.onMutate?.();
            if (result.awakening) this.showAwakening(result.awakening, targetWeapon);
        }, 20);
        this.sell = control(root, 156, -326, 294, 54, () => {
            const msg = this.shop.sell(this.selected);
            this.notice.string = msg;
            if (msg.startsWith('回收获得')) {
                this.onCue?.('buy');
                this.onMutate?.();
            }
            this.refresh();
        }, 20);

        this.notice = textAt(root, '选中下方武器格可合成或回收', 0, -376, 18, palette.gold, 645, 26, false, true);
        this.roll = control(root, -156, -434, 294, 74, () => {
            const msg = this.shop.roll();
            this.notice.string = msg;
            if (msg === '货架已刷新') {
                this.onCue?.('buy');
                this.onMutate?.();
            }
            this.refresh();
        }, 24);
        button(root, '进入下一波', 156, -434, 294, 74, onNext, palette.mint, palette.mintInk, 26, '#a6ffea');

        const shade = layer(root, '觉醒遮罩', 2400, 2400, 0, 0);
        const shadeBg = shade.addComponent(Graphics);
        shadeBg.fillColor = color('#09101ae8');
        shadeBg.rect(-1200, -1200, 2400, 2400);
        shadeBg.fill();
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
        const y = rowIdx === 0 ? 286 : 90;
        const card = layer(this.root, '货卡 ' + (index + 1), 318, 186, x, y);
        const bg = card.addComponent(Graphics);

        const tagLabel = textAt(card, '', 0, 75, 14, palette.muted, 296, 20, false, true);

        const pedestal = layer(card, '图标底座', 58, 58, 0, 35).addComponent(Graphics);
        pedestal.fillColor = color('#0b1622dd');
        pedestal.roundRect(-29, -29, 58, 58, 12);
        pedestal.fill();
        pedestal.strokeColor = color('#ffffff26');
        pedestal.lineWidth = 1.6;
        pedestal.roundRect(-29, -29, 58, 58, 12);
        pedestal.stroke();

        const icon = spriteIcon(card, '商品图标', undefined, 0, 35, 48, 48, 'contain');
        const charm = layer(card, '风物徽记', 50, 50, 0, 35).addComponent(Graphics);
        const title = textAt(card, '', 0, -9, 19, palette.ink, 298, 26, true, true);
        const detail = textAt(card, '', 0, -34, 14, palette.mint, 300, 22, false, true);

        const lock = control(card, -100, -70, 86, 38, () => {
            this.shop.toggleLock(index);
            this.refresh();
            this.onMutate?.();
        }, 16);
        const buy = control(card, 48, -70, 196, 38, () => {
            const slot = this.shop.slots[index];
            if (!slot || slot.sold) return;
            const p = this.shop.owner;
            if (p.weapons.length >= this.shop.cfg.rules.maxWeapons && this.shop.mergeTarget(index)) {
                const res = this.shop.buyAndMerge(index);
                this.notice.string = res.message;
                if (res.ok) {
                    this.onCue?.(res.awakening ? 'red' : 'buy');
                    this.selected = res.targetUid ?? this.selected;
                    this.refresh();
                    this.onMutate?.();
                    if (res.awakening) this.showAwakening(res.awakening, slot.dataId);
                } else {
                    this.refresh();
                }
                return;
            }
            const beforeCount = p.weapons.length;
            const msg = this.shop.buy(index);
            this.notice.string = msg;
            if (this.shop.slots[index]?.sold) {
                this.onCue?.('buy');
                if (p.weapons.length > beforeCount) {
                    this.selected = p.weapons[p.weapons.length - 1].uid;
                }
                this.onMutate?.();
            }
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

        const triggers: readonly { text: string; active: boolean; accent: string; fill: string }[] = [
            {
                text: '校园4件: 移满追加一击' + (counts.campus >= 4 ? ' ✓' : ''),
                active: counts.campus >= 4,
                accent: palette.mint,
                fill: '#133b37',
            },
            {
                text: '山野4件: 击退撞壁碎岩' + (counts.mountain >= 4 ? ' ✓' : ''),
                active: counts.mountain >= 4,
                accent: palette.gold,
                fill: '#382c12',
            },
        ];
        triggers.forEach((item, i) => {
            const box = this.bondTriggers[i];
            const g = box.bg;
            g.clear();
            g.fillColor = color(item.active ? item.fill : '#0f202c');
            g.roundRect(-153, -12, 306, 24, 7);
            g.fill();
            g.strokeColor = color(item.active ? item.accent : '#294456');
            g.lineWidth = item.active ? 1.8 : 1;
            g.roundRect(-153, -12, 306, 24, 7);
            g.stroke();
            box.label.string = item.text;
            box.label.color = color(item.active ? item.accent : palette.muted);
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
            bg.roundRect(-159, -97, 318, 186, 16);
            bg.fill();
            bg.fillColor = color(offer.sold ? '#141f2a' : tierStyle.fill);
            bg.roundRect(-159, -93, 318, 186, 16);
            bg.fill();

            const fullSlots = p.weapons.length >= cfg.rules.maxWeapons;
            const mergeSlot = offer.kind === 'weapon' && !offer.sold ? shop.mergeTarget(i) : undefined;
            const canBuyMerge = fullSlots && !!mergeSlot;
            const bondTag = weapon?.tag;
            const bondNow = bondTag ? counts[bondTag] : 0;
            const synergy = offer.kind === 'weapon' && !offer.sold && bondTag
                && (bondNow === 1 || bondNow === 3 || bondNow === 5);
            const canMergeOffer = offer.kind === 'weapon' && !offer.sold && offer.tier < 4
                && p.weapons.some(w => w.weaponId === offer.dataId && w.tier === offer.tier);

            bg.strokeColor = color(offer.sold ? '#2a3745' : (canBuyMerge || canMergeOffer) ? '#d6a4ff' : (offer.locked || synergy ? palette.gold : tierStyle.stroke));
            bg.lineWidth = (canBuyMerge || canMergeOffer) ? 3.2 : offer.locked || synergy ? 3 : 2.2;
            bg.roundRect(-159, -93, 318, 186, 16);
            bg.stroke();

            if (!offer.sold) {
                bg.strokeColor = color('#ffffff1f');
                bg.lineWidth = 1.4;
                bg.moveTo(-142, 91);
                bg.lineTo(142, 91);
                bg.stroke();
            }

            if (offer.kind === 'weapon' && weapon) {
                row.charm.clear();
                fitSprite(row.icon, this.weaponSkin(offer.dataId, offer.tier as Tier), 48, 48, 'contain');
                row.icon.color = color(offer.sold ? '#4c5b67' : '#ffffff');
                const badgeSuffix = canBuyMerge
                    ? (synergy ? ' ★可购买并合成·凑羁绊' : ' ★可购买并合成')
                    : canMergeOffer && synergy ? ' ★可合成·凑羁绊'
                        : canMergeOffer ? ' ★可合成'
                            : synergy ? ' ★凑羁绊' : '';
                row.tagLabel.string = tierNames[offer.tier - 1] + '阶 · ' + tagNames[weapon.tag] + badgeSuffix;
                row.tagLabel.color = color(offer.sold ? '#5b6c79' : (canBuyMerge || canMergeOffer) ? '#ffe89e' : synergy ? palette.gold : tierStyle.text);
                if (canBuyMerge) {
                    const nextTier = (offer.tier + 1) as Tier;
                    row.detail.string = '升至' + tierNames[nextTier - 1] + '阶 · ' + weaponName(cfg, offer.dataId, nextTier);
                    row.detail.color = color(nextTier === 4 ? '#ff90aa' : '#e2b8ff');
                } else if (!offer.sold && offer.hint) {
                    row.detail.string = offer.hint;
                    row.detail.color = color('#9effe8');
                } else {
                    const rank = weapon.ranks[offer.tier - 1];
                    row.detail.string = '伤 ' + rank.damage + ' · ' + (1 / rank.cooldown).toFixed(1) + '/秒 · 程 ' + rank.range;
                    row.detail.color = color(offer.sold ? '#51606b' : palette.muted);
                }
            } else if (item) {
                fitSprite(row.icon, undefined, 48, 48, 'contain');
                const primaryKey = statKeys.find(key => item.bonus[key] !== undefined) as StatKey | undefined;
                drawItemEmblem(row.charm, primaryKey, item.quality, offer.sold);
                row.tagLabel.string = tierNames[offer.tier - 1] + '阶 · 韶关风物';
                row.tagLabel.color = color(offer.sold ? '#5b6c79' : tierStyle.text);
                if (!offer.sold && offer.hint) {
                    row.detail.string = offer.hint;
                    row.detail.color = color('#9effe8');
                } else {
                    row.detail.string = statKeys
                        .filter(key => item.bonus[key] !== undefined)
                        .map(key => statNames[key] + ' ' + statText(key, item.bonus[key]!, true)).join(' · ');
                    row.detail.color = color(offer.sold ? '#51606b' : '#73f0ac');
                }
            }

            const name = offer.kind === 'weapon' ? weaponName(cfg, offer.dataId, offer.tier) : item!.name;
            row.title.string = name;
            row.title.color = color(offer.sold ? '#657885' : tierStyle.text);
            row.lock.set(offer.locked ? '已锁' : '锁定', !offer.sold,
                offer.locked ? '#6b5222' : '#233b49', offer.locked ? palette.gold : palette.ink,
                offer.locked ? palette.gold : '#3a5d70');
            if (canBuyMerge) {
                const canAffordMerge = shop.canBuyAndMerge(i);
                const state = p.coins < offer.price ? '灵气不足 ' + offer.price : '购买并合成 ' + offer.price;
                row.buy.set(state, canAffordMerge, '#542d73', '#ffe89e', canAffordMerge ? '#d6a4ff' : undefined);
            } else {
                const state = offer.sold ? '已售空' : p.coins < offer.price ? '灵气不足 ' + offer.price : '购入 ' + offer.price;
                row.buy.set(state, shop.canBuy(i), '#205b4c', palette.ink, shop.canBuy(i) ? palette.mint : undefined);
            }
        });

        this.weapons.forEach((slotBtn, i) => {
            const slot = p.weapons[i];
            const g = slotBtn.bg;
            g.clear();
            if (!slot) {
                g.fillColor = color('#0f1c27cc');
                g.roundRect(-50, -48, 100, 96, 13);
                g.fill();
                g.strokeColor = color('#263a49');
                g.lineWidth = 1.6;
                g.roundRect(-50, -48, 100, 96, 13);
                g.stroke();
                fitSprite(slotBtn.icon, undefined, 50, 50, 'contain');
                slotBtn.emptyMark.node.active = true;
                slotBtn.mergeBadge.node.active = false;
                slotBtn.label.string = '空槽';
                slotBtn.label.color = color('#4d6272');
                return;
            }
            const style = tierColors[slot.tier];
            const selected = slot.uid === this.selected;
            const pairMergeable = slot.tier < 4
                && p.weapons.filter(w => w.weaponId === slot.weaponId && w.tier === slot.tier).length >= 2;
            g.fillColor = color(style.fill);
            g.roundRect(-50, -48, 100, 96, 13);
            g.fill();
            g.strokeColor = color(selected ? palette.gold : pairMergeable ? '#c894ff' : style.stroke);
            g.lineWidth = selected ? 3.2 : pairMergeable ? 2.6 : 2;
            g.roundRect(-50, -48, 100, 96, 13);
            g.stroke();
            slotBtn.emptyMark.node.active = false;
            slotBtn.mergeBadge.node.active = pairMergeable;
            fitSprite(slotBtn.icon, this.weaponSkin(slot.weaponId, slot.tier), 50, 50, 'contain');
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

    private weaponSkin(weaponId: string, tier: Tier) {
        return (tier === 4 ? this.skins.get('weapon_' + weaponId + '_red') : undefined)
            ?? this.skins.get('weapon_' + weaponId);
    }

    private showAwakening(name: string, weaponId?: string): void {
        fitSprite(this.bannerIcon, weaponId ? this.weaponSkin(weaponId, 4) : undefined, 98, 98, 'contain');
        this.bannerName.string = name;
        this.banner.active = true;
    }
}
