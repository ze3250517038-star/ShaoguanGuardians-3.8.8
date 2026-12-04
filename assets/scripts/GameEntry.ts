import { _decorator, AudioSource, Component, EventKeyboard, game, Game, Input, input, KeyCode, Node, ResolutionPolicy, view } from 'cc';
import { BattleWorld } from './core/BattleWorld';
import { buildStats, canUseArena, canUseCharacter, configIndex, light, statKeys, statNames, summarizeResult, tierNames, weaponName } from './core/Rules';
import { ShopManager } from './core/ShopManager';
import type { Config, RunCheckpoint, SaveData, StatKey, WorldEvent } from './core/Types';
import { VirtualJoystick } from './input/VirtualJoystick';
import { AudioManager } from './platform/AudioManager';
import type { SoundCue } from './platform/AudioManager';
import { loadConfig } from './platform/ConfigLoader';
import { PlatformAdapter } from './platform/PlatformAdapter';
import type { PosterData } from './platform/PlatformAdapter';
import { BattleView } from './view/BattleView';
import { SkinBank } from './view/SkinBank';
import { JuiceSettings, loadJuiceSettings } from './view/JuiceSettings';
import { layer, palette, panelStage, statText, textAt } from './view/UI';
import type { PanelStage } from './view/UI';
import { MenuPanel } from './view/panels/MenuPanel';
import type { Selection } from './view/panels/MenuPanel';
import { HudBar } from './view/panels/HudBar';
import { CodexPanel } from './view/panels/CodexPanel';
import { PausePanel } from './view/panels/PausePanel';
import { ShopPanel } from './view/panels/ShopPanel';
import { ResultPanel } from './view/panels/ResultPanel';
import { WaveRewardsPanel } from './view/panels/WaveRewardsPanel';
import type { LootRow, StatPreview } from './view/panels/WaveRewardsPanel';

const { ccclass, property } = _decorator;
const soundCues: SoundCue[] = ['fire', 'hit', 'pickup', 'hurt', 'red', 'ult', 'levelup', 'boss', 'buy'];

// 场景只挂本组件。它负责启动、组装和页面切换，玩法由 BattleWorld 与 ShopManager 执行。
@ccclass('GameEntry')
export class GameEntry extends Component {
    @property({ tooltip: '白盒可留空。安装美术分包后填 skins。' })
    skinBundle = '';

    private readonly localId = 'local-1';
    private readonly platform = new PlatformAdapter();
    private readonly skins = new SkinBank();
    private cfg!: Config;
    private defs!: ReturnType<typeof configIndex>;
    private saveData!: SaveData;
    private selection!: Selection;
    private world?: BattleWorld;
    private shop?: ShopManager;
    private battlefield!: BattleView;
    private joystick!: VirtualJoystick;
    private hud?: HudBar;
    private audio!: AudioManager;
    private music!: AudioSource;
    private panels!: Node;
    private page?: { node: Node; stage: PanelStage };
    private hudClock = 0;
    private hitStop = 0;
    private lastCrit = 0;
    private lastBossAlive = false;
    private lastLevel = 1;
    private storageOK = true;

    async start(): Promise<void> {
        view.setDesignResolutionSize(720, 1280, ResolutionPolicy.FIXED_WIDTH);
        const arena = layer(this.node, '战场');
        arena.active = false;
        this.battlefield = arena.addComponent(BattleView);
        const inputZone = layer(this.node, '下半屏摇杆');
        inputZone.active = false;
        this.joystick = inputZone.addComponent(VirtualJoystick);
        this.joystick.playerId = this.localId;
        this.joystick.onCommand = command => this.world?.submit(command);
        this.joystick.onSkill = () => this.castUlt();
        this.panels = layer(this.node, '页面');
        loadJuiceSettings();
        this.setupAudio();
        view.on('canvas-resize', this.layout, this);
        game.on(Game.EVENT_HIDE, this.pauseRun, this);
        input.on(Input.EventType.KEY_DOWN, this.onGlobalKey, this);
        textAt(this.openPage('加载'), '正在打开东街夜市…', 0, 0, 29);
        try {
            const [config] = await Promise.all([
                loadConfig(),
                this.skins.open(this.skinBundle),
            ]);
            if (!this.isValid) return;
            const preloadKeys = [
                ...config.arenas.map(a => 'arena_' + a.id),
                ...config.characters.map(c => 'player_' + c.id),
                ...config.enemies.map(e => 'enemy_' + e.id),
                ...config.weapons.map(w => 'weapon_' + w.id),
            ];
            await Promise.all([
                this.skins.preload(preloadKeys),
                this.skins.loadAudio(['bgm', ...soundCues]),
            ]);
            if (!this.isValid) return;
            this.cfg = config;
            this.defs = configIndex(config);
            this.saveData = this.platform.load(this.cfg);
            this.selection = { characterId: this.cfg.characters[0].id, arenaId: this.cfg.arenas[0].id };
            this.battlefield.init(this.cfg, this.skins);
            this.hud = new HudBar(this.node, this.cfg, this.localId, this.skins, () => this.pauseRun(), () => this.castUlt());
            this.hud.node.active = false;
            this.panels.setSiblingIndex(this.node.children.length - 1);
            this.showMenu();
        } catch (error: unknown) {
            if (!this.isValid) return;
            const page = this.openPage('读取失败');
            textAt(page, '配置读取失败', 0, 45, 33);
            textAt(page, error instanceof Error ? error.message : String(error), 0, -26, 19, palette.muted, 650, 80);
        }
    }

    onDestroy(): void {
        view.off('canvas-resize', this.layout, this);
        game.off(Game.EVENT_HIDE, this.pauseRun, this);
        input.off(Input.EventType.KEY_DOWN, this.onGlobalKey, this);
        this.platform.closePoster();
        this.world = undefined;
        this.shop = undefined;
    }

    update(dt: number): void {
        const world = this.world;
        if (!world || world.phase !== 'battle') return;
        if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - dt);
        // 暴击/绝技/ Boss 击破时把权威世界短暂放慢，制造“命中停顿”。
        world.step(dt * (this.hitStop > 0 ? .12 : 1));
        const frame = world.readFrame();
        if (frame.feedback.critical > this.lastCrit) this.hitStop = Math.max(this.hitStop, .026);
        this.lastCrit = frame.feedback.critical;
        const bossAlive = frame.enemies.some(enemy => this.defs.enemies.get(enemy.typeId)?.grade === 'boss');
        if (bossAlive && !this.lastBossAlive) {
            this.audio.playNow('boss');
            this.hitStop = Math.max(this.hitStop, .08);
        }
        if (this.lastBossAlive && frame.phase === 'perfect') {
            this.hitStop = .14;
            this.hud?.flash('#ffd166', .6);
            this.hud?.banner('BOSS 击破', '完美守护 · 金色盲盒已掉落', '#ffd166', 4);
            this.audio.playNow('boss');
        }
        this.lastBossAlive = bossAlive;
        const safeDt = Math.min(.1, dt);
        this.battlefield.render(frame, this.localId, safeDt);
        this.audio.update(frame.time, frame.feedback, world.player(this.localId)!.hurtCount);
        const local = world.player(this.localId)!;
        if (local.level > this.lastLevel) {
            this.audio.playNow('levelup');
            this.lastLevel = local.level;
        }
        this.hudClock -= dt;
        if (this.hudClock <= 0) {
            this.hud?.render(frame, .05);
            this.hudClock = .05;
        }
        if (frame.phase !== 'battle') {
            this.setBattleControls(false);
            this.hud?.render(frame, .05);
            this.audio.clearPending();
            if (frame.phase === 'defeat') this.showResult([]);
            else this.showUpgrade();
        }
    }

    private setupAudio(): void {
        const cues = layer(this.node, '战斗音效').addComponent(AudioSource);
        this.music = layer(this.node, '背景音乐').addComponent(AudioSource);
        this.music.loop = true;
        this.music.volume = .34;
        cues.volume = .56;
        this.audio = new AudioManager({
            playCue: cue => {
                if (!JuiceSettings.sfx) return;
                const clip = this.skins.getAudio(cue);
                if (clip) cues.playOneShot(clip, .65);
            },
            playMusic: () => {
                const clip = this.skins.getAudio('bgm');
                if (!clip) return;
                this.music.clip = clip;
                if (JuiceSettings.bgm) this.music.play();
            },
            stopMusic: () => { if (this.music.clip) this.music.stop(); },
        });
    }

    private onGlobalKey(e: EventKeyboard): void {
        if (e.keyCode !== KeyCode.ESCAPE && e.keyCode !== KeyCode.KEY_P) return;
        if (this.world?.phase === 'battle') this.pauseRun();
        else if (this.world?.phase === 'paused') this.resumeRun();
    }

    private syncMusic(active = this.world?.phase === 'battle'): void {
        if (!this.music.clip) return;
        if (active && JuiceSettings.bgm) {
            if (!this.music.playing) this.music.play();
        } else if (this.music.playing) {
            this.music.pause();
        }
    }

    private resumeRun(): void {
        const world = this.world;
        if (!world?.resume()) return;
        this.closePage();
        this.setBattleControls(true);
        this.syncMusic(true);
    }

    private layout(): void {
        const { width, height } = view.getVisibleSize();
        const safeTop = this.platform.getSafeTop(width);
        this.hud?.fit(width, height, safeTop);
        this.page?.stage.fit(width, height, safeTop);
    }

    private closePage(): void {
        if (!this.page) return;
        this.page.node.active = false;
        this.page.node.destroy();
        this.page = undefined;
    }

    private openPage(title: string, dim = false, arenaId?: string): Node {
        this.closePage();
        const node = layer(this.panels, title);
        const bgFrame = arenaId ? this.skins.get('arena_' + arenaId) : undefined;
        this.page = { node, stage: panelStage(node, dim, bgFrame) };
        this.layout();
        return this.page.stage.root;
    }

    private setBattleControls(active: boolean): void {
        this.joystick.node.active = active;
        if (this.hud) this.hud.node.active = active;
    }

    private castUlt(): void {
        const world = this.world;
        if (!world || world.phase !== 'battle') return;
        if (!world.activateUlt(this.localId)) return;
        this.hitStop = Math.max(this.hitStop, .06);
        this.hud?.flash('#ffd166', .5);
        this.hud?.banner('韶音·镇魂', '全屏震荡 · 清弹 · 攻击强化 5 秒', '#ffd166', 3);
        this.audio.playNow('ult');
    }

    private showMenu(): void {
        this.setBattleControls(false);
        this.hitStop = 0;
        this.lastCrit = 0;
        this.lastBossAlive = false;
        this.platform.closePoster();
        if (this.world) this.battlefield.clearTransient();
        this.battlefield.node.active = false;
        this.audio.stop();
        this.world = undefined;
        this.shop = undefined;
        const cp = this.platform.loadCheckpoint(this.cfg);
        const resumeInfo = cp ? {
            label: '继续本局 · 第 ' + cp.wave + ' 波 · '
                + (this.defs.characters.get(cp.player.characterId)?.name ?? cp.player.characterId) + ' · '
                + (this.defs.arenas.get(cp.arenaId)?.name ?? cp.arenaId),
            onResume: () => this.resumeCheckpoint(cp),
        } : undefined;
        new MenuPanel(
            this.openPage('选择守护者', false, this.selection.arenaId),
            this.cfg,
            this.saveData,
            this.selection,
            this.skins,
            () => this.beginRun(),
            () => this.showCodex(),
            arenaId => this.page?.stage.setBackdrop(this.skins.get('arena_' + arenaId)),
            resumeInfo,
        );
    }

    private showCodex(): void {
        new CodexPanel(this.openPage('图鉴', false, this.selection.arenaId), this.cfg, this.saveData, this.skins, () => this.showMenu());
    }

    private beginRun(): void {
        if (this.world || !canUseCharacter(this.cfg, this.saveData, this.selection.characterId)
            || !canUseArena(this.cfg, this.saveData, this.selection.arenaId)) return;
        this.platform.clearCheckpoint();
        this.hitStop = 0;
        this.lastCrit = 0;
        this.lastBossAlive = false;
        this.lastLevel = 1;
        const firstRunGuide = this.selection.characterId === 'student'
            && this.saveData.bestWave === 0
            && this.saveData.lit.length === 0
            && this.saveData.clearedArenas.length === 0;
        const world = new BattleWorld(this.cfg, this.selection.arenaId, [{
            playerId: this.localId, characterId: this.selection.characterId, archiveCount: this.saveData.lit.length,
        }], Math.random, event => this.record(event));
        this.world = world;
        this.shop = new ShopManager(this.cfg, world.player(this.localId)!, (tab, id) => {
            const unlocked = light(this.saveData, this.cfg, tab, id);
            if (unlocked) this.saveProfile();
            return unlocked;
        }, Math.random, firstRunGuide);
        this.hud?.resetRun();
        this.battlefield.reset(world.arena);
        this.battlefield.node.active = true;
        this.audio.start();
        this.nextWave();
    }

    private resumeCheckpoint(cp: RunCheckpoint): void {
        if (this.world) return;
        this.hitStop = 0;
        this.lastCrit = 0;
        this.lastBossAlive = false;
        this.selection = { characterId: cp.player.characterId, arenaId: cp.arenaId };
        const world = BattleWorld.restoreCheckpoint(this.cfg, cp, this.localId, Math.random, event => this.record(event));
        const shop = new ShopManager(this.cfg, world.player(this.localId)!, (tab, id) => {
            const unlocked = light(this.saveData, this.cfg, tab, id);
            if (unlocked) this.saveProfile();
            return unlocked;
        });
        shop.restoreState(cp.shop);
        this.world = world;
        this.shop = shop;
        this.lastLevel = world.player(this.localId)!.level;
        this.hud?.resetRun();
        this.battlefield.reset(world.arena);
        this.battlefield.node.active = true;
        this.audio.start();
        this.openShop(true);
    }

    private saveCheckpoint(): void {
        if (this.world?.phase !== 'break' || !this.shop) return;
        this.platform.saveCheckpoint(this.world.exportCheckpoint(this.localId, this.shop.exportState()));
    }

    private saveProfile(): void { this.storageOK = this.platform.save(this.saveData); }

    private record(event: WorldEvent): void {
        if (event.playerId !== this.localId) return;
        if (event.kind === 'kill') {
            if (light(this.saveData, this.cfg, 'spirits', event.sourceId)) this.saveProfile();
        } else if (!this.saveData.clearedArenas.includes(event.sourceId)) {
            this.saveData.clearedArenas.push(event.sourceId);
            this.saveProfile();
        }
    }

    private nextWave(): void {
        const world = this.world;
        if (!world?.startWave()) return;
        this.closePage();
        this.shop?.close();
        this.setBattleControls(true);
        this.hud?.render(world.readFrame());
        this.hudClock = .1;
        if (world.wave > this.saveData.bestWave) {
            this.saveData.bestWave = world.wave;
            this.saveProfile();
        }
    }

    private pauseRun(): void {
        const world = this.world;
        if (!world?.pause()) return;
        this.setBattleControls(false);
        this.audio.clearPending();
        this.syncMusic(false);
        new PausePanel(
            this.openPage('暂停', true),
            world.wave,
            () => this.resumeRun(),
            () => this.showMenu(),
            () => { if (!JuiceSettings.bgm) this.syncMusic(false); },
        );
    }

    private showUpgrade(): void {
        const world = this.world!, shop = this.shop!, player = shop.owner;
        if (!player.pendingUpgrades) {
            this.showBoxes();
            return;
        }
        const choices = shop.choices();
        const nowStats = buildStats(this.cfg, player, Infinity);
        const previews: Partial<Record<StatKey, StatPreview>> = {};
        for (const key of choices) {
            const nextStats = buildStats(this.cfg, {
                ...player,
                base: { ...player.base, [key]: player.base[key] + this.cfg.rules.upgrades[key] },
            }, Infinity);
            previews[key] = { now: nowStats[key], next: nextStats[key] };
        }
        WaveRewardsPanel.upgrade(this.openPage('强化', true), world.wave, player.pendingUpgrades, world.bag,
            choices, this.cfg.rules.upgrades, (key: StatKey) => {
                if (choices.includes(key) && world.applyUpgrade(this.localId, key)) {
                    this.audio.playNow('buy');
                    this.showUpgrade();
                }
            }, previews);
    }

    private showBoxes(): void {
        const world = this.world!, shop = this.shop!, player = shop.owner;
        if (!player.goldBoxes && !player.normalBoxes) {
            if (world.phase === 'break') this.openShop();
            else this.showResult([]);
            return;
        }
        WaveRewardsPanel.boxes(this.openPage('盲盒', true), player.goldBoxes, player.normalBoxes, () => {
            this.audio.playNow('levelup');
            const lootStrings: string[] = [];
            const lootRows: LootRow[] = [];
            for (const gold of [true, false]) {
                for (let reward = shop.openBox(gold); reward; reward = shop.openBox(gold)) {
                    lootStrings.push((gold ? '金盒 · ' : '风物 · ') + reward);
                    const item = this.cfg.items.find(it => it.name === reward);
                    const statKey = item ? statKeys.find(key => item.bonus[key] !== undefined) : undefined;
                    const detail = item
                        ? statKeys
                            .filter(key => item.bonus[key] !== undefined)
                            .map(key => statNames[key] + ' ' + statText(key, item.bonus[key]!, true))
                            .join(' · ')
                        : '';
                    lootRows.push({ name: reward, gold, detail, statKey });
                }
            }
            if (world.phase === 'break') WaveRewardsPanel.loot(this.openPage('开盒收获', true), lootRows, () => this.openShop());
            else this.showResult(lootStrings);
        });
    }

    private openShop(restored = false): void {
        const world = this.world!, shop = this.shop!;
        if (!restored) {
            shop.open(world.wave);
            this.saveCheckpoint();
        }
        new ShopPanel(this.openPage('商店', false, world.arena.id), shop, world.wave, this.skins,
            () => this.nextWave(), world.arena.id, cue => this.audio.playNow(cue), () => this.saveCheckpoint());
    }

    private showResult(loot: readonly string[]): void {
        const world = this.world!, player = world.player(this.localId)!;
        this.platform.clearCheckpoint();
        this.audio.stop();
        const title = world.phase === 'perfect' ? '完美守护' : world.phase === 'victory' ? '守护成功' : '本次守护结束';
        const hero = this.defs.characters.get(player.characterId)!;
        const poster: PosterData = {
            title, summary: [world.arena.name + '  /  ' + hero.name, '第 ' + world.wave + ' 波 · 击败 ' + player.kills + ' 只幻灵',
                '风物图鉴 ' + this.saveData.lit.length + ' / ' + this.cfg.codex.length, '本局等级 ' + player.level],
            weapons: player.weapons.map(slot => ({
                name: weaponName(this.cfg, slot.weaponId, slot.tier) + ' · ' + tierNames[slot.tier - 1] + '阶',
                red: slot.tier === 4,
            })),
        };
        const insights = summarizeResult(this.cfg, this.saveData, player);
        new ResultPanel(
            this.openPage('结算', false, world.arena.id),
            poster,
            loot,
            this.storageOK,
            () => this.platform.savePoster(poster),
            () => this.showMenu(),
            this.skins,
            player.characterId,
            () => { this.showMenu(); this.beginRun(); },
            player.weapons.map(slot => ({
                id: slot.weaponId,
                name: weaponName(this.cfg, slot.weaponId, slot.tier),
                tier: slot.tier,
            })),
            insights,
        );
    }
}
