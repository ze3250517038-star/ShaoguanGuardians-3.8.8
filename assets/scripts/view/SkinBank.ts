import { assetManager, AudioClip, SpriteFrame } from 'cc';
import type { AssetManager } from 'cc';
// 白盒时 bundleName 保持空字符串。换美术后按用到的 key 加载，缺图继续显示几何体。
export class SkinBank {
    private bundle?: AssetManager.Bundle;
    private readonly frames = new Map<string, SpriteFrame | null>();
    private readonly clips = new Map<string, AudioClip>();
    open(name: string): Promise<void> {
        if (!name) return Promise.resolve();
        return new Promise(resolve => assetManager.loadBundle(name, (error, bundle) => {
            if (!error) this.bundle = bundle;
            resolve();
        }));
    }
    async preload(keys: readonly string[]): Promise<void> {
        const bundle = this.bundle;
        if (!bundle) return;
        const unique = Array.from(new Set(keys)).filter(key => key && !this.frames.has(key));
        await Promise.all(unique.map(key => {
            this.frames.set(key, null);
            const path = key + '/spriteFrame';
            if (!bundle.getInfoWithPath(path, SpriteFrame)) return Promise.resolve();
            return new Promise<void>(resolve => bundle.load(path, SpriteFrame, (error, asset) => {
                if (!error && asset) this.frames.set(key, asset);
                resolve();
            }));
        }));
    }
    get(key: string): SpriteFrame | undefined {
        if (!this.bundle || !key)
            return;
        if (!this.frames.has(key)) {
            this.frames.set(key, null);
            const path = key + '/spriteFrame';
            if (this.bundle.getInfoWithPath(path, SpriteFrame))
                this.bundle.load(path, SpriteFrame, (error, asset) => { if (!error) this.frames.set(key, asset); });
        }
        return this.frames.get(key) ?? undefined;
    }
    getAudio(key: string): AudioClip | undefined {
        return this.clips.get(key);
    }
    async loadAudio(keys: readonly string[]): Promise<void> {
        const bundle = this.bundle;
        if (!bundle) return;
        await Promise.all(keys.map(key => {
            const path = 'audio/' + key;
            if (!bundle.getInfoWithPath(path, AudioClip)) return;
            return new Promise<void>(resolve => bundle.load(path, AudioClip, (error, asset) => {
                if (!error) this.clips.set(key, asset);
                resolve();
            }));
        }));
    }
}
