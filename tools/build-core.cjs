const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const project = path.resolve(__dirname, '..');
const scripts = path.join(project, 'assets', 'scripts');
const output = path.join(__dirname, 'core-js');
const entries = fs.readdirSync(path.join(scripts, 'core'))
    .filter(name => name.endsWith('.ts')).sort().map(name => 'core/' + name)
    .concat('platform/AudioManager.ts', 'platform/PlatformAdapter.ts');

function fingerprints() {
    const hashFile = file => createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
    return Object.fromEntries(entries.map(file => [file, {
        source: hashFile(path.join(scripts, file)),
        javascript: hashFile(path.join(output, file.replace(/\.ts$/, '.js'))),
    }]));
}

if (require.main === module) {
    let tsc = process.argv[2] || process.env.SG_TSC;
    if (!tsc) {
        try { tsc = require.resolve('typescript/lib/tsc.js'); } catch {
            const installed = 'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript/lib/tsc.js';
            if (fs.existsSync(installed)) tsc = installed;
        }
    }
    if (!tsc) {
        console.error('请传入 TypeScript 编译器的 tsc.js 路径，或在开发时安装 typescript 再运行此脚本。');
        process.exitCode = 1;
    } else {
        const result = spawnSync(process.execPath, [tsc, '--strict', '--noEmitOnError', '--target', 'ES2020',
            '--module', 'commonjs', '--lib', 'ES2020,DOM', '--rootDir', scripts, '--outDir', output,
            ...entries.map(file => path.join(scripts, file))], { cwd: project, stdio: 'inherit' });
        if (result.status === 0) {
            fs.writeFileSync(path.join(output, 'fingerprints.json'), JSON.stringify(fingerprints(), null, 2) + '\n');
            console.log('已刷新 Node 18 测试所用的 JavaScript 和源文件指纹');
        } else process.exitCode = result.status || 1;
    }
}
module.exports = { fingerprints };
