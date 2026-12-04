# GitHub 前十高赞游戏美化项目 · 落地对照

> 选取口径：以“游戏手感 / UI 动效 / 2D 特效 / 后处理”相关、可直接启发 Cocos Creator 3.8.8 的项目为主，按 GitHub 页面星数排序。星数为 2026-12-04 页面显示值，非 GitHub API。第 10 名 `ShinyEffectForUGUI` 星数较少，但在 UGUI 扫光这一细分方向仍是高采用度项目，因此保留在榜单内。
>
> 重要说明：这些项目绝大多数是 Unity / WebGL 生态，不能把 C# 组件直接拖进 Cocos。本项目的做法是**提取可迁移的交互与视觉原则，再用 Cocos 3.8.8 + TypeScript 的程序化 Graphics / Sprite / 粒子池重写**。没有复制第三方源码，也没有引入它们的运行时依赖。

## 一、榜单与落地结果

| # | 项目 | Stars | 它解决的问题 | 本项目落地 | 位置 | 状态 |
|---|---|---|---|---|---|---|
| 1 | [patch-gg/pixelfx](https://github.com/patch-gg/pixelfx) | 11k | 代码生成的像素特效、爆炸、拖尾、命中反馈 | 命中停顿、暴击火花、冲击波、拾取光环、Boss 阶段爆发；全部走对象池 | `BattleWorld.ts`、`WeaponVfx.ts`、`CreatureVfx.ts`、`BattleView.ts` | 已落地 |
| 2 | [mob-sakai/UIEffect](https://github.com/mob-sakai/UIEffect) | 7.7k | UI 的染色、描边、溶解、亮度与滤镜 | 统一 UI 描边、按钮高亮、Boss/危险色、低血量红边、横幅淡入 | `UI.ts`、`HudBar.ts`、`panels/*` | 已落地（重写） |
| 3 | [mob-sakai/ParticleEffectForUGUI](https://github.com/mob-sakai/ParticleEffectForUGUI) | 6.1k | UI 粒子池化、排序、遮罩与批量绘制 | 程序化粒子池上限、按层排序、批量绘制；避免每帧 new | `BattleJuice.ts`、`BattleView.ts`、`ObjectPool.ts` | 已落地（思路） |
| 4 | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | 3.0k | 后处理合并、边缘光、暗角、屏幕反馈 | 四角取景框、低血量暗角、Boss/绝技全屏闪光；不引入 WebGL 后处理依赖 | `BattleJuice.ts`、`HudBar.ts` | 已落地（轻量版） |
| 5 | [mob-sakai/SoftMaskForUGUI](https://github.com/mob-sakai/SoftMaskForUGUI) | 2.8k | 软遮罩、圆角、UI 裁切 | 场地预览卡片改为 `SpriteFrame` 切图裁切，避免运行时 Mask 组件崩溃 | `UI.ts` 的 `clippedSpriteIcon` / `croppedFrame` | 已落地（替代实现） |
| 6 | [keijiro/Kino](https://github.com/keijiro/Kino) | 2.4k | 暗角、泛光、噪点、镜头反馈 | 低血量四层渐变红边、受击闪光、Boss 击破全屏金色闪光 | `HudBar.ts` 的 `drawVignette` / `drawFlash` | 已落地 |
| 7 | [elringus/sprite-glow](https://github.com/elringus/sprite-glow) | 2.4k | Sprite 外发光、HDR 描边 | 掉落物呼吸外环、危险区外环、武器拖尾叠层辉光 | `BattleView.ts`、`WeaponVfx.ts` | 已落地（叠层） |
| 8 | [KyryloKuzyk/PrimeTween](https://github.com/KyryloKuzyk/PrimeTween) | 2.0k | 无分配缓动、抖动、弹入、缩放 | trauma 震屏、zoom punch、横幅弹入、技能环呼吸；全部手写缓动，无 GC 抖动 | `BattleJuice.ts`、`HudBar.ts` | 已落地 |
| 9 | [CyberAgentGameEntertainment/NovaShader](https://github.com/CyberAgentGameEntertainment/NovaShader) | 1.7k | 粒子 shader：flow map、dissolve、distortion、软粒子 | 已实现暖色危险区、旋转刻度、粒子淡出；软粒子/溶解只做到近似 | `BattleView.ts`、`CreatureVfx.ts` | 部分落地 |
| 10 | [mob-sakai/ShinyEffectForUGUI](https://github.com/mob-sakai/ShinyEffectForUGUI) | 456 | UGUI 扫光、按钮高光 | 横幅顶部光带、技能按钮高光；完整扫光材质未实现 | `HudBar.ts`、`UI.ts` | 部分落地 |

## 二、三项最关键的迁移

### 1. 从 pixelfx 借“短、准、可读”的命中节奏
- **命中停顿**：普通暴击 0.026s，绝技 0.06s，Boss 击破 0.14s；只暂停权威世界，不冻结 UI。
- **震屏**：使用 trauma 平方衰减，而不是随机大位移；Boss 冲锋/阶段转换才给高 trauma。
- **冲击波**：程序化圆环 + 旋转刻度，按剩余时间收缩，避免“紫色圆叉”这种调试占位感。
- **命中数字**：对象池复用，暴击金色放大，普通伤害白灰；超过 50ms 的连续命中合并音效。

### 2. 从 UIEffect / SoftMask 借“层级清楚”的界面
- 顶栏统一 126 高，生命/经验文字左对齐，修复了文字被裁到屏幕外。
- 场地预览不再用 `Mask`，改为按目标比例创建 `SpriteFrame` 的 `rect`，避免 Cocos 运行时 `getComponent: Type must be non-nil`。
- Boss 血条、波次横幅、连击、濒死提示分层：Boss 条 `y=-190`，横幅 `y=-286`，连击 `y=-378`，濒死 `y=-405`，绝技按钮 `y=-422`。
- 横幅优先级：波次 2、升级 2、绝技 3、Boss 4；低优先级不会顶掉高优先级。

### 3. 从 postprocessing / Kino 借“克制的全屏反馈”
- 低血量红边从 3 层硬边改为 4 层渐变（band 24/52/88/124，alpha 72/40/20/8），避免像报错边框。
- 战斗常驻不再画整圈青色高亮，改为四角 58px 取景框刻度，透明度 20–38 呼吸。
- 全屏闪光只用于绝技、Boss 击破、升级，默认强度 0.28–0.6，不遮挡 HUD。

## 三、没有直接照搬的部分

| 项目 | 未照搬原因 | 当前替代 |
|---|---|---|
| NovaShader 软粒子/溶解 | Cocos 3.8.8 内置粒子与自定义 effect 接入成本高，且微信小游戏对 shader 变体敏感 | 程序化圆环、叠层透明度、暖色刻度；保持 60fps 优先 |
| ShinyEffect 扫光 | 需要额外材质与 UI 批次，容易破坏合批 | 横幅顶部 2px 光带、按钮描边高光 |
| postprocessing 完整后处理链 | 会增加全屏 RT 与移动端带宽 | 只用 HUD Graphics 做暗角/闪光 |
| UIEffect 的材质滤镜 | 运行时动态材质在微信小游戏上有兼容风险 | 直接改 Label/Sprite 颜色与描边 |

## 四、验收

- `tsc -p tsconfig.json --noEmit`：通过。
- 核心/武器/Boss/特效/绝技测试：**82 项通过**。
- H5 release：`build/release-eNiP4c/web-mobile` 可运行。
- 微信小游戏 release：主包 **1,912,198 / 4,194,304 B**，通过；`subpackages\skins` 已分包。
- 无头 Chrome 实机：80 轮连续操作 0 pageerror；详细记录见 `docs/80轮体验审查记录.md`。
