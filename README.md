# 韶关守卫者 · 3.8.8 白盒工程

用一名角色打完 12 波，波末选强化、买武器、合成奇观红武。工程以 Cocos Creator **3.8.8** 为准，默认使用纯色图形，可用鼠标点击、键盘或手机手势操作。

## 第一次打开

1. 解压 ZIP，在 **Cocos Dashboard → 项目 → 导入项目** 选择含 `package.json` 的 `ShaoguanGuardians-3.8.8` 目录。
2. 用 **Cocos Creator 3.8.8** 打开。左下角 **Assets → scenes → Main** 双击进入场景，再点窗口顶部 **▶**。
3. 页面显示《韶关守卫者》后点 **开始守护**。键盘可用 WASD 或方向键，手机按住下半屏拖动。武器自动开火，停留在掉落物附近即可吸取。
4. 打完首波 20 秒，选完本波强化，进入东街夜市。购买或锁定商品，再进入下一波。战斗时右上角可暂停，返回选角后随时发起新局。

首次导入时编辑器会生成 `temp/tsconfig.cocos.json` 和场景资源缓存。TypeScript 源码开严格模式。由于 3.8.8 的外部声明文件含一些未补全的类型，`skipLibCheck` 只跳过这些声明文件内部的校验。

## 四人各管一块

| 分工 | 修改位置 | 建议验收 |
| --- | --- | --- |
| 战斗与武器 | `assets/scripts/core/BattleWorld.ts`、`WeaponSystem.ts` | 走位、敌人、红武、波次关卡 |
| 表现与美术 | `assets/scripts/view/BattleView.ts`、`assets/bundles/skins` | 角色、怪物和掉落物区分清楚，命中时 PNG 仍可见 |
| 界面与手势 | `assets/scripts/view/panels`、`assets/scripts/input` | 选角、暂停、连续强化、商店、图鉴、结算 |
| 配置与发布 | `assets/resources/config`、`assets/scripts/platform`、`tools` | 物价与收益、存档、战报、双端部署 |

`Main.scene` 的 Canvas 只挂游戏入口组件 `GameEntry`，它根据当前局面切换各页。战斗规则仅依赖 `core` 的输入和配置，可独立运行。二期联机可在房主侧推进 `BattleWorld`，客户端通过 `AuthorityPort` 提交带 playerId 的指令，读取 `snapshot()` 获得的序号与状态。当前一期无需连接服务器。

## 加入 PNG 和音频

把资源放进 `assets/bundles/skins/`，在 **Main → Canvas → GameEntry** 的 **Skin Bundle** 字段填 `skins`，保存场景后预览。PNG 使用 Creator 默认导入的 `spriteFrame` 子资源。贴图以数据表 ID 命名，缺少个别文件时按该物件回退到几何体。

| 对象 | 示例文件名 |
| --- | --- |
| 韶院学子 | `player_student.png` |
| 霓虹灯灵和醒狮王 | `enemy_neon.png`、`enemy_lionKing.png` |
| 冰美式的普通和红武皮肤 | `weapon_coffee.png`、`weapon_coffee_red.png` |
| 场地与彩蛋 | `arena_dongjie.png`、`prop_dongjie.png` |
| 灵气豆与子弹 | `drop_bean.png`、`drop_gold.png`、`shot_dart.png` |
| 背景音乐与音效 | `audio/bgm.mp3`、`audio/fire.mp3`、`audio/hit.mp3`、`audio/pickup.mp3`、`audio/hurt.mp3`、`audio/red.mp3` |

场地美术以 9:16 的 `1080×1920` 地图范围构图。场景内叠加红叉、弹幕、血条和 HUD，因此图中无须绘制这些元素。微信构建会读取 `skins` 的本地分包设置。加入资源后，可以用构建产物的 `game.json` 核对 `subpackages` 是否包含 `skins`。

## 运行测试与构建

在项目文件夹打开终端，运行：

```bash
node --test tools/check-core.cjs
```

新解压的工程只需 Node.js 18 或更新版本，无需安装 npm 依赖。测试使用由严格 TypeScript 编译生成的 JavaScript，并校验源文件和输出指纹。修改核心规则、音效节流或平台适配后，先运行 `node tools/build-core.cjs`。Windows 上脚本会尝试使用默认安装位置的 Creator 3.8.8 编译器，也可把任意已安装 TypeScript 的 `lib/tsc.js` 路径作为参数传入。

### Windows 双端构建验收

先在 Creator 3.8.8 打开工程一次，等资源导入后关闭该工程，再双击项目根目录里的 `Build-Release.cmd`。它会本地构建竖屏 H5 和微信小游戏，并在 `build/release-*/release-report.txt` 记录结果与微信主包字节数。每次构建使用新目录，构建日志也在同一个目录里。运行需要 Node.js 18 或更新版本。

默认使用 Creator 提供的微信测试 AppID。团队已有自己的小游戏 AppID 时，在 PowerShell 中设置 `SG_WECHAT_APPID`。如果编辑器安装位置有改动，也可设置 `SG_COCOS_CREATOR`。根据实际情况选择对应的一行设置，再运行脚本。

```powershell
$env:SG_WECHAT_APPID = '填写你们的小游戏 AppID'
$env:SG_COCOS_CREATOR = 'D:\Cocos\Creator\3.8.8\CocosCreator.exe'
node tools/build-release.cjs
```

用 Creator 构建预览或 HTTP 服务器打开本次产物中的 `web-mobile`。在微信开发者工具选择 **小游戏 → 导入项目**，目录选择本次产物中的 `wechatgame`。用手机走一遍摇杆移动、第一波结算、商店、存档重进和战报保存。

### 在 Creator 面板手动构建

在 Creator 中用 **Project → Build / Publish** 进入构建窗口。H5 选 **Web Mobile**，微信选 **微信小游戏**。两端起始场景都选 **Main**，正式构建关闭 **Debug**。微信项目用你们的 AppID，方向为 **纵向**。运行主包检查命令。

```bash
node tools/check-wechat.cjs build/wechatgame
```

把 `build/wechatgame` 换成实际构建目录。脚本按 `game.json` 排除合法分包，统计主包字节数，超过 4,194,304 B 返回失败。发布前用微信开发者工具复核体积与手机相册行为。

H5 战报弹出长按存图界面。微信战报会尝试保存到相册，在权限被拒时给出打开设置的入口。海报右下角预留了二维码位置，正式上线时填入你们自己的入口码。

## 三角色美术接入（Cocos Creator 3.8.8）

用 Cocos Creator 3.8.8 打开本目录，打开 `assets/scenes/Main.scene` 并预览。场景已启用 `skins` 美术分包。保持原工程解锁条件；网页版试玩则允许直接切换三位角色。

- 韶院学子原始 PNG 以原字节保存在 `Art-Originals/player_student_sgu.png`，运行贴图仅移除与外边相连的白底，保留校服白袖。
- 粤剧花旦为 B 版左侧，武林传人为 C 版右侧，截出原选稿并对齐脚底，未重新生成。
- 醒狮王替换为已确认的「环身幽雾粒子版」，东街第 12 波可见，沿用角色 ID 和原战斗逻辑，新增贴图浮空。原始定稿存于 Art-Originals/lionKing_approved_orbit.png，其他怪物贴图不变。完整的怪物动作过渡仅见独立网页版。
- `Test-Results/` 保存 41 项 Node 核心检查与 3.8.8 声明下的 TypeScript 检查结果。未启动 Cocos 编辑器或验证发布构建。
