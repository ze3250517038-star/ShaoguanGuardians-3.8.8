const SETTINGS_KEY = 'sg.guardians.settings.v1';

interface WxStorageApi {
    getStorageSync?(key: string): unknown;
    setStorageSync?(key: string, data: string): void;
}

function getWx(): WxStorageApi | undefined {
    const g = globalThis as { wx?: WxStorageApi };
    return g.wx && typeof g.wx.getStorageSync === 'function' ? g.wx : undefined;
}

// 表现层可调开关：暂停页可实时切换，自动持久化，不触碰权威战斗数据。
export const JuiceSettings = {
    shake: 1,
    damageNumbers: true,
    particles: 1,
    flash: true,
    bgm: true,
    sfx: true,
};

export type JuiceToggle = 'shake' | 'damageNumbers' | 'particles' | 'bgm' | 'sfx';

export function loadJuiceSettings(): void {
    try {
        const api = getWx();
        const rawText = api?.getStorageSync ? api.getStorageSync(SETTINGS_KEY) : localStorage.getItem(SETTINGS_KEY);
        const parsed: unknown = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
        if (!parsed || typeof parsed !== 'object') return;
        const data = parsed as Partial<Record<keyof typeof JuiceSettings, unknown>>;
        if (typeof data.shake === 'number' && Number.isFinite(data.shake)) JuiceSettings.shake = data.shake ? 1 : 0;
        if (typeof data.damageNumbers === 'boolean') JuiceSettings.damageNumbers = data.damageNumbers;
        if (typeof data.particles === 'number' && Number.isFinite(data.particles)) {
            JuiceSettings.particles = data.particles > .6 ? 1 : data.particles > .2 ? .42 : 0;
        }
        if (typeof data.flash === 'boolean') JuiceSettings.flash = data.flash;
        if (typeof data.bgm === 'boolean') JuiceSettings.bgm = data.bgm;
        if (typeof data.sfx === 'boolean') JuiceSettings.sfx = data.sfx;
    } catch {
        // 存储不可用时保留默认开关。
    }
}

export function saveJuiceSettings(): void {
    try {
        const json = JSON.stringify(JuiceSettings);
        const api = getWx();
        if (api?.setStorageSync) api.setStorageSync(SETTINGS_KEY, json);
        else localStorage.setItem(SETTINGS_KEY, json);
    } catch {
        // 忽略受限环境的持久化失败。
    }
}

export function toggleJuice(key: JuiceToggle): boolean {
    let next = false;
    if (key === 'particles') {
        JuiceSettings.particles = JuiceSettings.particles > .6 ? .42 : JuiceSettings.particles > .2 ? 0 : 1;
        next = JuiceSettings.particles > .2;
    } else if (key === 'shake') {
        JuiceSettings.shake = JuiceSettings.shake ? 0 : 1;
        next = !!JuiceSettings.shake;
    } else if (key === 'damageNumbers') {
        JuiceSettings.damageNumbers = !JuiceSettings.damageNumbers;
        next = JuiceSettings.damageNumbers;
    } else if (key === 'bgm') {
        JuiceSettings.bgm = !JuiceSettings.bgm;
        next = JuiceSettings.bgm;
    } else {
        JuiceSettings.sfx = !JuiceSettings.sfx;
        next = JuiceSettings.sfx;
    }
    saveJuiceSettings();
    return next;
}
