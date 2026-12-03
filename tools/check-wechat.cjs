const fs = require('node:fs');
const path = require('node:path');

const MAIN_LIMIT = 4 * 1024 * 1024;
const localDevFiles = new Set(['project.config.json', 'project.private.config.json']);

function measureWechat(directory) {
    const root = fs.realpathSync(directory);
    if (!fs.statSync(path.join(root,'game.js'), {throwIfNoEntry: false})?.isFile())
        throw new Error('目录内没有 game.js，请选择 Cocos 构建出的微信小游戏目录。');
    const config = JSON.parse(fs.readFileSync(path.join(root, 'game.json'), 'utf8').replace(/^\uFEFF/, ''));
    const subpackages = config.subpackages ?? config.subPackages ?? [];
    if (!Array.isArray(subpackages)) throw new Error('game.json 的分包字段须为数组。');
    const directories = new Set();
    for (const item of subpackages) {
        const name = item?.root;
        if (typeof name !== 'string' || !name || /^[A-Za-z]:|^[/\\]/.test(name))
            throw new Error('分包路径无效 ' + String(name));
        const candidate = path.resolve(root, name.replace(/\\/g, '/'));
        const relative = path.relative(root, candidate);
        if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
            throw new Error('分包路径必须位于构建目录内 ' + name);
        const stat = fs.lstatSync(candidate, {throwIfNoEntry: false});
        if (!stat?.isDirectory() || fs.realpathSync(candidate) !== candidate)
            throw new Error('分包路径不是实际构建目录 ' + name);
        directories.add(candidate);
    }

    const files = [];
    function scan(dir) {
        for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
            const full = path.join(dir, entry.name);
            if (directories.has(full) || (root === dir && localDevFiles.has(entry.name))) continue;
            if (entry.isDirectory()) scan(full);
            else if (entry.isFile()) files.push({name:path.relative(root,full), bytes:fs.statSync(full).size});
            else throw new Error('主包发现不支持的链接或特殊文件 ' + full);
        }
    }
    scan(root);
    files.sort((a, b) => b.bytes - a.bytes);
    return {
        bytes: files.reduce((total,file) => total + file.bytes,0),
        subpackages: Array.from(directories, directory => path.relative(root,directory)),
        files,
    };
}

if (require.main === module) {
    try {
        const directory = process.argv[2] ?? path.resolve(__dirname, '..', 'build', 'wechatgame');
        const report = measureWechat(directory);
        const passed = report.bytes <= MAIN_LIMIT;
        console.log((passed ? '通过' : '超限') + ' · 微信主包 ' + report.bytes + ' B / ' + MAIN_LIMIT + ' B');
        console.log('已排除 ' + report.subpackages.length + ' 个 game.json 明确声明的分包');
        for (const file of report.files.slice(0,5)) console.log(file.bytes + ' B   ' + file.name);
        if (!passed) process.exitCode = 1;
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}
module.exports = {measureWechat, MAIN_LIMIT};
