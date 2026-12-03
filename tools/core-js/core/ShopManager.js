"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ShopManager = void 0;
const Rules_1 = require("./Rules");
// 单个玩家的波间摊位。联机时房主为每位玩家创建一个实例，校验购买、合成和价格。
class ShopManager {
    constructor(cfg, owner, unlock, rng = Math.random) {
        this.cfg = cfg;
        this.owner = owner;
        this.unlock = unlock;
        this.rng = rng;
        this.slots = [];
        this.freeRolls = 0;
        this.paidRolls = 0;
        this.wave = 0;
        this.trading = false;
        this.serial = Math.max(0, ...owner.weapons.map(w => w.uid));
        this.definitions = (0, Rules_1.configIndex)(cfg);
    }
    open(wave) {
        if (wave <= this.wave)
            return;
        this.wave = wave;
        this.trading = true;
        this.freeRolls = 0;
        this.paidRolls = 0;
        this.restock();
    }
    close() { this.trading = false; }
    get fee() { return this.freeRolls ? 0 : this.cfg.rules.rerollBase + this.paidRolls * this.cfg.rules.rerollStep; }
    get canRoll() {
        return this.trading && this.owner.coins >= this.fee && this.slots.some(slot => !slot.locked || slot.sold);
    }
    canBuy(index) {
        const slot = this.slots[index];
        return this.trading && !!slot && !slot.sold && this.owner.coins >= slot.price
            && (slot.kind !== 'weapon' || this.owner.weapons.length < this.cfg.rules.maxWeapons);
    }
    toggleLock(index) {
        const s = this.slots[index];
        if (this.trading && s && !s.sold)
            s.locked = !s.locked;
    }
    roll() {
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
    buy(index) {
        const s = this.slots[index], p = this.owner;
        if (!this.trading || !s || s.sold)
            return '这个格子已经售空';
        if (p.coins < s.price)
            return '灵气不足';
        if (s.kind === 'weapon' && p.weapons.length >= this.cfg.rules.maxWeapons)
            return '六格已满，先合成或回收';
        const oldMax = (0, Rules_1.buildStats)(this.cfg, p, Infinity).maxHp;
        if (s.kind === 'weapon') {
            p.weapons.push({ uid: ++this.serial, weaponId: s.dataId, tier: s.tier, paid: s.price, cooldown: 0 });
            this.adjustHp(oldMax);
        }
        else {
            const item = this.definitions.items.get(s.dataId);
            (0, Rules_1.addBonus)(this.cfg, p, item.bonus);
            this.unlock('local', item.id);
        }
        p.coins -= s.price;
        s.sold = true;
        s.locked = false;
        if (this.slots.every(slot => slot.sold))
            this.freeRolls++;
        return this.slots.every(slot => slot.sold) ? '四格售空，下次刷新免费' : '已购入';
    }
    merge(uid) {
        const p = this.owner, a = p.weapons.find(w => w.uid === uid);
        if (!this.trading || !a || a.tier === 4)
            return { message: '这把武器无法再合成' };
        const b = p.weapons.find(w => w.uid !== uid && w.weaponId === a.weaponId && w.tier === a.tier);
        if (!b)
            return { message: '需要第二把同名同阶武器' };
        const before = (0, Rules_1.buildStats)(this.cfg, p, Infinity).maxHp;
        a.tier = (a.tier + 1);
        a.paid += b.paid;
        a.cooldown = 0;
        p.weapons.splice(p.weapons.indexOf(b), 1);
        this.adjustHp(before);
        const name = (0, Rules_1.weaponName)(this.cfg, a.weaponId, a.tier);
        const unlocked = a.tier === 4 && this.unlock('wonders', a.weaponId);
        const message = '合成成功 · ' + name + ' · ' + Rules_1.tierNames[a.tier - 1] + '阶';
        return unlocked ? { message, awakening: name } : { message };
    }
    sell(uid) {
        const p = this.owner, idx = p.weapons.findIndex(w => w.uid === uid);
        if (!this.trading || idx < 0)
            return '没有选中武器';
        if (p.weapons.length <= 1)
            return '至少保留一把武器';
        const before = (0, Rules_1.buildStats)(this.cfg, p, Infinity).maxHp;
        const [old] = p.weapons.splice(idx, 1);
        const refund = Math.floor(old.paid * 0.5);
        p.coins += refund;
        this.adjustHp(before);
        return '回收获得 ' + refund + ' 灵气';
    }
    choices() {
        const bag = [...Rules_1.statKeys];
        return Array.from({ length: 4 }, () => bag.splice(Math.floor(this.rng() * bag.length), 1)[0]);
    }
    // 普通盲盒给局内强化。普通风物首次购买才亮，传说只在金盒里亮。
    openBox(gold) {
        const p = this.owner;
        if (gold ? p.goldBoxes <= 0 : p.normalBoxes <= 0)
            return undefined;
        const item = (0, Rules_1.pick)(gold ? this.definitions.legends : this.definitions.regular, this.rng);
        if (gold) {
            p.goldBoxes--;
            this.unlock('local', item.id);
        }
        else
            p.normalBoxes--;
        (0, Rules_1.addBonus)(this.cfg, p, item.bonus);
        return item.name;
    }
    adjustHp(previous) {
        const p = this.owner, max = (0, Rules_1.buildStats)(this.cfg, p, Infinity).maxHp;
        p.hp = Math.min(max, p.hp + Math.max(0, max - previous));
    }
    restock() {
        this.slots = Array.from({ length: 4 }, (_, i) => {
            const s = this.slots[i];
            return s && s.locked && !s.sold ? s : this.makeOffer();
        });
    }
    weightedWeapon() {
        const counts = (0, Rules_1.bondCounts)(this.cfg, this.owner);
        const weights = this.cfg.weapons.map(w => 1 + counts[w.tag] * 0.55);
        let target = this.rng() * weights.reduce((a, b) => a + b, 0);
        for (let i = 0; i < weights.length; i++) {
            target -= weights[i];
            if (target < 0)
                return this.cfg.weapons[i];
        }
        return this.cfg.weapons[this.cfg.weapons.length - 1];
    }
    makeOffer() {
        const quality = (0, Rules_1.clamp)(this.wave * .016 + this.owner.base.luckHarvest * .004, 0, .72);
        const r = this.rng();
        const tier = r < quality * .23 ? 3 : r < quality ? 2 : 1;
        if (this.rng() < .64) {
            const w = this.weightedWeapon();
            return { kind: 'weapon', dataId: w.id, tier, price: w.ranks[tier - 1].price, sold: false, locked: false };
        }
        const item = (0, Rules_1.pick)(this.definitions.regularItems[tier - 1], this.rng);
        return { kind: 'item', dataId: item.id, tier, price: item.price, sold: false, locked: false };
    }
}
exports.ShopManager = ShopManager;
