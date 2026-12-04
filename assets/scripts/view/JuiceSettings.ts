// 表现层可调开关：暂停页可实时切换，不触碰权威战斗数据。
export const JuiceSettings = {
    shake: 1,
    damageNumbers: true,
    particles: 1,
    flash: true,
};

export type JuiceToggle = 'shake' | 'damageNumbers' | 'particles';

export function toggleJuice(key: JuiceToggle): boolean {
    if (key === 'particles') {
        JuiceSettings.particles = JuiceSettings.particles > .6 ? .42 : JuiceSettings.particles > .2 ? 1 : .42;
        return JuiceSettings.particles > .6;
    }
    if (key === 'shake') {
        JuiceSettings.shake = JuiceSettings.shake ? 0 : 1;
        return !!JuiceSettings.shake;
    }
    JuiceSettings.damageNumbers = !JuiceSettings.damageNumbers;
    return JuiceSettings.damageNumbers;
}
