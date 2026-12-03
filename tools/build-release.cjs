const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { MAIN_LIMIT, measureWechat } = require('./check-wechat.cjs');

const REQUIRED_CREATOR = '3.8.8';
// Cocos Creator 3.8 微信小游戏构建面板提供的测试 AppID。
const WECHAT_TEST_APP_ID = 'wx6ac3f5090a6b99c5';
const BUILD_SUCCESS = 36;

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function requireArtifact(file) {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size === 0) {
        throw new Error('缺少构建产物 ' + file);
    }
}

function buildTarget({ creator, project, location, options, runProcess }) {
    const platform = options.platform;
    const artifact = path.join(location, platform);
    const configFile = path.join(location, platform + '.options.json');
    const logFile = path.join(location, platform + '.log');
    fs.writeFileSync(configFile, JSON.stringify(options, null, 2) + '\n');
    const log = fs.openSync(logFile, 'w');
    let result;
    try {
        result = runProcess(creator, [
            '--project', project, '--build', 'configPath=' + configFile,
        ], {
            cwd: project,
            stdio: ['ignore', log, log],
            windowsHide: true,
        });
    } finally {
        fs.closeSync(log);
    }
    if (result.error) throw result.error;
    if (result.status !== BUILD_SUCCESS) {
        throw new Error('Creator 退出码 ' + (result.status ?? result.signal ?? '未知') + '。日志 ' + logFile);
    }
    return artifact;
}

function runRelease({ creator, project, appId = WECHAT_TEST_APP_ID, runProcess = spawnSync }) {
    if (!/^wx[\da-f]{16}$/i.test(appId)) throw new Error('SG_WECHAT_APPID 必须是有效格式的小游戏 AppID。');
    const packageFile = readJson(path.join(project, 'package.json'));
    if (packageFile.creator?.version !== REQUIRED_CREATOR) {
        throw new Error('请选择锁定 Creator ' + REQUIRED_CREATOR + ' 的项目。');
    }
    const scene = readJson(path.join(project, 'assets', 'scenes', 'Main.scene.meta'));
    if (!scene.uuid) throw new Error('Main.scene.meta 缺少启动场景 UUID。');
    const buildRoot = path.join(project, 'build');
    fs.mkdirSync(buildRoot, { recursive: true });
    // 每次放入新目录，避免旧包被当作本次构建结果。
    const location = fs.mkdtempSync(path.join(buildRoot, 'release-'));
    const testApp = appId === WECHAT_TEST_APP_ID;
    const targets = [
        { platform: 'web-mobile', label: 'H5', settings: { orientation: 'portrait', useWebGPU: false, embedWebDebugger: false } },
        { platform: 'wechatgame', label: '微信小游戏', settings: {
            orientation: 'portrait', appid: appId, separateEngine: false, buildOpenDataContextTemplate: false,
        } },
    ];
    const lines = ['构建目录 ' + location, '微信 AppID 模式 ' + (testApp ? '测试' : '自有')];
    let passed = true;
    for (const { platform, label, settings } of targets) {
        console.log('正在构建 ' + label + '，日志 ' + path.join(location, platform + '.log'));
        try {
            const artifact = buildTarget({ creator, project, location, runProcess, options: {
                platform,
                taskName: platform,
                buildPath: location,
                outputName: platform,
                name: packageFile.name,
                startScene: scene.uuid,
                debug: false,
                mainBundleIsRemote: false,
                packages: { [platform]: settings },
            } });
            if (platform === 'web-mobile') {
                requireArtifact(path.join(artifact, 'index.html'));
                lines.push('H5 构建成功 ' + artifact);
                continue;
            }
            requireArtifact(path.join(artifact, 'game.js'));
            requireArtifact(path.join(artifact, 'game.json'));
            const report = measureWechat(artifact);
            const withinLimit = report.bytes <= MAIN_LIMIT;
            passed = passed && withinLimit;
            lines.push('微信构建成功 ' + artifact);
            lines.push('微信主包 ' + report.bytes + ' / ' + MAIN_LIMIT + ' B（' + (withinLimit ? '通过' : '超限') + '）');
            lines.push('已排除的分包 ' + (report.subpackages.join('、') || '无'));
            for (const file of report.files.slice(0, 5)) {
                lines.push('  ' + file.bytes + ' B  ' + file.name);
            }
        } catch (error) {
            passed = false;
            lines.push(label + ' 未通过验收。' + error.message);
        }
    }
    if (testApp) lines.push('默认 AppID 用于构建验收。正式发布时请填团队注册的小游戏 AppID。');
    const filename = path.join(location, 'release-report.txt');
    fs.writeFileSync(filename, lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    console.log('验收报告 ' + filename);
    return { passed, location };
}

function locateCreator() {
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    const fallback = path.join(programData, 'cocos', 'editors', 'Creator', REQUIRED_CREATOR, 'CocosCreator.exe');
    const creator = path.resolve(process.env.SG_COCOS_CREATOR || fallback);
    if (!fs.existsSync(creator)) {
        throw new Error('找不到 Creator ' + REQUIRED_CREATOR + '。请在 Dashboard 安装或使用 SG_COCOS_CREATOR 指定编辑器路径。');
    }
    const version = execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        '(Get-Item -LiteralPath $env:SG_COCOS_VERSION_PATH).VersionInfo.ProductVersion',
    ], {
        env: { ...process.env, SG_COCOS_VERSION_PATH: creator },
        encoding: 'utf8',
        windowsHide: true,
    }).trim();
    if (version !== REQUIRED_CREATOR) {
        throw new Error('编辑器版本应为 ' + REQUIRED_CREATOR + '，检测到 ' + version + '。');
    }
    return creator;
}

if (require.main === module) {
    try {
        if (Number(process.versions.node.split('.')[0]) < 18) throw new Error('请使用 Node.js 18 或更高版本。');
        if (process.platform !== 'win32') throw new Error('这个入口适用于 Windows 桌面。');
        const result = runRelease({
            creator: locateCreator(),
            project: path.resolve(__dirname, '..'),
            appId: process.env.SG_WECHAT_APPID || WECHAT_TEST_APP_ID,
        });
        if (!result.passed) process.exitCode = 1;
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { runRelease };
