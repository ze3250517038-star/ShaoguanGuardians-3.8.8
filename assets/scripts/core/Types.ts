// 逻辑层的公共契约。本目录不用 cc、DOM、节点或计时器，距离单位为设计像素，时间单位为秒。
export type Tag = 'campus' | 'heritage' | 'food' | 'mountain';
export type Tier = 1 | 2 | 3 | 4;
export type Ai = 'chase' | 'charge' | 'ranged' | 'split';
export type Pattern = 'dart' | 'book' | 'ribbon' | 'chain' | 'fan' | 'pot' | 'hammer' | 'pick';
export type Trait = 'deadline' | 'opera' | 'rebound';
export type Tab = 'spirits' | 'local' | 'wonders';
export type Phase = 'ready' | 'battle' | 'paused' | 'break' | 'victory' | 'perfect' | 'defeat';
export type Random = () => number;
export interface XY {
    x: number;
    y: number;
}
export interface InputCommand {
    playerId: string;
    moveX: number;
    moveY: number;
}
export interface Body extends XY {
    id: number;
    radius: number;
}
export interface Stats {
    maxHp: number;
    regen: number;
    damage: number;
    attackSpeed: number;
    critRate: number;
    defenseDodge: number;
    moveSpeed: number;
    luckHarvest: number;
}
export type StatKey = keyof Stats;
export interface CharacterData {
    id: string;
    name: string;
    trait: Trait;
    startWeapon: string;
    unlockRatio: number;
    color: string;
    base: Stats;
}
export interface WeaponRank {
    damage: number;
    cooldown: number;
    range: number;
    speed: number;
    radius: number;
    knock: number;
    count: number;
    price: number;
}
export interface WeaponData {
    id: string;
    name: string;
    redName: string;
    tag: Tag;
    pattern: Pattern;
    color: string;
    ranks: [
        WeaponRank,
        WeaponRank,
        WeaponRank,
        WeaponRank
    ];
}
export interface EnemyData {
    id: string;
    name: string;
    ai: Ai;
    grade: 'normal' | 'elite' | 'boss';
    hp: number;
    speed: number;
    damage: number;
    radius: number;
    beans: number;
    color: string;
    child?: string;
}
export interface WaveData {
    wave: number;
    duration: number;
    interval: number;
    batch: number;
    roster: string[];
    specials: string[];
    hpScale: number;
}
export interface ItemData {
    id: string;
    name: string;
    grade: 'regular' | 'legend';
    price: number;
    quality: 1 | 2 | 3;
    bonus: Partial<Stats>;
}
export interface CodexEntry {
    id: string;
    tab: Tab;
    name: string;
    sourceId: string;
}
export interface ArenaData {
    id: string;
    name: string;
    width: number;
    height: number;
    boss: string;
    prop: string;
    floor: string;
    grid: string;
    rim: string;
    difficulty: number;
    unlockAfter: string;
    spawnIntervalScale: number;
    rosterBias: Record<string, { fromWave: number; weight: number }>;
}
export interface UltRules {
    deadline: {
        radius: number;
        buffDuration: number;
        baseDamage: number;
        scaleDamage: number;
        stun: number;
        bossStun: number;
        trailStep: number;
        trailCooldown: number;
        trailRadius: number;
        trailDuration: number;
        trailSlow: number;
        trailDamageRatio: number;
    };
    opera: {
        radius: number;
        buffDuration: number;
        baseDamage: number;
        scaleDamage: number;
        stun: number;
        bossStun: number;
        echoDelay: number;
        echoRadius: number;
        echoDamageScale: number;
        echoKnock: number;
    };
    rebound: {
        radius: number;
        buffDuration: number;
        baseDamage: number;
        scaleDamage: number;
        damageMult: number;
        stun: number;
        bossStun: number;
        invuln: number;
        healRatio: number;
        maxCharges: number;
        knockPerCharge: number;
        bonusPerCharge: number;
    };
}
export interface BondProcRules {
    campus: {
        minCount: number;
        moveSeconds: number;
        cooldown: number;
        range: number;
        damage: number;
        scaleDamage: number;
        knock: number;
    };
    mountain: {
        minCount: number;
        cooldown: number;
        radius: number;
        damage: number;
        scaleDamage: number;
        margin: number;
    };
}
export interface Rules {
    warning: number;
    safeDistance: number;
    maxWeapons: number;
    maxEnemies: number;
    startCoins: number;
    rerollBase: number;
    rerollStep: number;
    bagLimit: number;
    upgrades: Stats;
    bonds: {
        campus: number[];
        heritage: number[];
        food: number[];
        mountain: number[];
    };
    ults?: UltRules;
    bondProcs?: BondProcRules;
}
export interface Config {
    characters: CharacterData[];
    weapons: WeaponData[];
    enemies: EnemyData[];
    waves: WaveData[];
    items: ItemData[];
    codex: CodexEntry[];
    arenas: ArenaData[];
    rules: Rules;
}
export interface WeaponSlot {
    uid: number;
    weaponId: string;
    tier: Tier;
    cooldown: number;
    paid: number;
}
export interface PlayerState extends XY {
    playerId: string;
    characterId: string;
    trait: Trait;
    radius: number;
    base: Stats;
    hp: number;
    alive: boolean;
    hurtTime: number;
    coins: number;
    xp: number;
    level: number;
    pendingUpgrades: number;
    hurtCount: number;
    kills: number;
    crits: number;
    weapons: WeaponSlot[];
    normalBoxes: number;
    goldBoxes: number;
    /** 绝技充能 0~100。满值时可按空格/J 释放。 */
    ult: number;
    /** 绝技强化剩余时间，>0 时攻击、攻速、移速获得加成。 */
    ultBuff: number;
    /** 反击蓄力层数（武林传人绝技消弹转化）。 */
    ultCharges: number;
    /** 各武器/来源造成的实际有效伤害统计。 */
    damageBySource: Record<string, number>;
    /** 最后一次实际受击（非闪避）的来源 ID。 */
    lastHurtSource: string;
}
export interface EnemyState extends Body {
    typeId: string;
    hp: number;
    maxHp: number;
    flash: number;
    pushX: number;
    pushY: number;
    timer: number;
    action: 'walk' | 'aim' | 'rush';
    dirX: number;
    dirY: number;
    slowed: number;
    stunned: number;
    splitChild: boolean;
}
export interface PropState extends Body {
    hp: number;
    name: string;
}
export interface WarningState extends XY {
    id: number;
    typeId: string;
    left: number;
    child: boolean;
}
export type ShotKind = 'dart' | 'ribbon' | 'chain' | 'fan' | 'pot' | 'meteor' | 'hostile';
export interface ProjectileState extends Body {
    kind: ShotKind;
    owner: string;
    weaponId: string;
    tier: Tier;
    vx: number;
    vy: number;
    remaining: number;
    lifetime: number;
    damage: number;
    knock: number;
    reach: number;
    hits: number[];
    returning: boolean;
    limit: number;
    toX: number;
    toY: number;
}
export interface DropState extends Body {
    kind: 'bean' | 'gold' | 'heal' | 'box' | 'goldBox';
    value: number;
    ownerId: string;
}
export type EffectKind = 'slash' | 'ring' | 'beam' | 'link' | 'zone' | 'ember' | 'sound' | 'ward' | 'hazard' | 'hazardBurst' | 'ult' | 'phase';
export interface EffectState extends Body {
    kind: EffectKind;
    owner: string;
    weaponId: string;
    tier: Tier;
    toX: number;
    toY: number;
    left: number;
    duration: number;
    damage: number;
    pulse: number;
    slow: number;
    color: string;
}
export interface FloatState extends XY {
    id: number;
    text: string;
    critical: boolean;
    left: number;
}
export interface ArenaEventState extends Body {
    groupId: number;
    kind: 'teaHeal' | 'fruitCoins' | 'fruitHeal';
    label: string;
    left: number;
    duration: number;
}
export interface WaveIntel {
    nextWave: number;
    grade: 'normal' | 'elite' | 'boss';
    headline: string;
    enemies: string[];
    tip: string;
}
export interface ShopItem {
    kind: 'weapon' | 'item';
    dataId: string;
    tier: Tier;
    price: number;
    locked: boolean;
    sold: boolean;
    hint?: string;
}
export interface ShopSnapshot {
    wave: number;
    slots: ShopItem[];
    freeRolls: number;
    paidRolls: number;
    serial: number;
}
export interface RunCheckpoint {
    version: 1;
    arenaId: string;
    wave: number;
    bag: number;
    player: {
        characterId: string;
        base: Stats;
        hp: number;
        coins: number;
        xp: number;
        level: number;
        kills: number;
        crits: number;
        hurtCount: number;
        ult: number;
        weapons: WeaponSlot[];
        damageBySource: Record<string, number>;
        lastHurtSource: string;
    };
    shop: ShopSnapshot;
}
export interface ResultInsights {
    topWeaponLine: string;
    lastHurtLine: string;
    nextGoalLine: string;
}
export interface SaveData {
    version: 1;
    lit: string[];
    clearedArenas: string[];
    bestWave: number;
}
export interface Member {
    playerId: string;
    characterId: string;
    archiveCount: number;
}
export interface BattleFeedback {
    shot: number;
    hit: number;
    pickup: number;
    critical: number;
    red: number;
}
export interface WorldFrame {
    seq: number;
    phase: Phase;
    wave: number;
    left: number;
    time: number;
    arenaId: string;
    bag: number;
    feedback: BattleFeedback;
    players: PlayerState[];
    enemies: EnemyState[];
    warnings: WarningState[];
    shots: ProjectileState[];
    drops: DropState[];
    props: PropState[];
    arenaEvents: ArenaEventState[];
    effects: EffectState[];
    floats: FloatState[];
}
// 本地表现零拷贝读取；跨网络时用 snapshot() 拿到可序列化且独立的副本。
export interface AuthorityPort {
    submit(input: InputCommand): void;
    snapshot(): ViewFrame;
}
// 让 TypeScript 在编译时阻止表现层修改任何深度的战斗数据。
type ReadOnlyData<T> = T extends readonly (infer Entry)[] ? ReadonlyArray<ReadOnlyData<Entry>> : T extends object ? {
    readonly [K in keyof T]: ReadOnlyData<T[K]>;
} : T;
export type ViewFrame = ReadOnlyData<WorldFrame>;
export interface WorldEvent {
    playerId: string;
    kind: 'kill' | 'win';
    sourceId: string;
}
