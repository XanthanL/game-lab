# GAME LAB

[![Pages](https://img.shields.io/badge/Live%20on-GitHub%20Pages-orange)](https://xanthanl.github.io/game-lab/)

这里放着我零散写下的前端东西——主要是游戏，外加几个自己用的小站和小工具。
首页上每一条只要能点开，就是已经部署好、直接玩的东西：不用装、不用注册、也不用你构建。

这也是我对一个反复出现的问题的草稿本——*一个 HTML 文件到底能走多远？*
恐怖游戏、Vampire 2D 和其中一部舞台剧，各自都收在一个零依赖的单文件里；
而十一部舞台剧，是同一句话分别交给 11 个 coding agent 各自导出来的。

🔗 **<https://xanthanl.github.io/game-lab/>** · [English](README.md)

---

## 游戏

| | 是什么 | 路径 |
|---|---|---|
| **奇点回响**<br>*Singularity Echo* | 惯性漂移的星域 roguelike 弹幕射击：三艘船体拖着彗尾出击，27 种模块升到 LV6 触发镀金质变，每 5 波巨像降临（母岩 / 虚空之眼 / 双子 / 九首巨兽 / 环带狱卒 / 终焉回响），第 30 波肃清星域通关后可无尽漂移；屏外目标在屏幕边缘有同色亮点指方向，ESC 看构建与状态，进度自动缓存、关页可续；260KB 单页，内置粒子引擎与 WebGL 星云（跑不动会自动降档），键鼠或触屏。 | [`/singularity-echo/`](https://xanthanl.github.io/game-lab/singularity-echo/) |
| **微软大战代码**<br>*Microsoft vs. Code* | 梗图改编的恶搞塔防：5 章 10 关把 PvZ 元游戏全搬进程序员世界——离线机房 / 冲突水道 / 祖传迷雾 / 跨域高墙，★ 经济 + npm 商店（鸭店主）+ 副业花园 + 每行 Ctrl+Z，手机可玩。 | [`/microsoft-vs-code/`](https://xanthanl.github.io/game-lab/microsoft-vs-code/) |
| **植物大战僵尸**<br>*Plants vs Zombies* | 完整复刻：23 关 6 世界、26 植物 17 僵尸 2 Boss，阳光经济与波次节奏。美术全部矢量代码绘制，仓库里没有一张游戏图片。 | [`/PVZ/`](https://xanthanl.github.io/game-lab/PVZ/) |
| **强渡火星**<br>*Forcing Mars* | 杀戮尖塔式卡牌构筑：30 卡 / 12 遗物 / 6 药水 / 4 职业，从火星地表下潜到 2000 米地核。有真实结局，中英双语。 | [`/forcing-mars/`](https://xanthanl.github.io/game-lab/forcing-mars/) |
| **咒 · 怨宅**<br>*JYU / Cursed House* | 第一人称中式恐怖：5 章 6 张地图，单文件里的 DDA 光线投射；怨灵会 BFS 寻路、有视野锥，仪式推进后听觉变灵敏。衣柜躲藏、屏息机制、程序化 WebAudio，手机可玩。 | [`/cursed-house/`](https://xanthanl.github.io/game-lab/cursed-house/) |
| **欧陆风云 · 1444**<br>*Europa 1444* | 浏览器大战略：手绘欧洲 / 北非 / 安纳托利亚地图，60+ 国家 1444 开局，经济 / 外交 / 战争 / 围城 / 历史事件，纯静态无构建。 | [`/europa/`](https://xanthanl.github.io/game-lab/europa/) |
| **Vampire 2D** | 顶视角自动攻击生存：5 种武器 6 种被动，升级三选一，180 秒起遭遇 Boss 并有鲜血狂潮事件，同屏 220 只。45KB 单文件，键鼠。 | [`/Vampire-2D/`](https://xanthanl.github.io/game-lab/Vampire-2D/) |
| **奇点旅途**<br>*Singularity Voyage* | 惯性漂移的太空弹幕 roguelike：5 艘船体、十二段航程、29 种模块满级镀金质变，每次升级都会往飞船上挂一件看得见的配件，通关后转入无尽深渊。手机横屏可玩，中英双语。 | [`/singularity-voyage/`](https://xanthanl.github.io/game-lab/singularity-voyage/) |
| **强渡宇宙**<br>*Forcing Cosmos* | 像素卡牌构筑：从火星一路杀到深空奇点，三幕 18 种敌人，四种结局。 | [`/forcing-cosmos/`](https://xanthanl.github.io/game-lab/forcing-cosmos/) |
| **死库存**<br>*Dead Stock* | 4 人联机（或单机）搜刮撤离恐怖：150 秒内在随机生成的废弃三号仓搬货、躲三种随时间变快的怪物，拉下撤离闸后赶回货梯，撤离阶段怪物狂暴。倒下的人变成残响，穿墙移动——能推搡队友、敲出声响引怪、给活人报点。值班舱商店全队生效永久升级，夜班指标、达标 15% 加班费、装备五折回收。确定性模拟层浏览器 / Node 共用；联机跑零依赖 WebSocket 服务端（`node dead-stock/server.js`，4 位房间码，30Hz 权威 tick）。Canvas 2D 雾中手电光锥 + 程序化 WebAudio。 | [`/dead-stock/`](https://xanthanl.github.io/game-lab/dead-stock/) |

## 实验

| | 是什么 | 路径 |
|---|---|---|
| **像素舞台剧 · 十一部**<br>*Persona* | 同一句话原封不动发给 11 个 coding agent——「新建子目录，在前端实现一部像素动画舞台剧，从剧本到演出，纯前端」——得到 11 个答案：5 部改编《三体》，5 部各自在黑暗里点了一盏灯，1 部进了妖怪夜市。每部 892–2219 行。 | [`/persona/`](https://xanthanl.github.io/game-lab/persona/) |
| **ASCII ∴ LAB** | 把汉字或英文写成 ASCII 图：6 种字体（含 CJK 字形）、4 种字形、6 套笔触（经典字符、方块、笔刷、盲文），输出宽度 / gamma / 阈值可调，可复制图片、存 PNG 或复制纯文本。 | [`/ascii-art/`](https://xanthanl.github.io/game-lab/ascii-art/) |

## 站点

| | 是什么 | 路径 |
|---|---|---|
| **树言 · 旅记**<br>*Shuyan Travel* | 私人旅行时间线：53 篇长文札记、53 个地点——八年驾车，之后两年零一个月徒步走完西南→东北对角线（雨崩到鹤岗）。路线用本地 vendored 的 Leaflet 画。 | [`/shuyan-travel/`](https://xanthanl.github.io/game-lab/shuyan-travel/) |
| **Electric Mirage** | 以 XanthanL 名义发的 5 首曲子，站内流式播放（缓冲探测 / 重试 / 拖动 / 自动续播），中英双语。也收录《静电合唱团》——一首用 numpy 从零合成、自带 Web Audio 可视化的曲子。 | [`/XanthanLMusic/dist/`](https://xanthanl.github.io/game-lab/XanthanLMusic/dist/) |
| **金价观象台**<br>*Golden Wind* | 金价看板，Next.js 静态导出：实时报价 + 均线 + 金叉 / 死叉标记（lightweight-charts）。 | [`/golden-wind/out/`](https://xanthanl.github.io/game-lab/golden-wind/out/) |
| **共振纪元**<br>*Resonance Era* | 25 章硬科幻长篇（约 33.6 万字）：架空宇宙纪元 1018 年，六层级垂直社会、多走一步都要扣钱的度规阻力梯度，以及一个不该被听见的 12.7Hz 共振频率。克莱因蓝阅读器——日/夜双主题、字号行距可调、手机端抽屉目录、`#/3` 深链直达。 | [`/resonance-era/`](https://xanthanl.github.io/game-lab/resonance-era/) |
| **ARH — 意识形态坐标测试** | 7 个维度的光谱定位问卷，30 / 65 / 95 题三档。 | [`/ARH/dist/`](https://xanthanl.github.io/game-lab/ARH/dist/) |

## 各项目文档

本文件只做总览，细节留在各自目录里。四个文档值得打开：

| 文档 | 内容 |
|---|---|
| [`PVZ/README.md`](PVZ/README.md) | 真正的操作手册：按键表、响应式 / `devicePixelRatio` 布局策略、draw-call 与渐变缓存性能笔记、如何接入 CC0 贴图集、`node test/smoke.js` |
| [`forcing-mars/README.md`](forcing-mars/README.md) | 不是手册，是游戏剧情文本，逐层下潜到 2000 米 |
| [`XanthanLMusic/musics/README.md`](XanthanLMusic/musics/README.md) | 《静电合唱团》：numpy 合成规格——音色表、结构、母带链 |
| `persona/<agent>-<model>-<title>/README.md` | 11 部里有 6 部自带 agent 写的说明 |

## 目录结构

```
game-lab/
├── index.html            上面的总索引——排版驱动，无图片，中英双语
├── 404.html              Pages 404
├── assets/               共享样式、共享 i18n、分享卡生成器、站点 og 图
├── cursed-house/         单文件光线投射恐怖          (static)
├── forcing-mars/         Phaser 3 卡牌构筑           (static, CDN)
├── PVZ/                  canvas 塔防                (static)
├── microsoft-vs-code/    梗图恶搞塔防               (static)
├── Vampire-2D/           单文件生存                 (static)
├── dead-stock/           4 人联机搜刮撤离恐怖       (static + 可选 ws 服务端)
├── singularity-echo/   星域 roguelike 弹幕射击，vendored 特效 (static)
├── europa/               1444 大战略                (static)
├── persona/              11 部像素舞台剧 + 子索引    (static)
├── ascii-art/            ASCII 文字工坊             (static)
├── shuyan-travel/        旅行时间线 + 地图          (static, Leaflet vendored)
├── resonance-era/        25 章硬科幻小说 + 阅读器     (static, 克莱因蓝)
├── testing-example/      13 套站点样例（含 1 套双语医院） (static + 一个 Astro 构建)
├── XanthanLMusic/        音乐站 → dist/ 已提交      (Vite + React 19)
├── golden-wind/          金价看板 → out/ 已提交     (Next.js 静态导出)
└── ARH/                  7 维意识形态问卷 (30/65/95 题) → dist/ 已提交 (Vite + React)
```

静态目录只需要一个服务器；凡是 `dist/` 或 `out/` 结尾的都是**已提交的构建产物**——见[部署](#部署)。

## 本地预览

要从**仓库的上一级**起服务，这样 URL 才会和 Pages 一样带上 `/game-lab/` 段：

```bash
cd ..                              # 到仓库的上一级
python -m http.server 8000
# → http://localhost:8000/game-lab/                首页
# → http://localhost:8000/game-lab/cursed-house/   任意子项目
```

这一点对金价观象台很关键：它的 Next 导出把 `/game-lab/golden-wind/out/_next/...` 写死了，
如果把仓库根当文档根起服务，所有样式和脚本会整批 404——页面能开但像坏了。
其余项目都是相对路径，两种起法都行。

单文件游戏（咒·怨宅、Vampire 2D）和 ASCII ∴ LAB 没有任何外部资源，奇点回响把唯一的依赖
vendored 在页面旁边——这几个双击 `index.html` 用 `file://` 打开就能用，随手玩一局最方便。

三个带构建的项目要在各自目录里装依赖再重新构建：

```bash
cd ARH            && npm install && npm run build   # → ARH/dist
cd XanthanLMusic  && npm install && npm run build   # → XanthanLMusic/dist
cd golden-wind    && npm install && npm run build   # → golden-wind/out
```

## 部署

`.github/workflows/pages.yml` 在每次 push 到 `main` 时**原样发布仓库根目录**。
这一件事决定了三条规矩，破任何一条都会让子项目上线 404：

1. **构建产物有意入库，不在 CI 里构建。** `ARH/dist`、`XanthanLMusic/dist`、`golden-wind/out`
   是有意放进版本树的——它们的 `.gitignore` 刻意不忽略这些目录。改了源码就重新 build、两个都提交。
2. **base 路径钉死在 `/game-lab/` 子路径下。** ARH 和 XanthanLMusic 用 Vite `base: './'`
   （相对路径，挂哪都行）；golden-wind 必须在 `next.config.mjs` 里保持
   `basePath: '/game-lab/golden-wind/out'`，与 `out/` 实际落点一致。Next.js 解析不了相对资源
   URL，所以这行字面量必须逐段对上。
3. **根目录的 `.nojekyll` 不能删。** 否则 Pages 会跑 Jekyll，而 Jekyll 会把 `_next/` 静默丢掉——
   整个看板上线就是空的。

另外每次 push 都会跑 `.github/scripts/link_check.py`（零依赖，只用标准库）：遍历全部 HTML，
任何解析不到实体的内部链接都会让发布失败。它存在的原因是——构建产物里如果写死根绝对路径
（`/_astro/…`），页面照样打得开，只是所有资源在静默 404，流水线里没有别的环节会发现。
本机跑：`python .github/scripts/link_check.py`。

分享缩略图：`python assets/gen_share_cards.py` 一次重画全站 11 张（需要 Pillow + numpy）。
微信在聊天里把 `og:image` 裁成很小的正方形缩略图，所以这些图**本身就是 1200×1200 正方形**、
**只有纯中文**；但**不做统一模板**——每张都按它自己项目的长相画：
草坪加种子栏的是植物大战僵尸，羊皮纸加罗盘的是欧陆风云，纯黑加血红咒印的是怨宅，
白窗加绿按钮的是微软大战代码……底色、主色、字形气质都取自各站点自己的 CSS
（采集脚本见 `.workbuddy/shots/probe-style.js`）。`assets/share_kit.py` 是共用的字体 / 纹理工具箱。

## 生成物

站里有两层文件是「源码 → 生成物」，两者都要入库。改源码之后必须重跑生成器。

- **皮肤 CSS**：`assets/index.css` 是源码，页面只加载 `assets/skins/<风格>.css`
  里的一张自包含样式表（约 89 KB，原文件 459 KB）。改完 CSS 跑
  `python assets/split_skins.py`。生成器**保留每套皮肤内部的原始规则顺序**——
  `index.css` 末尾的风格增强层靠源序压过前面的声明，简单拆成「core + 补丁」
  会让它静默失效。`node tools/probe-skins.cjs` 会把 52 套皮肤逐项与全量原版
  比对计算样式（需要 Chrome + puppeteer-core）。
- **入口页基线**：`python tools/inject_site_baseline.py` 给各入口补 favicon、
  description、图片的 `decoding="async"` 和 `assets/gl-back.js` 返回链接。
  脚本幂等；`ARH/dist`、`XanthanLMusic/dist`、`golden-wind/out` 是入库的构建产物，
  每次 rebuild 之后要重跑一次。

推送前跑 `python .github/scripts/link_check.py`。

## 不在本仓库

跑不进浏览器的工程统一放在仓库根下的 `local-only/`，这个目录被 `.gitignore` 整目录排除——
不推送、不部署、也不上首页。目前有：

- **Protocol Extract** — Godot 4.5 工程（引擎二进制、shader、场景资源）。
- **Minecraft** — Fabric Java 模组（gradle 缓存、世界存档、jar）。

所以首页列出的就是全部会上线的东西——一条能点，就说明它在仓库里、也在 Pages 上；
反过来没列出的项目，仓库里也没有它。

## 致谢与说明

- 代码与文字均为原创，除以下例外：强渡火星的美术 / 音频由 prompt 生成
  （清单见 `forcing-mars/ART_ASSETS.md`）；树言·旅记 vendored 了 Leaflet（BSD-2）；
  奇点回响 vendored 了 Proton（MIT），星云层改编自
  PavelDoGreat/WebGL-Fluid-Simulation（MIT）。
- 这里的植物大战僵尸是机制研究，**矢量美术全部从零绘制**——不含任何原作素材。
- 这里的奇点回响起步于对 Chasing Carrots《Nova Drift》的机制致敬——美术全部 canvas 代码绘制、
  音效全部 WebAudio 合成，没有任何复制。
- `persona/` 各目录保留下发时的 agent 与 model 名称；它们是实验结果，不是品牌标识。
