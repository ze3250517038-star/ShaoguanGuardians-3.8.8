import type { Config, PlayerState, Random, ShopItem, ShopSnapshot, Tier, WeaponData, WeaponSlot, StatKey } from './Types';
import { addBonus, bondCounts, buildStats, clamp, configIndex, pick, statKeys, tierNames, weaponName } from './Rules';
export interface MergeResult {
    message: string;
    awakening?: string;
}
export interface BuyMergeResult {
    ok: boolean;
    message: string;
    awakening?: string;
    targetUid?: number;
}
const GUIDE_HINTS: Record<string, string> = {
    pass: '攻速+10% · 提升冰咖连射频率',
    oyster: '生命+10 · 容错更稳防暴毙',
    poems: '伤害+10% · 放大全武器输出',
    tea: '回血+0.55 · 持续续航少吃伤',
    ticket: '气运+4 · 波末生息滚雪球',
    sandals: '移速+12 · 拉扯走位更轻松',
    fan: '暴击+4.5% · 拼运气爆高伤',
    strap: '身法+4 · 减伤闪避双提升',
};
// 单个玩家的波间摊位。联机时房主为每位玩家创建一个实例，校验购买、合成和价格。
export class ShopManager {
    slots: ShopItem[] = [];
    freeRolls = 0;
    paidRolls = 0;
    private wave = 0;
    private trading = false;
    private serial: number;
    private readonly definitions: ReturnType<typeof configIndex>;
    constructor(readonly cfg: Config, readonly owner: PlayerState,
        private readonly unlock: (page: 'local' | 'wonders', id: string) => boolean,
        private readonly rng: Random = Math.random,
        private guideFirstShop = false) {
        this.serial = Math.max(0, ...owner.weapons.map(w => w.uid));
        this.definitions = configIndex(cfg);
    }
    open(wave: number): void {
        if (wave <= this.wave)
            return;
        this.wave = wave;
        this.trading = true;
        this.freeRolls = 0;
        this.paidRolls = 0;
        if (wave === 1 && this.guideFirstShop && this.owner.characterId === 'student') {
            this.guideFirstShop = false;
            this.stockGuidedFirstShop();
            return;
        }
        this.guideFirstShop = false;
        this.restock();
    }
    close(): void { this.trading = false; }
    exportState(): ShopSnapshot {
        return {
            wave: this.wave,
            slots: this.slots.map(s => ({ ...s })),
            freeRolls: this.freeRolls,
            paidRolls: this.paidRolls,
            serial: this.serial,
        };
    }
    restoreState(snap: ShopSnapshot): void {
        this.wave = snap.wave;
        this.slots = snap.slots.map(s => ({ ...s }));
        this.freeRolls = snap.freeRolls;
        this.paidRolls = snap.paidRolls;
        this.serial = Math.max(snap.serial, ...this.owner.weapons.map(w => w.uid));
        this.trading = true;
        this.guideFirstShop = false;
    }
    get fee(): number { return this.freeRolls ? 0 : this.cfg.rules.rerollBase + this.paidRolls * this.cfg.rules.rerollStep; }
    get canRoll(): boolean {
        return this.trading && this.owner.coins >= this.fee && this.slots.some(slot => !slot.locked || slot.sold);
    }
    canBuy(index: number): boolean {
        const slot = this.slots[index];
        return this.trading && !!slot && !slot.sold && this.owner.coins >= slot.price
            && (slot.kind !== 'weapon' || this.owner.weapons.length < this.cfg.rules.maxWeapons);
    }
    mergeTarget(index: number): WeaponSlot | undefined {
        const slot = this.slots[index];
        if (!slot || slot.sold || slot.kind !== 'weapon')
            return undefined;
        return this.owner.weapons.find(w => w.weaponId === slot.dataId && w.tier === slot.tier && w.tier < 4);
    }
    canBuyAndMerge(index: number): boolean {
        const slot = this.slots[index];
        return this.trading && !!slot && !slot.sold && slot.kind === 'weapon'
            && this.owner.weapons.length >= this.cfg.rules.maxWeapons
            && this.owner.coins >= slot.price && !!this.mergeTarget(index);
    }
    buyAndMerge(index: number): BuyMergeResult {
        const s = this.slots[index], p = this.owner;
        if (!this.trading)
            return { ok: false, message: '商店未开放' };
        if (!s || s.sold)
            return { ok: false, message: '这个格子已经售空' };
        if (s.kind !== 'weapon')
            return { ok: false, message: '该商品不可合成' };
        if (p.weapons.length < this.cfg.rules.maxWeapons)
            return { ok: false, message: '武器槽未满，可直接购入' };
        const target = this.mergeTarget(index);
        if (!target)
            return { ok: false, message: '需要同阶同名武器才可购买并合成' };
        if (p.coins < s.price)
            return { ok: false, message: '灵气不足' };
        const oldMax = buildStats(this.cfg, p, Infinity).maxHp;
        p.coins -= s.price;
        target.tier = (target.tier + 1) as Tier;
        target.paid += s.price;
        target.cooldown = 0;
        s.sold = true;
        s.locked = false;
        this.adjustHp(oldMax);
        const name = weaponName(this.cfg, target.weaponId, target.tier);
        const unlocked = target.tier === 4 && this.unlock('wonders', target.weaponId);
        if (this.slots.every(slot => slot.sold))
            this.freeRolls++;
        const allSold = this.slots.every(slot => slot.sold);
        const message = '合成成功 · ' + name + ' · ' + tierNames[target.tier - 1] + '阶'
            + (allSold ? '，四格售空，下次刷新免费' : '');
        return { ok: true, message, awakening: unlocked ? name : undefined, targetUid: target.uid };
    }
    toggleLock(index: number): void {
        const s = this.slots[index];
        if (this.trading && s && !s.sold)
            s.locked = !s.locked;
    }
    roll(): string {
        if (!this.trading)
            return '商店未开放';
        if (this.slots.every(s => s.locked && !s.sold))
            return '请先解锁一个格子';
        if (this.owner.coins < this.fee)
            return '灵气不足';
        this.owner.coins -= this.fee;
        if (this.freeRolls)
            this.freeRolls--;
        else
            this.paidRolls++;
        this.restock();
        return '货架已刷新';
    }
    buy(index: number): string {
        const s = this.slots[index], p = this.owner;
        if (!this.trading || !s || s.sold)
            return '这个格子已经售空';
        if (p.coins < s.price)
            return '灵气不足';
        if (s.kind === 'weapon' && p.weapons.length >= this.cfg.rules.maxWeapons)
            return '六格已满，先合成或回收';
        const oldMax = buildStats(this.cfg, p, Infinity).maxHp;
        if (s.kind === 'weapon') {
            p.weapons.push({ uid: ++this.serial, weaponId: s.dataId, tier: s.tier, paid: s.price, cooldown: 0 });
            this.adjustHp(oldMax);
        }
        else {
            const item = this.definitions.items.get(s.dataId)!;
            addBonus(this.cfg, p, item.bonus);
            this.unlock('local', item.id);
        }
        p.coins -= s.price;
        s.sold = true;
        s.locked = false;
        if (this.slots.every(slot => slot.sold))
            this.freeRolls++;
        return this.slots.every(slot => slot.sold) ? '四格售空，下次刷新免费' : '已购入';
    }
    merge(uid: number): MergeResult {
        const p = this.owner, a = p.weapons.find(w => w.uid === uid);
        if (!this.trading || !a || a.tier === 4)
            return { message: '这把武器无法再合成' };
        const b = p.weapons.find(w => w.uid !== uid && w.weaponId === a.weaponId && w.tier === a.tier);
        if (!b)
            return { message: '需要第二把同名同阶武器' };
        const before = buildStats(this.cfg, p, Infinity).maxHp;
        a.tier = (a.tier + 1) as Tier;
        a.paid += b.paid;
        a.cooldown = 0;
        p.weapons.splice(p.weapons.indexOf(b), 1);
        this.adjustHp(before);
        const name = weaponName(this.cfg, a.weaponId, a.tier);
        const unlocked = a.tier === 4 && this.unlock('wonders', a.weaponId);
        const message = '合成成功 · ' + name + ' · ' + tierNames[a.tier - 1] + '阶';
        return unlocked ? { message, awakening: name } : { message };
    }
    sell(uid: number): string {
        const p = this.owner, idx = p.weapons.findIndex(w => w.uid === uid);
        if (!this.trading || idx < 0)
            return '没有选中武器';
        if (p.weapons.length <= 1)
            return '至少保留一把武器';
        const before = buildStats(this.cfg, p, Infinity).maxHp;
        const [old] = p.weapons.splice(idx, 1);
        const refund = Math.floor(old.paid * 0.5);
        p.coins += refund;
        this.adjustHp(before);
        return '回收获得 ' + refund + ' 灵气';
    }
    choices(): StatKey[] {
        const bag = [...statKeys];
        return Array.from({ length: 4 }, () => bag.splice(Math.floor(this.rng() * bag.length), 1)[0]);
    }
    // 普通盲盒给局内强化。普通风物首次购买才亮，传说只在金盒里亮。
    openBox(gold: boolean): string | undefined {
        const p = this.owner;
        if (gold ? p.goldBoxes <= 0 : p.normalBoxes <= 0)
            return undefined;
        const item = pick(gold ? this.definitions.legends : this.definitions.regular, this.rng);
        if (gold) {
            p.goldBoxes--;
            this.unlock('local', item.id);
        }
        else
            p.normalBoxes--;
        addBonus(this.cfg, p, item.bonus);
        return item.name;
    }
    private adjustHp(previous: number): void {
        const p = this.owner, max = buildStats(this.cfg, p, Infinity).maxHp;
        p.hp = Math.min(max, p.hp + Math.max(0, max - previous));
    }
    private stockGuidedFirstShop(): void {
        const coffee = this.definitions.weapons.get('coffee')!;
        const book = this.definitions.weapons.get('book')!;
        const pool = this.definitions.regularItems[0].filter(item => item.price <= 8);
        const firstIdx = Math.floor(this.rng() * pool.length);
        const firstItem = pool[firstIdx];
        const secondItem = pool[(firstIdx + 1 + Math.floor(this.rng() * Math.max(1, pool.length - 1))) % pool.length];
        this.slots = [
            { kind: 'weapon', dataId: coffee.id, tier: 1, price: coffee.ranks[0].price, sold: false, locked: false, hint: '远程穿透连射 · 走位风筝路线' },
            { kind: 'weapon', dataId: book.id, tier: 1, price: book.ranks[0].price, sold: false, locked: false, hint: '近身护体击退 · 稳守防围攻' },
            { kind: 'item', dataId: firstItem.id, tier: 1, price: firstItem.price, sold: false, locked: false, hint: GUIDE_HINTS[firstItem.id] ?? '开局高性价比补强' },
            { kind: 'item', dataId: secondItem.id, tier: 1, price: secondItem.price, sold: false, locked: false, hint: GUIDE_HINTS[secondItem.id] ?? '开局高性价比补强' },
        ];
    }
    private restock(): void {
        this.slots = Array.from({ length: 4 }, (_, i) => {
            const s = this.slots[i];
            return s && s.locked && !s.sold ? s : this.makeOffer();
        });
    }
    private weightedWeapon(): WeaponData {
        const counts = bondCounts(this.cfg, this.owner);
        const weights = this.cfg.weapons.map(w => 1 + counts[w.tag] * 0.45);
        let target = this.rng() * weights.reduce((a, b) => a + b, 0);
        for (let i = 0; i < weights.length; i++) {
            target -= weights[i];
            if (target < 0)
                return this.cfg.weapons[i];
        }
        return this.cfg.weapons[this.cfg.weapons.length - 1];
    }
    private makeOffer(): ShopItem {
        const quality = clamp(this.wave * .011 + this.owner.base.luckHarvest * .0025, 0, .48);
        const r = this.rng();
        const tier: Tier = r < quality * .16 ? 3 : r < quality ? 2 : 1;
        if (this.rng() < .64) {
            const w = this.weightedWeapon();
            return { kind: 'weapon', dataId: w.id, tier, price: w.ranks[tier - 1].price, sold: false, locked: false };
        }
        const item = pick(this.definitions.regularItems[tier - 1], this.rng);
        return { kind: 'item', dataId: item.id, tier, price: item.price, sold: false, locked: false };
    }
}
