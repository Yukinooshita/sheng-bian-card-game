# 升变卡牌 · 可联机原型 v0.9.0

[![tests](https://github.com/Yukinooshita/sheng-bian-card-game/actions/workflows/test.yml/badge.svg)](https://github.com/Yukinooshita/sheng-bian-card-game/actions/workflows/test.yml)
[![release](https://img.shields.io/github/v/release/Yukinooshita/sheng-bian-card-game?label=下载)](https://github.com/Yukinooshita/sheng-bian-card-game/releases)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

一个按手写规则做成的 1v1 卡牌对战原型：**浏览器打开就能打**，两个人在不同设备上联机，规则数值与卡池都能自己改。零依赖，服务端权威，带机器人自测和观战。

![牌桌](docs/screenshots/table.webp)

- **不需要 `npm install`**：只用 Node 自带模块（HTTP + 自己写的 WebSocket）
- **不需要上架**：双击 `启动游戏.bat` 就是一台服务器，网址发给朋友就开局
- **服务端权威**：部署、升变、攻击、伤害全部在 `engine/` 判定；本地/局域网由 `server.js` 调用，静态页公共中继由房主浏览器调用同一套引擎（适合朋友间娱乐，见下方静态网页版说明）
- **24 套卡组全部可用**：魔法少女小圆 / 海贼王 / 孤独摇滚 / 结城友奈 / 学院孤岛 / 少女乐队的呐喊 / 迷途之子 / Another / 黑岩射手 / 寒蝉鸣泣之时 / 轻音少女 / GQuX / BLACK SOULS 2，再加未闻花名、凉宫春日的忧郁、漆黑的子弹、NOeSIS、少女终末旅行、摇曳百合、夏洛特、中二病也要谈恋爱、Little Busters、少女歌剧和初始卡组
- **机制全部接线**：部署时 / 亡计 / 进入墓地 / 离开场上 / 受伤 / 击杀 / 弃牌 / 除外 / 修复 / 幻象 / 装置 / 限制解除等触发都已经接上，24 套都能按卡面效果打，不再有"实验"标签
- **单机练习**：大厅点"自己打自己 · 单机"，选两边的卡组，就能在一台设备上轮流操作甲乙两方，用来试卡组

| 观战 | 手机 |
| --- | --- |
| ![观战](docs/screenshots/spectate.webp) | ![手机](docs/screenshots/mobile.webp) |

一个人也能打：大厅的"自己打自己 · 单机"选好两边卡组，轮到哪一方画面就自动切到哪一方：

![单机](docs/screenshots/solo.webp)

- **引擎按职责拆开**：`engine.js` 只做装配（87 行），规则在 `engine/game/*`（16 个模块），154 个卡面用到的效果 op（注册 169 个）在 `engine/ops/*`（15 个模块），19 套卡组的接线在 `engine/wiring/*`（一套一个文件）；`test/arch.js` 守着"op 都有实现、单文件不超 400 行、接线表不被合并回巨型对象"
- **弃牌看得见**：需要弃牌时手牌上方滑出选择条，选中的牌弹一下、确认后飞进弃牌区，右侧「弃」的数字同时亮起；右上角写明这次是谁的效果、要弃几张
- **顺手一点的界面**：大厅卡组可搜索，每套能先「看卡表」不选也能看；牌桌的战报能收起、右上角随时「返回大厅」，选中能直出的手牌（Ⅰ 级 / 不占槽 / 非唯一最高）后直接点空部署槽落位；点击单位 / 装置在右侧信息栏看详情与操作（与遮罩弹层互斥），手牌里的累积加成（+20/+20 这类）直接标在卡角上；需要选目标的指令会高亮所有可选单位（包括"任意一方单位"的卡）
- **每局都能重演**：对局自带一个种子，同一个种子 + 同一串出牌顺序，走出来的局面和指纹一定一样；`game.record()` 只存「种子 + 卡组 + 动作」（一局几 KB），`replay()` 能从头重跑到最后一步，报 bug 时贴种子就能精确复现

选中一张手牌，完整说明连同关键词释义显示在手牌上方（占布局，不会盖住牌库/弃牌一行），点右上角 × 收起；对局中随时点右上角"卡组说明"看整套牌：

| 选中看完整说明 | 卡组说明 |
| --- | --- |
| ![卡牌详情](docs/screenshots/detail.webp) | ![卡组说明](docs/screenshots/deck.webp) |

---

## 快速开始

### 方式一：下载整合包（Windows，最省事）

到 [**Releases**](https://github.com/Yukinooshita/sheng-bian-card-game/releases) 下载 `sheng-bian-v0.9.0-win-x64.zip`（已内置 Node 运行时，解压即玩）：

1. 解压到任意位置（别只解压到 C 盘根目录）。
2. 双击 **`启动游戏.bat`**，窗口里会打印本机与局域网网址。
3. 浏览器打开 `http://localhost:8080`。
4. 一个人先试：点大厅的 **"自己打自己 · 单机"**，选两边的卡组直接开局；或者开两个标签页，一个"创建房间"另一个输房间码"加入"。
5. 想确认没坏：双击 **`自测.bat`**，12 步跑完（压缩包里带了 `test/` 和 `tools/`，不用另装东西）。

### 方式二：clone 仓库 / 用 GitHub 下载源码

```bash
git clone https://github.com/Yukinooshita/sheng-bian-card-game.git
```

`runtime/node.exe` **不在仓库里**（83MB 会让 clone 很难受，也不适合入库）。第一次双击 `启动游戏.bat` 时，它会自动调用 `get-node.ps1` 下载一次免安装 Node（约 34MB）到 `runtime/`，之后就不再下载。

也可以手动跑：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\get-node.ps1
```

### 方式三：用系统 Node

```bash
node server.js 8080      # 或 npm start
```

### 和朋友玩

- 同一个 WiFi：把窗口里 `http://192.168.x.x:8080` 发给朋友，填 4 位房间码加入。
- 异地：房主做一次内网穿透（cpolar / natapp / ngrok），把公网网址发出去。
- 房间满了也能看：填房间码，点 **"观战"**——不占座位、看不到双方手牌、不能操作。

详细步骤（含防火墙、端口占用、部署到云服务器）见 **`使用说明.md`**。

### 静态网页版（GitHub Pages）：公共中继联机 + 离线单机

不需要电脑开服务器：push 到 `main` 后由 GitHub Actions 自动把 `public/` 和 `engine/` 发布到 GitHub Pages（`.github/workflows/pages.yml`，只复制文件、不打包），地址固定为 `https://<用户名>.github.io/sheng-bian-card-game/`（首次使用需在仓库 Settings → Pages 把 Source 设为 GitHub Actions）。

- 页面打开后浏览器发现没有同源联机服务器，会自动进入**在线联机模式**：大厅照常支持创建房间 / 加入 / 观战 / 自己打自己 · 单机，房间码仍是 4 位。
- **房主浏览器当裁判**：房主的浏览器里直接运行同一套 `engine/` 规则，客人/观战者通过公共 MQTT over WSS 中继（默认 `wss://broker.emqx.io:8084/mqtt`，可在网址后加 `?relay=wss://你的broker` 换地址）与房主收发与本地 `server.js` 同格式的消息。
- **重连与恢复**：客人/观战刷新或断网后凭本地 token 自动回到原座位并补发状态；房主同一标签页刷新会从 `sessionStorage` 恢复房间并用记录重放对局，再向所有人重推大厅/牌桌；房主关闭标签页或点「返回大厅」即房间关闭，客人会收到提示并回到大厅。
- 公共中继不可用（或离线）时自动退回**离线单机模式**：只保留「自己打自己 · 单机」，规则引擎直接在浏览器里运行；首次联网打开时 Service Worker 会缓存页面、脚本与全部 `engine/*.js`，之后飞行模式、没有 WiFi 也能打开继续打，刷新后同一标签页还能恢复上一局。
- 之后每次更新只要 `git push`：联网打开时会在后台更新缓存，最迟下一次打开生效（首次打开仍直接取最新），不需要重新生成任何文件。
- 限制：房主必须保持页面打开；由房主浏览器判定，适合朋友间娱乐，不防房主作弊；消息经公共 broker 明文转发，不要用于正式比赛或敏感内容；不换房主。
- 微信内置浏览器对本地缓存支持较差，建议用系统浏览器打开（iOS 可「添加到主屏幕」）。

---

## 规则速览

| 项 | 说明 |
| --- | --- |
| 卡组 | 24 张单位 + 3 张指令；牌库抽空时洗弃牌区回去 |
| 回合 | 每回合 3 行动点：部署 1、攻击 1、指令按卡面消耗；升变本身不花行动点（被遏制时才加费）；剩余行动点可换抽牌 |
| 生命 | 玩家 10 点；单位攻击玩家按"单位等级"掉血；敌方场上有单位时不能打脸 |
| 等级 | Ⅰ 级直接部署；Ⅱ~Ⅴ 用升变：Ⅱ=Ⅰ×1；Ⅲ=Ⅰ×2 或 Ⅱ×1；Ⅳ=Ⅰ×3 或 Ⅲ×1；Ⅴ=Ⅱ×2 或 Ⅳ×1 |
| 槽位 | 3 个部署槽，升变后新单位落在材料的位置 |
| 耐久 | 单位每回合开始耐久 -1，归零进弃牌区；血量归零进阵亡区 |
| 取整 | 攻击/伤害/单位血量按 5 的倍数向上取整，上限 995；玩家生命不取整、可超过 10 |
| 关键词 | 迅速 / 闪击 / 连击 / 防御 / 反击 / 群攻 / 弹射 / 隐匿 / 冲击 / 追击 / 眩晕 / 凋亡 / 压制 / 装备 / 格挡 / 光环 / 唯一 / 亡计 / 除外回场 …（完整表见 `卡表.md`） |

已实现的功能清单与"故意先没做"的部分见下方表格。

<details>
<summary>已实现（点开）</summary>

| 规则 | 状态 |
| --- | --- |
| 24 单位 + 3 指令、抽牌/换牌、牌库抽空洗弃牌区 | ✅ |
| 行动点 3、部署/攻击/指令消耗；升变免费 | ✅ |
| 玩家 10 生命、按等级掉血、有单位时不能打脸 | ✅ |
| Ⅰ 级直接部署、Ⅱ~Ⅴ 按配方升变 | ✅ |
| 部署槽 3、部署当回合不能攻击（迅速/闪击例外）、攻击后"已行动" | ✅ |
| 耐久每回合 -1、归零进弃牌区、血量归零进阵亡区 | ✅ |
| 防御 / 反击 / 群攻 / 弹射 / 隐匿 / 冲击 / 追击 / 眩晕 / 凋亡 | ✅ |
| 指令用后进弃牌区、同一指令第 3 次除外 | ✅ |
| 亡计：己方回合从阵亡区发动，结算后除外 | ✅ |
| 被攻击抽 1、回合结束剩点换抽牌、第 2 回合起每回合抽 2 | ✅ |
| 按 5 取整、超过 995 截断 | ✅ |
| 房间码联机、状态同步、断线/刷新回座位 | ✅ |
| 观战：多人围观、不占座位、看不到双方手牌 | ✅ |
| 单机练习：同一设备开一局，甲乙轮流操作、视角自动翻面、可重开 | ✅ |
| 选中手牌看完整说明：全文 + 关键词释义 + "现在能不能打出" | ✅ |
| 弃牌自己选：回合结束弃牌、被攻击弃牌、效果弃牌都会弹出选择条，不再随机丢 | ✅ |
| 扣己方血的卡（御灶神二选一、古手梨花等）由你指定谁挨打 | ✅ |
| 指令结算异常时整局回滚，行动点不会白扣 | ✅ |
| 对局内"卡组说明"：本卡组全部卡牌、张数、数值与关键词释义 | ✅ |
| 装备 / 连击 / 相邻光环 / 唯一单位 / 压制 / 眩晕多回合 / 进墓触发 / 除外回场 / 衍生物 | ✅（第二批发掘的新卡组带进来的机制） |
| 回合结束 / 受到伤害 / 击杀 / 弃牌时 / 除外时 / 洗牌库 触发 | ✅（24 套用到的都接了） |
| 装置系统：独立装置区、不占部署槽、每回合掉耐久、装备到单位身下加攻血/防御/反击；耐久耗尽或受到致命伤害离场默认进阵亡区并算阵亡（可发动亡计，被召回手牌等替代去向除外） | ✅ |
| 格挡：免疫下一次受到的伤害（任意来源，伤害为 0 也消耗；不可叠加；跟牌跨区域保留，离场后恢复） | ✅ |
| 海贼王重做：新人可装备双方场上单位与装置、超新星 1 行动点直跃 Ⅳ 并继承装备、皇副动态光环、四皇双向眩晕与不受敌方指令影响、见闻色查看敌方手牌选牌放牌库底 | ✅ |
| 少女乐队：部署后己方全场含装置加防、己方冲击伤害 +10 且每次冲击事件按光环张数抽牌、受击压制单位冲击伤害翻倍、实际反击后抽牌、安和昴手选压制与一次性冲击 +30、井芹仁菜冲击 AOE 20、不登校按反击 + 防御加攻并恢复冲击、熙熙攘攘也算作冲击 | ✅ |
| 迷途之子：部署条件分支、削耐久并压制相邻、追击、除外手牌换行动点 | ✅ |
| Another：顺序抽取与洗牌后顺序取（返回进卡组顶、装置返回保留固有关键词）、回合开始基础抽牌与额外抽牌拆为两个事件（三神怜子按额外抽牌事件触发）、樱木由加利抽 3 选 1 返回其余弃掉其余、赤泽泉美入场后立即攻击（不耗 AP 与次数）、见崎鸣墓地顶 3 张取回 / 召回 1 / 手牌入墓地底、榊原恒一返回任意单位或装置并令所有者抽 2、不存在的人按隐匿数快照重复、意外 +40/+30 且当前等级 +3 后立即攻击（含装置）、合宿限 2 次并令全场凋亡后等量弃抽 | ✅ |
| 黑岩：弃牌联动（弃掉时）、遏制与完全遏制、击杀触发、手牌成长、抽牌封锁、Ⅵ 级升变 | ✅ |
| 寒蝉：御灶神流转与弃掉时加牌、己方伤害归属、洗牌库 / 掉血永久随牌成长、相邻压制、惩罚可跳过选目标、雏见泽逐张选目标后正常结束回合 | ✅ |
| 轻音：部署联动、不占部署槽（平泽忧不能直出）、真锅和唯一最高直出与动态光环、中野梓条件迅速与强制结束手选压制、按等级数加成的含装置效果、强制结束回合与「结束回合时」触发、滑滑蛋眩晕装置与召回平泽忧 | ✅ |
| 未闻花名：修复只对实际受伤生效并触发鹤见知利子 +20/+20、本间芽衣子部署手选双方单位或装置修复与全场 10 点亡计、久川铁道受伤抽 1、安城鸣子让敌方已受伤单位受任意来源伤害 +20、松雪集冲击 50 与己方伤害恢复攻击次数/冲击、宿海仁太部署前召回本间芽衣并让己方亡计触发 2 次、本间芽衣部署与回合开始 AOE、亡计修复己方全体并免己方伤害、十年后八月的重逢按上回合己方亡计次数加本间芽衣子 | ✅ |
| NOeSIS：人偶装置进墓抽 1 并手选己方单位或装置受 10 伤换生命 +1（跳过或没单位则生命 -1）、遥进墓拿人偶、由羽回合结束双方各手选 1 张手牌入墓换 2 张人偶、时雨受伤让相邻 +10/+10 并修复、小夜美受伤手选压制 1 层与攻击单位前弃牌每张 +30、那由多闪击固有与入墓 / 受伤给己方 +10/+10、鹰白千夜部署弃数张手牌换等量耐久 -1 且阵亡召回鹰白一夜、鹰白一夜回合结束双方各弃 3 张换 6 张人偶且亡计除外 25 张召回千夜、红皮书耐久 7 递增人偶、屠杀按入墓张数逐波全场 30 并按阵亡加生命与人偶、追杀 3 费 8 张那由多进弃牌区 | ✅ |
| 初始 / 凉宫 / 漆黑的子弹 / 少女终末旅行 | ✅（限制解除、放逐、生命流失 +1、AP 债、终末八月） |
| 摇曳百合 / 夏洛特 / 中二病 / Little Busters / 少女歌剧 | ✅（返回牌库顶、弃牌分支、除外加攻、0 费双倍、装备防御/修复、幻象、冲击 60、东京塔） |

</details>

<details>
<summary>故意留白 / 待确认（点开）</summary>

| 规则 | 为什么先留白 |
| --- | --- |
| 卡面里"选择手牌 / 选择目标" | 弃牌、扣己方血、见闻色查看敌方手牌选牌已经可以自己选（底部的选择条）；"从墓地/除外区挑哪一张召回"仍然是自动挑最近的，暂没做选牌列表 |
| 异名 / "攻击 -1" | 异名按"其它同名以外的己方单位"近似；"攻击 -1"按 -5 攻击结算 |
| "部署时 / 部署后" 时点 | 尚未区分先后钩子，属于规则细化阶段 |
| 人机 AI | 单机是"自己打自己"（轮流操作双方），不是 AI 对手；AI 留给下一阶段 |
| 账号、排行榜 | 下一阶段功能 |
| 卡组编辑器 | 现在加卡组要改文件 |

`BRT概念与规则.md` 附录列了原稿字迹取舍与实现现状，改之前最好先跟作者确认。

</details>

---

## 目录结构

```
升变卡牌/
├─ 启动游戏.bat          Windows 双击即开服务器（缺 Node 时自动下载）
├─ 自测.bat              改完规则跑一遍
├─ get-node.ps1          下载免安装 Node 到 runtime/（runtime 不入库）
├─ AGENTS.md             给 AI 编码助手的项目约定（Cursor/Claude Code/Codex 会自动读）
├─ server.js             零依赖 HTTP + WebSocket：房间、座位、观战、重连
├─ engine/
│  ├─ config.js          所有数值（生命/行动点/槽位/抽牌/耐久/升变配方/取整）
│  ├─ cards.js           45 张卡 + 5 套正式卡组 + 关键词中文名
│  ├─ cards_extra.js     19 套扩展卡组的卡面数据（脚本从卡组文本导入，见文件头注释）
│  ├─ effects_extra.js   接线合并 + readyDecks / deckParts（70 行）
│  ├─ wiring/            每个卡组一个接线文件（kessoku / mayfly / … / revuestar，纯数据）
│  ├─ engine.js          装配层：Game 构造函数 + 把 game/* 装到原型上
│  ├─ rng.js             种子随机（洗牌 / 先手 / 随机目标都走它）
│  ├─ record.js          按记录重放 replay()
│  ├─ shared.js          跨模块小工具（otherOf / fail / shuffle / r5 / cidOf / zoneEntry / capNum）
│  ├─ game/              规则结算：core / recalc / status / state / cards / combat / units / device /
│  │                     deploy / turn / effects / commands / picks / banish / record / view（一文件一件事）
│  ├─ ops/               154 个卡面用到的效果 op（注册 169 个），按主题分成 15 个模块（basic / board / summon / onepiece / …）
│  └─ wiring/            19 套卡组的接线数据，一套一个文件
├─ public/
│  ├─ index.html         大厅 + 牌桌（按序加载样式与脚本）
│  ├─ style.css          基础变量 / 顶栏 / 大厅 / 卡组一览
│  ├─ table.css          牌桌 / 卡牌 / 装置
│  ├─ table-landscape.css 横屏牌桌：标准（1366×768 基准）/ 紧凑（844×390 基准）
│  ├─ overlay.css        中线选择条 / 信息栏详情 / 弹层 / 竖屏旋转遮罩与启动遮罩
│  ├─ sw.js              Service Worker：缓存优先竞速、后台更新、断网回退（离线单机版）
│  ├─ manifest.webmanifest / icon.svg   添加到主屏幕用
│  ├─ app.js             入口：事件绑定、快捷键、启动、离线缓存预热
│  └─ js/                交互模块（共用 window.SB）：core / info-rail / engine-loader /
│                        mqtt / room(-util) / relay(-ctx/host/guest/solo) /
│                        local / net / lobby / table / table-devices / panels / panels-detail / mid / actions / overlays
├─ test/
│  ├─ rules.js           基础规则 41 条断言
│  ├─ rules_new.js       新卡组/新机制断言入口（rules_new/part1~part16）
│  ├─ mechanics.js       24 套卡组机制断言入口（mechanics/batch1~4、blackrock、gakkou、higurashi、kessoku 等）
│  ├─ harness.js         规则/机制断言公共夹具
│  ├─ legacy_cards.js    已下线卡面的测试夹具（仅测试注入，不进正式卡池）
│  ├─ arch.js            架构守卫：op 全部有实现、单文件行数上限
│  ├─ fixes.js           反馈修复断言 70 条（指令回滚 / 升变免费 / 可选弃牌 / 装备型单位）
│  ├─ deterministic.js   可复现性 16 条（同种子同指纹 / 回滚不消耗随机数）
│  ├─ replay.js          记录与回放 24 条（整局重放 / 悔棋前缀 / 篡改检测 / 新 pending 动作）

│  ├─ commands_smoke.js  80 张指令卡逐张使用冒烟（+1 张被动卡）
│  ├─ fuzz.js            随机对局模糊测试（INTERACTIVE=1 可测交互模式）
│  ├─ storm_deck.js      单个卡组内战压力测试
│  ├─ sim.js             机器人自动对局（24 套轮转）
│  ├─ net.js             真联机端到端 + 观战
│  ├─ solo.js            单机端到端：双卡组 / 视角翻面 / 重开 / 重连
│  ├─ local.js           离线单机：浏览器加载引擎 + 本地传输层协议（不启服务器）
│  ├─ relay.js           静态页公共中继联机：内存假 MQTT broker + 沙箱浏览器端到端
│  ├─ cdp.js             无头 Edge 截图验收入口（需本机 Edge）
│  ├─ cdp_lib.js         CDP / WebSocket 验收公共库
│  ├─ cdp/               验收场景：lobby / table / spectator / solo / float / pick_cmd（float 为信息栏回归，table 含手机 844×390 紧凑横屏与 390×844 旋转遮罩）
│  └─ export_cards.js    生成 卡表.md
├─ runtime/node.exe      本地运行时（git 忽略，首次运行自动下载）
├─ docs/screenshots/     README 用截图
├─ BRT概念与规则.md       基础概念、游戏规则、术语与原型实现附录
├─ BRT效果描述语法.md     通用效果描述解读（默认约定 / 触发词 / 措辞模板）
├─ BRT卡牌效果特判.md     单卡 / 场景效果理解断言（仅特判与例外）
├─ 使用说明.md            怎么开、怎么联机、异地怎么办、怎么发给别人
├─ 修改指南.md            改数值/加卡/加卡组/加关键词
├─ 卡表.md               自动生成的完整卡表
└─ CONTRIBUTING.md       怎么一起改
```

---

## 引擎架构

引擎是「服务器端裁判」：客户端只发动作，所有判定都在这里做，客户端改不了结果。规则代码按「一层决策、一层结算、一层效果」拆开，**卡面数据和规则实现彻底分开**，单个文件都不超过 400 行（拆分前 `engine.js` 是 3435 行，`applyEffect` 一个 `switch` 就 1640 行）。

### 分层与职责

| 层 | 位置 | 放什么 | 不放什么 |
| --- | --- | --- | --- |
| 数据 | `engine/cards.js`、`cards_extra.js` | 卡面（名称/等级/攻血/关键词文案）、卡组构成 | 任何 if / 结算逻辑 |
| 数值 | `engine/config.js` | 生命、行动点、槽位、抽牌数、耐久、升变配方 | 某张卡的例外 |
| 接线 | `engine/effects_extra.js` + `engine/wiring/*`（19 个卡组一个文件） | 把卡面翻译成 op 列表：`{op:'damage', value:20, target:'chosen'}` | 结算实现 |
| 装配 | `engine/engine.js`（87 行） | `Game` 构造函数 + 把 `game/*` 装到原型上 | 具体规则 |
| 决策 | `engine/game/commands.js` | `action()` 入口：轮到谁、够不够费、有没有待选择 | 伤害怎么算 |
| 状态 | `engine/game/state.js` | `snapshot` / `restore`（出错整局回滚） | 业务判断 |
| 结算 | `engine/game/{cards,combat,units,device,deploy,turn}.js` | 抽弃牌、伤害与攻击、进场离场、装置、部署升变、回合流转 | 某张卡的组合 |
| 效果 | `engine/ops/*.js`（15 个模块 / 154 个卡面 op，注册 169 个） | 每个 op「怎么算」，按主题分组 | 入口校验、视图 |
| 随机 | `engine/rng.js` | xorshift32 种子随机：洗牌、先手、随机目标 | 任何规则判定；别处不许用 `Math.random` |
| 记录 | `engine/game/record.js` + `engine/record.js` | `record()` 取「种子 + 卡组 + 动作序列」，`replay()` 照着重跑 | 存快照、存手牌等隐藏状态 |
| 视图 | `engine/game/view.js` | 谁能看到什么 | 改状态 |

### 目录

```
engine/
├─ engine.js        装配层：Game 构造函数 + Object.assign(Game.prototype, game/*)
├─ shared.js        跨模块小工具：otherOf / fail / shuffle / r5
├─ rng.js           可复现随机源（xorshift32）：next / int / pick / shuffle / state
├─ record.js        按记录重放：replay(Game, record)
├─ config.js        数值
├─ cards.js         基础卡池 + 5 套正式卡组
├─ cards_extra.js   19 套扩展卡组的卡面
├─ effects_extra.js 扩展卡组的 op 接线表
├─ game/            规则结算（按职责，一文件一件事）
│  ├─ core.js       玩家/单位结构、基础工具
│  ├─ recalc.js     永久账本与光环重算 recalcAll / auraTargets
│  ├─ status.js     压制 / 遏制 / 眩晕的添加与到期
│  ├─ state.js      快照与回滚
│  ├─ cards.js      抽牌、弃牌、pending 队列
│  ├─ combat.js     伤害、攻击、阵亡、临时加成
│  ├─ units.js      进场离场、修复、返回、除外、放逐、亡计通知
│  ├─ device.js     装置耐久与销毁
│  ├─ deploy.js     部署 / 升变 / 装备 / 入场事务
│  ├─ banish.js     放逐辅助（指令放逐、入场后立即攻击与收尾）
│  ├─ turn.js       回合开始与结束（含放逐召回与除外返回）
│  ├─ effects.js    触发入口 + op 派发（不含具体 op）
│  ├─ commands.js   action() 与各类动作（成功动作同时写 history）
│  ├─ record.js     record()：种子 + 卡组 + 动作序列 → 一份几 KB 的记录
│  └─ view.js       playerView / view / specView
└─ ops/             效果实现（154 个卡面 op，注册 169 个，按主题分组）
   ├─ basic.js      伤害 / 回血 / 加成 / 抽牌 / 关键词 / 基础弃牌
   ├─ board.js      眩晕 / 压制 / 返回 / 消灭 / 除外
   ├─ summon.js     衍生物 / 清场 / 额外攻击 / 等级耐久
   ├─ zones.js      牌库·墓地·手牌流动
   ├─ misc.js       连击、反击、压制、装备、弃牌惩罚
   ├─ device.js     装置增益、群体伤害
   ├─ exile.js      放逐 / 除外与返回
   ├─ hand.js       手牌上限、抽牌封锁、临时加成、弃牌选择、行动点债务
   ├─ recover.js    洗回、免费部署、复制、集体触发
   ├─ support.js    受伤连招、互毁、击杀惩罚
   ├─ archetype.js  卡组专属连招（人偶 / 红书 / 屠杀 / 星见）
   ├─ finale.js     收尾类（唯一加成、按等级行动点、亡计召回）
   ├─ madoka.js     小圆专属（修复选择 / 立即攻击 / 清场抽牌 / 永久加成）
   ├─ another.js    Another 专属（返回卡组顶 / 召回 / 墓地顶取牌 / 额外抽牌 / 隐匿快照）
   └─ onepiece.js   海贼王专用（格挡授予 / 查看手牌放牌库底 / 范围眩晕）
```

### 架构约定（改代码前先看这段）

1. **一次操作只走一条路**：客户端动作 → `action()` 校验（轮到谁 / 行动点 / pending）→ 结算层方法 → 视图。校验失败用 `fail()`，抛错前不改状态；结算中途抛错由 `action()` 的 `snapshot`/`restore` 整局回滚，行动点不扣。
2. **卡面只写数据**：新卡的效果写成 op 数组，不写函数。op 名字必须是 `engine/ops/*` 里注册过的，写错会在日志里显示「（未实现的效果类型：xxx）」。
3. **加一个 op 的完整流程**：① 在 `engine/ops/` 里选主题最近的文件加 `case`（只写「这个 op 怎么算」）；② 需要选目标就写 `target`，需要玩家做选择就走 pending（见第 6 条）；③ 在 `test/mechanics.js` 加断言；④ `npm test` 全绿再提交。
4. **一个 op 只允许在一个 `case` 里实现**：不要把一个效果拆到「部署时判断 + 攻击时判断 + 回合结束时判断」三处；需要复用就抽成 `this.xxx()` 放到结算层。
5. **状态只能通过方法改**：`players` / `field` / `hand` 的结构只在 `core.js` 的 `makePlayer` / `makeUnit` 里定义；其它地方通过 `this.draw()`、`this.discardNow()`、`this.killUnit()` 这类方法动状态，别直接 `p.hand.pop()`，否则触发（弃牌 / 进墓 / 离场）会漏。
6. **需要玩家做选择的，一律走 pending**：`discardRandom` / `needAllyDamage` 在 `interactive` 模式下会挂起成 `p.pending`，等 `discardPick` / `allyDamagePick`；机器人模式（`interactive:false`）直接随机结算，保证 `sim.js` 能跑。
7. **随机只出现在结算层，而且必须走 `this.rng`**：不要在视图层或 `action()` 里摇随机数；`Math.random` 在 `engine/` 里被 `test/arch.js` 禁掉了（只有 `engine/rng.js` 例外），否则同一份战报重放两次结果就不同。
8. **视图只读**：`view.js` 里的函数不许改状态，只能拼对象；观战视角不能泄露手牌。
9. **视图字段向后兼容**：给前端加字段可以，删字段前先改 `public/js/` 里对应模块。
10. **改了规则就加断言**：`test/rules*.js` 管基础规则，`mechanics.js` 管卡组机制，`fixes.js` 管「出错不扣费 / 不崩」这类回归。没有断言的规则改动视为未完成。
11. **动作入口只有一个**：玩家动作走 `action()`，成功落地才写进 `history`；记录里只放种子 / 卡组 / 动作，不放快照、手牌这些隐藏状态（一局几 KB）。要重放就 `replay(record)`，不要另写一套「模拟对局」。

### 这些约定由测试守着

`test/arch.js` 会检查：

- `cards.js` / `cards_extra.js` / `effects_extra.js` 里出现的每个 `op` 都真的有实现（防止打错字变成「静默不触发」）；
- 没有人偷偷把逻辑堆回 `engine.js`（装配层 > 120 行就报错）、也没有单文件超过 400 行；
- `engine/` 里除 `rng.js` 外没有 `Math.random`（否则对局无法复现）。

可复现性和记录格式由 `test/deterministic.js`（16 条）和 `test/replay.js`（24 条）守着：同种子必须同指纹、被拒绝的行动不能消耗随机数、整局重放要逐项一致、篡改动作必须报出步号。

---

## 测试

```bash
npm test                       # = 下面十二条
node tools/check.js            # 工程自检：编码/BOM/CRLF、语法、坏引用、硬编码密钥
node test/arch.js              # 架构守卫：op 都有实现 / 前后端与测试模块行数上限 / 没有 Math.random
node test/deterministic.js     # 16 条：同种子同指纹、失败回滚不消耗随机数
node test/replay.js            # 24 条：整局重放、悔棋前缀、篡改检测、新 pending 动作
node test/rules.js             # 41 条基础规则
node test/rules_new.js         # 1351 条新机制
node test/mechanics.js         # 920 条卡组机制（四批 + 黑岩 + 学院孤岛 + 寒蝉 + 少女乐队）
node test/fixes.js             # 70 条修复断言（含：指令失败不扣行动点）
node test/commands_smoke.js    # 80 张指令卡逐张使用不报错
node test/sim.js 100           # 100 局机器人对局，查崩溃/非法状态
node test/net.js               # 建房→加入→开局→部署→拒绝非法攻击→重连→观战
node test/solo.js              # 单机：双卡组、甲乙轮流换牌、视角翻面、重开、重连
node test/local.js             # 离线单机：浏览器加载引擎 + 本地传输层协议（不启服务器）
node test/relay.js             # 静态页公共中继联机：假 MQTT broker + 沙箱浏览器端到端
```

`node test/sim.js 40 20261215` 可以按固定序号复现一批对局：同一串 `(种子, 动作)` 走出来的指纹一定一样，报 bug 时把这个种子贴上来就行。

Windows 也可以双击 `自测.bat`。界面改动想看图，跑 `node test/cdp.js`（会输出 13 张截图）。

CI：每次 push / PR 都会在 GitHub Actions 里跑 check / arch / deterministic / replay / rules / rules_new / mechanics / fixes / commands_smoke / sim / net / solo / local / relay（`.github/workflows/test.yml`）。

当前状态：`152 项架构检查 + 16 + 24 + 41 + 1359 + 1248 + 72 条断言通过`、`80 张指令逐张使用无异常`、`24 套卡组 40 局机器人对局全部跑完`、`同种子同指纹`、`联机 / 观战 / 单机 / 离线单机 / 公共中继联机 / 浏览器验收通过`。仓库里共 24 套卡组（全部正式），243 张卡。

---

## 一起改

看 **`CONTRIBUTING.md`**。要点：

1. 从 `main` 切分支，一个 PR 只做一件事
2. 改卡池优先按卡组分工（`cards.js` 是单文件，容易冲突）
3. 加卡组后必须跑 `node test/export_cards.js` 重新生成 `卡表.md`
4. 提交前 `npm test`，挂了不合

想加的功能可以从 Issues 里挑，或者直接开个 Issue 说"我想加 XX 卡组 / XX 关键词"。

### 想让 AI 帮你改

仓库根目录的 **`AGENTS.md`** 就是写给 AI 看的：项目定位、目录职责、零依赖 / 零构建的硬约束、测试验收线、代码风格、不能碰的文件、常见任务的下手步骤。Cursor / Claude Code / Codex / Copilot 会自动读它，AI 就不会乱引依赖或者顺手把框架换了。

一句话开局：

> 读 `AGENTS.md` 和 README 的「引擎架构」，然后帮我改 xxx。先给方案和改动清单，别直接改代码；改完跑 `test/arch.js`、`test/rules.js`、`test/rules_new.js`、`test/sim.js 40`，把输出贴给我。

---

## 设计说明

1. **为什么是服务器 + 浏览器**：卡牌对战必须有双方都信的裁判，否则两个人看到的血量会不一样。服务端权威最省事也最不容易出 bug。
2. **为什么零依赖**：这个文件夹要能拷给任何人、拷到任何装了 Node 的机器上直接跑，不担心 npm 版本问题。
3. **为什么规则单独抽成 config**：数值集中在一个文件，改完重启就生效，不用在代码里翻。
4. **为什么客户端也判断"能不能点"**：只为即时反馈，真正算数的是服务端那份，不一致时以服务端报错为准。

## 下一步

1. **调平衡**：和真人对打 10 局，记下"哪张卡一出来就赢"，改 `cards.js` 数值
2. **补剩余关键词**（异名、遏制的施加方式），每个约 10~20 行
3. **卡组编辑器**（现在加卡组要改文件）
4. **加人机 AI**，一个人也能练（`test/sim.js` 的机器人逻辑可以直接搬）
5. **把记录接出来**：引擎侧的 `record()` / `replay()` 已经能用，还差服务端存一份记录、前端加「回放 / 悔棋」入口
6. **部署到云服务器**，把网址固定下来（`使用说明.md` 方案 B）

---

## 许可与声明

代码以 **MIT** 许可发布，见 `LICENSE`。

卡池中的角色名、作品名（《魔法少女小圆》《海贼王》《孤独摇滚！》《结城友奈是勇者》《学园孤岛》等）版权归各自权利方所有。本项目是**非商业同人二创**，仅供学习交流与自娱，与上述作品的权利方无关联，也未获其授权或认可。请不要将其用于商业用途。
