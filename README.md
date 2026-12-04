# 韶关守卫者 · Cocos Creator 3.8.8

一款 9:16 竖屏、土豆兄弟式自动开火的 12 波生存游戏。三名角色、八把武器 × 四阶、十种怪物、两张 1080×1920 场地、42 项图鉴；第 12 波 60 秒 Boss，撑住即胜利，击破即完美。

本次版本在原有白盒工程上做了一轮完整的体验强化：主动绝技、命中停顿、震屏、程序化粒子、Boss 血条、连击、波次横幅、低血量红边、危险预警、掉落物重绘、商店与图鉴打磨，并用 82 项自动化测试、80 轮真实浏览器压测、12 局自动 12 波冒烟和双端 release 构建做验收。

## 一、直接玩

### H5（推荐）
```powershell
cd build\release-eNiP4c\web-mobile
python -m http.server 8080
```
浏览器打开 `http://127.0.0.1:8080/`。不要直接双击 `index.html`，浏览器会因跨域限制读不到资源。

### 微信小游戏
用微信开发者工具「小游戏 → 导入项目」，目录选 `build\release-eNiP4c\wechatgame`。工程使用 Creator 提供的测试 AppID；正式发布时换成团队自己的 AppID。

### 源码
用 Cocos Dashboard 导入含 `package.json` 的 `ShaoguanGuardians-3.8.8` 目录，使用 **Cocos Creator 3.8.8** 打开，双击 `assets/scenes/Main.scene`，点顶部 ▶。

## 二、操作

| 操作 | 键盘 | 手机 |
|---|---|---|
| 移动 | WASD / 方向键 | 按住下半屏拖动虚拟摇杆 |
| 主动绝技 | 空格 / J | 点右下「韶音」按钮 |
| 暂停 / 设置 | 右上「暂停」 | 右上「暂停」 |
| 选强化 / 商店 | 鼠标点击 | 触摸点击 |

武器自动开火，靠近掉落物自动吸取。波末先选强化，再进商店；商店可买武器/道具、锁定、合成、回收、刷新。战斗中点暂停可关闭屏幕震动、伤害数字、粒子特效。

## 三、这次改了什么

### 手感
- 八方向输入归一化，斜走不加速；触摸摇杆带死区，松手无漂移。
- 暴击 0.026s、绝技 0.06s、Boss 击破 0.14s 命中停顿；只慢权威世界，不冻结 UI。
- trauma 平方衰减震屏；四角取景框替代常驻整圈高亮，减少视觉噪音。
- 受击闪白、击退、暴击金字、连击计数、低血量红边与濒危提示。

### 绝技
- **韶音·镇魂**：开局满充能，半径 258（花旦 292），伤害 `20 + 34 × 伤害`，清掉范围内敌方弹幕，普通怪眩晕 1.35s、Boss 0.65s，随后 5 秒攻击/攻速/移速强化（期限角色 6 秒）。
- 角色色冲击环 + 白色内环 + 全屏闪光 + 横幅；技能按钮显示充能环与「就绪/蓄能」。

### 界面
- 顶栏 126 高，生命/经验文字左对齐，修复裁切与压条。
- Boss 血条固定在状态栏下方，50% 阶段刻度；波次横幅、连击、濒危提示、技能按钮分层，互不压字。
- 横幅优先级：波次 2 / 升级 2 / 绝技 3 / Boss 4；低优先级不会顶掉高优先级。
- 低血量红边改为 4 层渐变；危险预警改为暖橙/红旋转刻度，随剩余时间收缩。
- 菜单场地图用 `SpriteFrame` 切图裁切，修复 cover 溢出压字与运行时 Mask 崩溃。

### 内容与反馈
- 掉落物重绘：礼盒、金币、咖啡豆、治疗十字分别可辨；每件加呼吸外环。
- 商店四格、锁定、合成、羁绊金框、刷新费用、免费刷新完整。
- 图鉴三标签、分页、已点亮计数；结算支持保存战报、再来一局、返回选角。
- BGM + 绝技/升级/Boss/购买/受击/拾取/开火/命中音效；50ms 合并节流。

## 四、工程结构

```
assets/
  scenes/Main.scene              # Canvas + Camera + GameEntry
  scripts/
    core/                        # 纯逻辑：BattleWorld、WeaponSystem、ShopManager、Rules
    view/                        # 只读表现：BattleView、BattleJuice、WeaponVfx、CreatureVfx
    view/panels/                 # HUD、菜单、商店、图鉴、暂停、结算
    platform/                    # 存档、音频、平台适配
    GameEntry.ts                 # 唯一入口，负责页面切换与时间步
  bundles/skins/                 # 角色/怪物/场地/武器/掉落/音频
  resources/config/              # 数值与文案
tools/                           # 测试、构建、Playwright 实机脚本
docs/                            # 策划、特效、GitHub 对照、80 轮记录
```

`BattleWorld` 是唯一权威世界，固定 1/30 子步；`ViewFrame` 为深只读；表现层不修改战斗数据。

## 五、测试与构建

```powershell
# 全工程类型检查（使用本机或 npx 安装的 TypeScript 5.x）
npx tsc -p tsconfig.json --noEmit

# 82 项核心/武器/Boss/特效/绝技测试
node --test tools/check-core.cjs tools/check-bosses.cjs tools/check-weapon-fx.cjs tools/check-creature-fx.cjs tools/check-juice.cjs

# 修改 core 后先重建 core-js
node tools/build-core.cjs
```

### 双端 release

```powershell
node tools/build-release.cjs
```

脚本会新建 `build/release-*`，依次构建竖屏 H5 与微信小游戏，写出 `release-report.txt`，并检查微信主包不超过 4,194,304 B。当前产物：

- H5：`build/release-eNiP4c/web-mobile`
- 微信：`build/release-eNiP4c/wechatgame`
- 微信主包：**1,912,198 / 4,194,304 B**，`subpackages\skins` 已分包

如果 Creator 不在默认位置，设置 `SG_COCOS_CREATOR`；如果团队有正式小游戏 AppID，设置 `SG_WECHAT_APPID`。

### 实机验证脚本

```powershell
python tools/final-check.py      # 菜单/战斗/低血/暂停/Boss/图鉴
python tools/soak-80.py          # 80 轮连续操作压测
node tools/balance-sim.cjs       # 3 角色 × 2 场地自动 12 波冒烟
python tools/record-demo.py      # 录制 10 秒素材
```

这些脚本需要 Playwright、Chrome 和本地静态服务器；详细结果见 `docs/80轮体验审查记录.md`。

## 六、已知限制

1. 未做真机帧率测试；当前 FPS 数据来自 Chrome + SwiftShader 软件渲染，只作稳定性基线。
2. 暂停页没有音量滑杆；BGM/音效为固定音量。
3. NovaShader 软粒子、ShinyEffect 扫光只做了近似，没有引入额外 shader 材质管线。
4. 缺皮肤时武器/掉落使用菱形或主题色回退，茶类图标仍是占位。
5. 自动 12 波冒烟 12/12 通关，不等于人类初见难度曲线；建议做 3 人盲测后再调数值。

## 七、文档

- `docs/GITHUB-TOP10-美化优化对照.md`：GitHub 前十项目、星数、落地位置与未照搬原因。
- `docs/80轮体验审查记录.md`：10 维 × 8 轮明细、80 轮压测、12 局平衡、证据文件。
- `docs/COMBAT-FX.md`：八武器、双 Boss、绝技与特效说明。
- `docs/《韶关守卫者》土豆兄弟版设计方案.md`：玩法与数值原案。
