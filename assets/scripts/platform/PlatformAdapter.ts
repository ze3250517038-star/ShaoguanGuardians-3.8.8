import { configIndex, statKeys } from '../core/Rules';
import type { Config, RunCheckpoint, SaveData, ShopItem, StatKey, Stats, Tier, WeaponSlot } from '../core/Types';

interface WxFailure { errMsg?: string; }
interface WxCanvas {
    width: number;
    height: number;
    getContext(type: '2d'): CanvasRenderingContext2D | null;
    toTempFilePath(options: {
        fileType: 'png';
        success: (value: { tempFilePath: string }) => void;
        fail: (error: WxFailure) => void;
    }): void;
}
interface WxGame {
    getStorageSync(key: string): unknown;
    setStorageSync(key: string, data: string): void;
    removeStorageSync?(key: string): void;
    getMenuButtonBoundingClientRect?(): { bottom: number };
    getWindowInfo?(): { windowWidth: number };
    getSystemInfoSync?(): { windowWidth: number };
    createCanvas(): WxCanvas;
    saveImageToPhotosAlbum(options: {
        filePath: string;
        success: () => void;
        fail: (error: WxFailure) => void;
    }): void;
    showModal?(options: {
        title: string;
        content: string;
        confirmText: string;
        success: (value: { confirm: boolean }) => void;
        fail: () => void;
    }): void;
    openSetting?(options: {
        success: (value: { authSetting: Record<string, boolean> }) => void;
        fail: () => void;
    }): void;
}

declare const wx: WxGame | undefined;
const wechat = (): WxGame | undefined =>
    typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function' ? wx : undefined;
const KEY = 'sg.guardians.profile.v1';
const RESUME_KEY = 'sg.guardians.resume.v1';
export const freshSave = (): SaveData => ({ version: 1, lit: [], clearedArenas: [], bestWave: 0 });

export interface PosterData {
    title: string;
    summary: readonly string[];
    weapons: readonly { name: string; red: boolean }[];
}

function drawPoster(ctx: CanvasRenderingContext2D, poster: PosterData): void {
    ctx.fillStyle = '#142737';
    ctx.fillRect(0, 0, 720, 1024);
    // 涂鸦式手绘边框、重复斜笔与醒目的内框，使用 Canvas 2D 双端共用。
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#62e6c5';
    ctx.lineWidth = 8;
    ctx.beginPath();
    [[33, 43], [690, 31], [684, 991], [31, 984], [25, 145], [33, 43]].forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.fillStyle = '#40616f';
    for (let i = 0; i < 8; i++) ctx.fillRect(489 + i * 19, 69 + (i % 3) * 8, 11, 31);
    ctx.fillStyle = '#62e6c5';
    ctx.font = 'bold 49px sans-serif';
    ctx.fillText('韶关守卫者', 60, 126, 540);
    ctx.fillStyle = '#ffd078';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(poster.title, 60, 224, 600);
    ctx.fillStyle = '#e9f3f4';
    ctx.font = '29px sans-serif';
    poster.summary.slice(0, 4).forEach((line, i) => ctx.fillText(line, 60, 297 + i * 44, 600));

    ctx.fillStyle = '#a9c0c3';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText('本局武器', 60, 505, 560);
    poster.weapons.slice(0, 6).forEach(({name, red}, i) => {
        const y = 552 + i * 47;
        if (red) {
            ctx.fillStyle = '#582e42';
            ctx.fillRect(54, y - 30, 431, 39);
            ctx.fillStyle = '#ff889a';
        } else ctx.fillStyle = '#d7e7e6';
        ctx.font = red ? 'bold 26px sans-serif' : '26px sans-serif';
        ctx.fillText(name, 63, y, 412);
    });
    ctx.strokeStyle = '#a9c0c3';
    ctx.lineWidth = 3;
    ctx.strokeRect(528, 795, 124, 124);
    ctx.fillStyle = '#a9c0c3';
    ctx.font = '20px sans-serif';
    ctx.fillText('二维码预留', 538, 945, 115);
}

export class PlatformAdapter {
    private closeOverlay?: () => void;

    load(cfg: Config): SaveData {
        try {
            const api = wechat();
            const raw = api ? api.getStorageSync(KEY) : localStorage.getItem(KEY);
            const stored: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (!stored || typeof stored !== 'object') return freshSave();
            const { version, lit, clearedArenas, bestWave } = stored as Partial<Record<keyof SaveData, unknown>>;
            if (version !== 1) return freshSave();
            const index = configIndex(cfg);
            const known = (value: unknown, exists: (id: string) => boolean): string[] => Array.isArray(value)
                ? [...new Set(value.filter((id): id is string => typeof id === 'string' && exists(id)))]
                : [];
            return {
                version: 1,
                lit: known(lit, id => index.codex.has(id)),
                clearedArenas: known(clearedArenas, id => index.arenas.has(id)),
                bestWave: typeof bestWave === 'number' && Number.isFinite(bestWave)
                    ? Math.max(0, Math.min(cfg.waves.length, Math.floor(bestWave))) : 0,
            };
        } catch {
            return freshSave();
        }
    }

    save(save: SaveData): boolean {
        try {
            const api = wechat();
            const json = JSON.stringify(save);
            if (api) api.setStorageSync(KEY, json);
            else localStorage.setItem(KEY, json);
            return true;
        } catch {
            return false;
        }
    }

    loadCheckpoint(cfg: Config): RunCheckpoint | undefined {
        try {
            const api = wechat();
            const raw = api ? api.getStorageSync(RESUME_KEY) : localStorage.getItem(RESUME_KEY);
            if (!raw) return undefined;
            const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (!parsed || typeof parsed !== 'object') return undefined;
            const cp = parsed as Partial<RunCheckpoint>;
            const index = configIndex(cfg);
            const num = (v: unknown, min = 0): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min;
            if (cp.version !== 1 || typeof cp.arenaId !== 'string' || !index.arenas.has(cp.arenaId)) return undefined;
            const wave = cp.wave;
            if (typeof wave !== 'number' || !Number.isInteger(wave) || wave < 1 || wave >= cfg.waves.length) return undefined;
            if (!num(cp.bag, 0) || !cp.player || typeof cp.player !== 'object' || !cp.shop || typeof cp.shop !== 'object') return undefined;

            const pl = cp.player as Partial<RunCheckpoint['player']>;
            if (typeof pl.characterId !== 'string' || !index.characters.has(pl.characterId)) return undefined;
            if (!pl.base || typeof pl.base !== 'object') return undefined;
            const base = {} as Stats;
            for (const k of statKeys) {
                const v = (pl.base as Partial<Record<StatKey, unknown>>)[k];
                if (!num(v, 0)) return undefined;
                base[k] = v;
            }
            if (!num(pl.hp) || pl.hp <= 0 || !num(pl.coins) || !num(pl.xp) || !num(pl.level, 1)
                || !num(pl.kills) || !num(pl.crits) || !num(pl.hurtCount) || !num(pl.ult)
                || typeof pl.lastHurtSource !== 'string') return undefined;
            if (!Array.isArray(pl.weapons) || pl.weapons.length < 1 || pl.weapons.length > cfg.rules.maxWeapons) return undefined;
            const weapons: WeaponSlot[] = [];
            for (const w of pl.weapons) {
                if (!w || typeof w !== 'object') return undefined;
                if (!num(w.uid, 1) || typeof w.weaponId !== 'string' || !index.weapons.has(w.weaponId)) return undefined;
                if (!Number.isInteger(w.tier) || w.tier < 1 || w.tier > 4 || !num(w.paid)) return undefined;
                weapons.push({ uid: w.uid, weaponId: w.weaponId, tier: w.tier as Tier, cooldown: 0, paid: w.paid });
            }
            const damageBySource: Record<string, number> = {};
            if (pl.damageBySource && typeof pl.damageBySource === 'object') {
                for (const [k, v] of Object.entries(pl.damageBySource)) {
                    if (!num(v)) return undefined;
                    damageBySource[k] = v;
                }
            }

            const sh = cp.shop as Partial<RunCheckpoint['shop']>;
            const shWave = sh.wave;
            if (typeof shWave !== 'number' || !Number.isInteger(shWave) || shWave !== wave || !num(sh.freeRolls) || !num(sh.paidRolls) || !num(sh.serial)) return undefined;
            if (!Array.isArray(sh.slots) || sh.slots.length !== 4) return undefined;
            const slots: ShopItem[] = [];
            for (const s of sh.slots) {
                if (!s || typeof s !== 'object') return undefined;
                if (s.kind !== 'weapon' && s.kind !== 'item') return undefined;
                if (typeof s.dataId !== 'string') return undefined;
                if (s.kind === 'weapon' && !index.weapons.has(s.dataId)) return undefined;
                if (s.kind === 'item' && !index.items.has(s.dataId)) return undefined;
                if (!Number.isInteger(s.tier) || s.tier < 1 || s.tier > 4 || !num(s.price)) return undefined;
                if (typeof s.locked !== 'boolean' || typeof s.sold !== 'boolean') return undefined;
                slots.push({
                    kind: s.kind, dataId: s.dataId, tier: s.tier as Tier, price: s.price,
                    locked: s.locked, sold: s.sold, ...(typeof s.hint === 'string' ? { hint: s.hint } : {}),
                });
            }

            return {
                version: 1,
                arenaId: cp.arenaId,
                wave,
                bag: cp.bag,
                player: {
                    characterId: pl.characterId,
                    base,
                    hp: pl.hp,
                    coins: pl.coins,
                    xp: pl.xp,
                    level: pl.level,
                    kills: pl.kills,
                    crits: pl.crits,
                    hurtCount: pl.hurtCount,
                    ult: pl.ult,
                    weapons,
                    damageBySource,
                    lastHurtSource: pl.lastHurtSource,
                },
                shop: { wave: shWave, slots, freeRolls: sh.freeRolls, paidRolls: sh.paidRolls, serial: sh.serial },
            };
        } catch {
            return undefined;
        }
    }

    saveCheckpoint(cp: RunCheckpoint): boolean {
        try {
            const api = wechat();
            const json = JSON.stringify(cp);
            if (api) api.setStorageSync(RESUME_KEY, json);
            else localStorage.setItem(RESUME_KEY, json);
            return true;
        } catch {
            return false;
        }
    }

    clearCheckpoint(): void {
        try {
            const api = wechat();
            if (api) {
                if (typeof api.removeStorageSync === 'function') api.removeStorageSync(RESUME_KEY);
                else api.setStorageSync(RESUME_KEY, '');
            } else {
                localStorage.removeItem(RESUME_KEY);
            }
        } catch {
            // 清理断点失败不阻塞新局或结算流程。
        }
    }

    // 胶囊位置是逻辑屏幕像素。通过窗口宽度换算为 Creator 的可见场景单位。
    getSafeTop(designWidth: number): number {
        const api = wechat();
        try {
            if (api) {
                const bottom = api.getMenuButtonBoundingClientRect?.().bottom ?? 0;
                const width = api.getWindowInfo?.().windowWidth ?? api.getSystemInfoSync?.().windowWidth ?? 0;
                if (Number.isFinite(bottom) && bottom > 0 && width > 0) return Math.ceil((bottom + 8) * designWidth / width);
            }
            if (!api && typeof document !== 'undefined' && typeof window !== 'undefined' && document.body) {
                const probe = document.createElement('div');
                probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)';
                document.body.appendChild(probe);
                try {
                    const cssTop = Number.parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
                    return Math.max(24, Math.ceil(cssTop * designWidth / Math.max(1, window.innerWidth) + 12));
                } finally {
                    probe.remove();
                }
            }
        } catch {
            // 真机基础库未返回窗口信息时使用固定的设计像素顶距。
        }
        return 24;
    }

    closePoster(): void { this.closeOverlay?.(); }

    async savePoster(poster: PosterData): Promise<string> {
        const api = wechat();
        if (api) {
            const canvas = api.createCanvas();
            this.paint(canvas, poster);
            const filePath = await new Promise<string>((resolve, reject) => canvas.toTempFilePath({
                fileType: 'png', success: result => resolve(result.tempFilePath),
                fail: error => reject(new Error(error.errMsg || '战报导出失败')),
            }));
            try {
                await this.writeAlbum(api, filePath);
            } catch (error: unknown) {
                const message = error instanceof Error ? error.message : String(error);
                if (!/auth deny|authorize:fail|permission denied|scope\.writePhotosAlbum|auth denied/i.test(message)) throw error;
                if (!await this.restoreAlbumPermission(api)) return '相册权限未开启，可稍后重试';
                await this.writeAlbum(api, filePath);
            }
            return '战报已保存到相册';
        }
        const canvas = document.createElement('canvas');
        this.paint(canvas, poster);
        this.showPoster(canvas.toDataURL('image/png'));
        return '长按图片即可保存';
    }

    private paint(canvas: Pick<WxCanvas, 'width' | 'height' | 'getContext'>, poster: PosterData): void {
        canvas.width = 720;
        canvas.height = 1024;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('当前设备没有可用的画布');
        drawPoster(ctx, poster);
    }

    private writeAlbum(api: WxGame, filePath: string): Promise<void> {
        return new Promise((resolve, reject) => api.saveImageToPhotosAlbum({
            filePath, success: resolve, fail: error => reject(new Error(error.errMsg || '相册保存失败')),
        }));
    }

    private restoreAlbumPermission(api: WxGame): Promise<boolean> {
        return new Promise(resolve => {
            if (!api.showModal || !api.openSetting) { resolve(false); return; }
            api.showModal({
                title: '开启相册权限',
                content: '开启「保存到相册」权限后即可保存本局战报。',
                confirmText: '去设置',
                success: ({confirm}) => {
                    if (!confirm) { resolve(false); return; }
                    api.openSetting?.({
                        success: result => resolve(result.authSetting['scope.writePhotosAlbum'] === true),
                        fail: () => resolve(false),
                    });
                },
                fail: () => resolve(false),
            });
        });
    }

    private showPoster(dataUrl: string): void {
        this.closePoster();
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;background:#0b1521eb;z-index:2147483647;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;color:white;font:16px sans-serif';
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = '本局韶关守卫者战报';
        img.style.cssText = 'max-width:90vw;max-height:76vh;object-fit:contain;-webkit-touch-callout:default;user-select:auto';
        const close = document.createElement('button');
        close.textContent = '关闭';
        close.onclick = () => this.closePoster();
        const hint = document.createElement('span');
        hint.textContent = '长按图片保存战报';
        overlay.append(img, hint, close);
        document.body.appendChild(overlay);
        this.closeOverlay = () => { overlay.remove(); this.closeOverlay = undefined; };
    }
}
