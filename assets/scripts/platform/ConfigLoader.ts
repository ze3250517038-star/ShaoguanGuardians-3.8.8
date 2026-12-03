import { JsonAsset, resources } from 'cc';
import { validateConfig } from '../core/Rules';
import type { Config } from '../core/Types';
export async function loadConfig(): Promise<Config> {
    const keys: (keyof Config)[] = ['characters', 'weapons', 'enemies', 'waves', 'items', 'codex', 'arenas', 'rules'];
    const result = await Promise.all(keys.map(name => new Promise<object>((resolve, reject) => resources.load('config/' + name, JsonAsset, (err, asset) => err ? reject(err) : resolve(asset.json as object)))));
    const config: Record<string, object> = {};
    keys.forEach((key, i) => { config[key] = result[i]; });
    const value = config as unknown as Config;
    validateConfig(value);
    return value;
}
