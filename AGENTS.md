# AGENTS.md · 给 AI 编码助手的项目说明

> 这份文件是给 **AI 编码助手**（Claude Code / Cursor / Codex / GitHub Copilot 等）看的。
> 人看的话，先读 `README.md`、`修改指南.md`。
> 每次开新会话，先读完这份文件再动手。
>
> 若仓库根存在 `_local/AGENTS.md`（协作者本地私有目录，不进版本控制），开工前先读它：里面有本地 skill、任务卡流程与验收工具。
>
> **本次会话要做任何新增、修改或修复游戏功能 / 规则的改动前，先读下面第 0 节并按它执行。**

---

## 0. 开工前必过：功能需求澄清（闸口 0）

每次**新增、修改或修复游戏功能 / 规则**前，先做澄清与方案确认；**用户没有明确说「可以开工」之前，不得修改任何项目源码、测试与配置**（任务卡、方案文档属于准备材料，可以写）：

1. **结合当前引擎**：先读相关既有实现（`engine/game/`、`engine/ops/`、`engine/wiring/`、`engine/cards.js`、`public/app.js`），弄清现在支持什么、缺什么、能复用哪条链路。
2. **详细盘问**：就「功能的具体效果」（触发条件、结算顺序、数值与取整、边界情况、与现有机制 / 关键词 / 光环的叠加和冲突）和「玩家的操作方式」（从哪个入口进入、几步完成、消耗什么、能否取消、联机与单机下分别怎么点）问到足以写出可验收断言为止；信息不足就继续问，不要自行假设。
3. **给实现方案**：就「具体效果」与「玩家操作方式」两方面各给一份落地方案——改哪些文件、复用哪条现有链路、新增什么 op / 关键词 / 前端入口、补哪些断言。
4. **等确认再动手**：方案交用户确认；用户明确同意开工后，才能改项目文件。

**任何涉及 `engine/` 的规则、判定、关键词、数值、触发的改动，无论叫修复、优化还是调整，都按功能增改走闸口 0；bug 修复只免任务卡拆分，不免澄清与方案确认。** 分不清算不算功能增改时，按这条走；纯文案、注释、截图不涉及功能，不走这条。

---

## 1. 这是什么

「升变」：一个按手写规则做成的 **1v1 联机卡牌对战原型**。服务端权威（所有判定在服务器），浏览器只负责展示与操作。当前 27 套卡组（8 套基础 + 19 套扩展，扩展卡组机制已全部接线）、269 张卡，带观战与单机练习。

- 玩家在浏览器打开 `http://localhost:8080`，一个人建房拿到 4 位房间码，另一个输码加入。
- 规则来源是手写笔记：基础概念与规则见 `BRT概念与规则.md`，通用措辞解读见 `BRT效果描述语法.md`，单卡 / 场景特判见 `BRT卡牌效果特判.md`；取舍有说明，别自己发明规则。

## 2. 绝对不能破坏的三条

1. **零依赖**。不允许出现 `import` 第三方包、不允许 `npm install`、不允许改 `package.json` 的 `dependencies`。只用 Node 标准库。原因：这个文件夹要能整包拷给任何人直接跑。
2. **零构建**。前端是原生 HTML/CSS/JS，直接由 `server.js` 静态托管。不允许引入 React/Vue/Vite/TypeScript/打包步骤/`tsconfig`。
3. **服务端权威**。任何"能不能打/算多少伤害/谁赢了"的判断必须发生在 `engine/`：本地/局域网由 `server.js` 调用；GitHub Pages 静态页没有服务器时，由房主浏览器经 `public/js/room.js` 调用同一套 `engine/`（公共 MQTT 中继只转发消息，适合朋友间娱乐）。前端 `public/app.js` 与 `public/js/*` 里的合法性预判只用于即时反馈，**不能作为唯一判据**，也不要把它当成可以绕过的地方。

## 3. 目录职责（改东西先找对文件）

| 路径 | 职责 | 什么情况下改它 |
| --- | --- | --- |
| `engine/config.js` | 全部数值常量：生命、行动点、槽位数、抽牌数、耐久衰减、升变配方、取整规则 | 调规则数值 |
| `engine/cards.js` | 71 张正式卡 + 8 套卡组 + 关键词中文名；末尾把 `cards_extra` 合并进来 | 改正式卡面数值、加卡、加卡组 |
| `engine/cards_extra.js` | 19 套扩展卡组的**卡面数据**（卡名/等级/攻血/耐久/文字/静态关键词），数据里保留 `wip: true`，加载时由 `readyDecks` 统一去掉 | 改卡面数据；不要在这里写机制 |
| `engine/wiring/*.js` | 每套卡组一个**机制接线文件**：按卡 id 写 effects/aura/kw/target/maxUses（纯数据） | 给某张卡接机制 |
| `engine/effects_extra.js` | 合并 19 个接线文件；`readyDecks` 列出已接线的卡组（现在 19 套全部在列），`deckParts` 给界面显示机制清单 | 把某套从“实验”转正或加机制标签 |
| `engine/engine.js` | 装配层：`Game` 构造函数 + 把 `game/*` 装到原型上（87 行，不要往里写规则） | 改对局的内存结构 |
| `engine/rng.js` | 可复现随机源：洗牌、先手、随机目标都走它；种子与随机状态进快照 | 加随机逻辑时（不要用 `Math.random`） |
| `engine/record.js` | 按记录重放：种子 + 卡组 + 动作序列 → 同一状态 | 改记录格式或 `action()` 时 |
| `engine/game/*.js` | 结算逻辑：`deploy` 部署升变 / `combat` 伤害攻击 / `cards` 抽弃牌 / `units` 进出场 / `turn` 回合 / `commands` 动作入口 / `picks` 多步选择 / `recalc` 光环重算 / `view` 视角 | 加/改机制、修判定 bug |
| `engine/ops/*.js` | 147 个效果 op，按主题分 14 个文件（含 `onepiece.js`）；一个 op 只在一个 `case` 里 | 卡面效果怎么算 |
| `server.js` | 零依赖 HTTP + 手写 WebSocket：房间码、座位、观战、断线重连、`/health` | 改联机、房间、同步 |
| `public/index.html` `style.css` `table.css` `overlay.css` | 页面骨架与样式（基础/牌桌/弹层三段，按此顺序加载） | 改界面样式、排版、提示文案 |
| `public/app.js` + `public/js/*.js` | 大厅与牌桌前端：`app.js` 是入口（事件绑定、快捷键、启动、离线缓存预热），`public/js/` 按职责拆模块（core / unit-float / engine-loader / mqtt / room(-util) / relay(-ctx/host/guest/solo) / local / net / lobby / table / table-devices / panels / mid / actions / overlays），共用 `window.SB` 命名空间；`engine-loader.js` 在浏览器里按 require 递归加载 `engine/*.js`；`local.js` 在没有服务器时顶替 WebSocket 跑离线单机；`mqtt.js` + `room.js` + `relay*.js` 在静态页走公共 MQTT 中继（房主浏览器当裁判），中继不可用或 `?local=1` 退回离线单机 | 改界面、交互、提示文案、离线单机、静态页中继联机 |
| `public/sw.js` `manifest.webmanifest` | Service Worker 离线缓存（联网取最新、断网回退缓存）与添加到主屏幕 | 改离线缓存策略 |
| `.github/workflows/pages.yml` | push main 时把 `public/` 与 `engine/` 组装到 `_site/` 发布 GitHub Pages（不打包、不生成代码；静态页自动走公共中继联机，连不上中继退回离线单机） | 改静态部署 |
| `test/rules.js` | 41 条基础规则断言 | 基础规则改动必须同步补 |
| `test/rules_new.js` + `test/rules_new/part*.js` | 824 条新卡组/新机制断言（入口 + part1~part9 分段模块） | 新机制改动必须同步补 |
| `test/mechanics.js` + `test/mechanics/batch*.js` | 216 条卡组机制断言（入口 + 四批模块，覆盖 27 套卡组） | 改 `effects_extra.js` 或 `engine/wiring/*` 必须同步补 |
| `test/harness.js` | 规则/机制断言公共夹具：计数、默认对局、摆单位、塞手牌 | 改 `fresh/put/giveHand` 约定时 |
| `test/arch.js` | 架构守卫：op 全部有实现、文件/模块行数上限（含前端与测试拆分模块）、`engine/` 里没有 `Math.random` | 改引擎、卡池或拆分模块时必须绿 |
| `test/fixes.js` | 70 条修复断言：指令失败不扣行动点 / 升变免费 / 可选弃牌 / 装备型单位 | 修这类回归时补 |
| `test/commands_smoke.js` | 87 张指令卡逐张使用冒烟 | 改指令卡或加指令时跑 |
| `test/fuzz.js` / `test/commands_storm.js` / `test/storm_deck.js` | 随机对局模糊测试与单卡组压力测试 | 机制大改后手动跑 |
| `test/sim.js` | 机器人自动对局（27 套轮转），查崩溃/非法状态 | 机制大改后跑 |
| `test/deterministic.js` | 可复现性断言：同种子同指纹、失败回滚不消耗随机数 | 动了随机或快照时跑 |
| `test/replay.js` | 记录与回放断言：整局重放、悔棋前缀、篡改检测 | 动了 `action()` 或记录格式时跑 |
| `test/net.js` | 真联机端到端：建房→加入→开局→部署→拒绝非法攻击→重连→观战 | 动了 `server.js` 必须跑 |
| `test/solo.js` | 单机端到端：双卡组开局→甲乙轮流换牌→视角翻面→双方可操作→重开→重连 | 动了单机/视角逻辑必须跑 |
| `test/local.js` | 离线单机：模拟浏览器加载 `engine/*.js` + 本地传输层跑通单机流程（不启服务器） | 动了 `engine-loader.js` / `local.js` / `net.js` 回退逻辑必须跑 |
| `test/relay.js` | 37 条公共中继联机断言：内存假 MQTT broker + vm 沙箱加载真实前端脚本，覆盖建房/加入/观战/开局/部署/拒绝/房间已满/断线重连/刷新恢复/房主恢复/seq 补发/离线期间房主离开/房间关闭/中继单机与恢复 | 动了 `public/js/mqtt.js`、`room*.js`、`relay*.js`、`net.js` 中继回退或 `local.js` 单机复用必须跑 |
| `test/cdp.js` + `test/cdp_lib.js` + `test/cdp/*.js` | 无头 Edge 截图验收：入口、公共库（CDP/WS）与 5 个场景模块（table / spectator / solo / float / pick_cmd）；需要本机 Edge，会杀进程删临时 profile | 动了前端想看图 |
| `test/export_cards.js` | 从 `cards.js` 生成 `卡表.md` | 改了卡池就跑 |
| `tools/check.js` | 零依赖自检：编码 / BOM / CRLF、JS 语法、HTML 标签与本地引用、CSS 配平、硬编码密钥；`--staged` 额外查暂存区 | 加检查规则时 |
| `get-node.ps1` | 下载免安装 Node 到 `runtime/`（`runtime/` 不入库） | 基本不用改 |
| `docs/screenshots/` | README 配图 | 界面大改后换图 |

文档：`README.md`（对外门面）、`使用说明.md`（给玩家）、`修改指南.md`（给改代码的人）、`卡表.md`（自动生成，**不要手改**）、`CONTRIBUTING.md`（协作约定）。

## 4. 跑起来 / 跑测试

本地若没有 `runtime\node.exe`（比如刚 clone 下来），先跑一次：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\get-node.ps1
```

之后统一用：

```powershell
.\runtime\node.exe server.js 8080                      # 起服务器
.\runtime\node.exe tools\check.js                      # 工程自检（编码 / 语法 / 引用 / 密钥）
.\runtime\node.exe test\arch.js                        # 架构守卫（op / 行数上限 / 随机源）
.\runtime\node.exe test\rules.js                       # 41 条基础断言
.\runtime\node.exe test\rules_new.js                   # 824 条新机制断言
.\runtime\node.exe test\mechanics.js                   # 216 条卡组机制断言
.\runtime\node.exe test\fixes.js                       # 70 条修复断言
.\runtime\node.exe test\commands_smoke.js              # 87 张指令逐张冒烟
.\runtime\node.exe test\deterministic.js               # 可复现性（同种子同指纹）
.\runtime\node.exe test\replay.js                      # 记录与回放（整局 / 悔棋前缀）
.\runtime\node.exe test\sim.js 40                       # 40 局机器人对局
.\runtime\node.exe test\net.js                          # 联机 + 观战
.\runtime\node.exe test\solo.js                        # 单机（自己打自己）
.\runtime\node.exe test\local.js                       # 离线单机（浏览器加载引擎 + 本地传输层）
.\runtime\node.exe test\relay.js                       # 静态页公共中继联机（假 MQTT broker + 沙箱浏览器）
```

装了系统 Node 的机器上，把 `.\runtime\node.exe` 换成 `node` 即可（CI 就是这样跑的）。

## 5. 改动必须满足的验收线（提交前自查）

- 改了 `engine/` 的判定逻辑 → `arch.js`、`rules.js`、`rules_new.js`、`mechanics.js`、`fixes.js`、`commands_smoke.js` **必须全绿**，而且**新行为要有新断言**（一条行为至少一条断言，写清"为什么这条断言能证明它"）。
- 动了随机（洗牌、先手、随机目标）或快照/回滚 → 跑 `test/deterministic.js`；`sim` 报错时用 `node test/sim.js 40 <种子>` 复现，不要只贴日志。
- 动了 `action()`、记录格式或悔棋/回放 → 跑 `test/replay.js`；记录里只能有种子/卡组/动作/结果，不能把玩家手牌等隐藏状态写进去。
- 改了 `engine/effects_extra.js` 或 `engine/wiring/*`（给卡组接机制 / 转正某套）→ 跑 `test/mechanics.js`，新接的卡要有断言；转正的卡组同时更新 README / AGENTS 里的卡组计数。
- 改了 `cards.js` → 跑 `node test/export_cards.js` 重新生成 `卡表.md`，再跑 `test/mechanics.js`、`test/commands_smoke.js` 与 `test/sim.js 40` 确认没崩溃。
- 改了 `server.js` → 必须跑 `test/net.js`（它会真起服务器、真连 WebSocket）；单机/视角相关再跑 `test/solo.js`。
- 改了前端 → 至少跑一次 `test/net.js` 确认页面还能被托管；动了单机/视角再跑 `test/solo.js`；动了静态页中继联机（`mqtt.js` / `room*.js` / `relay*.js` / `net.js` 回退 / `local.js` 单机复用）必须跑 `test/relay.js` 与 `test/local.js`；有条件跑 `test/cdp.js` 出图。
- 提交前跑 `node tools/check.js`（`npm run check`）：它拦 BOM/CRLF、语法错、坏引用、硬编码密钥；先 `git add` 再 `node tools/check.js --staged` 可同时查暂存区有没有带上测试产物。
- **不要在测试里放宽断言来"让它变绿"**。测试挂了要么改代码，要么改断言并在提交信息里说明为什么原断言是错的。
- 不要为了让测试通过而引入 `try/catch` 吞异常。

## 6. 提交与协作

- 分支：从 `main` 切，命名 `cards/xxx`、`engine/xxx`、`server/xxx`、`ui/xxx`、`docs/xxx`、`test/xxx`。
- 提交信息：`前缀: 中文简述`，前缀用上面那几种。一个提交只做一件事。
- 一个 PR 只做一件事；PR 描述写"改了什么 / 为什么 / 跑了哪些测试"。
- 推送（本机若开着加速器，需要临时跳证书校验）：

  ```powershell
  git -c http.sslVerify=false push
  ```

- CI（`.github/workflows/test.yml`）会在 push / PR 上跑 `check` / `arch` / `deterministic` / `replay` / `rules` / `rules_new` / `mechanics` / `fixes` / `commands_smoke` / `sim 40` / `net` / `solo` / `local` / `relay`。**CI 红了就是改坏了，不要绕过。**

## 7. 代码风格（跟着现有代码走）

- 纯函数优先，结算逻辑保持"输入状态 → 输出状态/事件"，不要偷偷改全局。
- 命名用现有词汇：`deploy`、`ascend`（升变）、`attack`、`discard`、`graveyard`（阵亡区）、`hand`、`deck`、`field`、`slot`。
- 注释与文案一律中文；不要引入表情符号。
- 不写 class 继承、不用装饰器、不用 `async` 做同步逻辑。`server.js` 里手写 WebSocket 帧解析是刻意为之，不要换成 `ws` 库。
- 单个函数超过 ~80 行就该拆；`test/arch.js` 守着真实上限：`engine.js` 120、`effects_extra.js` 150、`rng.js` / `record.js` 140、`engine/game/*` 与 `engine/ops/*` 各 400、`engine/wiring/*` 200；前端 `public/js/*`、`test/cdp/*`、`test/mechanics/*`、`test/rules_new/*` 各 500，`public/app.js` 350，三个 CSS 各 400，`test/cdp_lib.js` 300，`test/harness.js` 150。加机制请进 `engine/game/` 或 `engine/ops/`，不要堆回 `engine.js`。
- 新增文件一律放在既有目录层级里，不要新建 `src/`、`lib/` 之类的新顶层目录。
- 源码一律 UTF-8 无 BOM、LF 换行；`.vscode/settings.json` 与 `.gitattributes` 已固定，不要改成 CRLF（`.bat` 除外，cmd 需要 CRLF）。

## 8. 不要碰的东西

- `LICENSE` 与 README 末尾的**同人非商用声明**。卡池角色均属原版权方，本项目为非商业二创，这条不能改。
- `.gitignore` 里对 `runtime/`、`test/*.png` 的排除规则。
- `runtime/`（免安装 Node，已被 git 忽略，体积 83MB，**不要提交**）。
- `_local/`（协作者各自的本地私有目录：个人文件、skill、工具、工作约定）。已被 git 整体忽略，**里面的内容永远不要提交或推送**，`tools/check.js` 也会跳过它；不要把其中文件当成项目的事实来源。
- 已有的房间码位数（4 位）、WebSocket 协议字段名（`type`/`action` 等），改了会同时破坏前端与 `test/net.js`。

## 9. 常见任务怎么下手

| 想做 | 大致步骤 |
| --- | --- |
| 改某张卡的数值 | `cards.js` 里找到卡 → 改 `atk/hp/cost` 等 → `export_cards.js` → `sim.js 40` |
| 加一张卡 | `cards.js` 里按现有对象结构加 → 加进对应卡组 id 列表 → 加断言 → 重新生成卡表 |
| 加一套卡组 | 正式卡：`cards.js` 加卡 + 加 `decks` 条目；实验卡：`cards_extra.js` 加卡 + 加 `decks`（带 `wip:true`）→ `server.js` 的卡组下拉是读 `decks` 的，无需改前端 → 跑 sim |
| 给实验卡接机制 | 先在 `engine/ops/` 对应主题文件补新 op（或 `engine/game/effects.js` 补触发钩子）（`onTurnEnd`、`onDamaged`、`onKill`、`onDiscard`、`onExile` 都已就位）→ 在 `engine/wiring/<卡组id>.js` 里按 cid 写 effects/aura/kw → 把卡组 id 加进 `readyDecks`、`deckParts` 写清哪些机制生效 → `test/mechanics.js` 补断言 |
| 加一个关键词机制 | 在 `engine/game/` 里找到现有 `kw.` 用法加结算分支→ `cards.js` 的 `KW_TEXT` 与 `KW_DESC` 各加一条（`KW_DESC` 是给「卡牌详情 / 卡组说明」看的释义，漏了界面会出现"（还没写释义）"）→ `rules_new.js` 补断言 |
| 调平衡 | 先跑 `sim.js` 收集胜率，再改 `cards.js` 数值，再跑对比；**数值变更需人工确认** |
| 改界面 | `public/` 前端文件：入口 `app.js`、模块 `public/js/*.js`、样式 `style.css` / `table.css` / `overlay.css`；新模块挂到 `window.SB` 并在 `index.html` 按序引入；改完跑 `test/cdp.js` 出图对比。**注意：一张牌可能有多条用法**（带 `kw.equip` 的单位既能正常上场，在场时还能装备到别的单位；其它牌也可能既能直接部署又能升变），`onHandClick`（在 `public/js/actions.js`）里不能按关键词提前 `return` 把另一条路堵死——历史上就是这里把海贼王整队卡死（2026-12-15 修复，`fixes.js` 第 8 组断言守着） |
| 加联机功能 | `server.js`（房间/座位/广播）+ `public/app.js` / `public/js/`（前端）+ `test/net.js`（断言） |

## 10. 提需求给 AI 时的推荐句式

- 先让它读：`读 AGENTS.md、README 的「引擎架构」、engine/game/deploy.js、engine/cards.js，再……`
- 先要方案：`只给方案和改动清单，先别改代码`
- 划清边界：`不要引入依赖、不要动 LICENSE、只改 xxx 文件`
- 要证据：`改完跑 rules.js / rules_new.js / sim.js 40，把输出贴给我`

---

## 11. 已知待办（可以主动认领）

1. 调平衡：和真人对打 10 局，记下"哪张卡一出来就赢"，改 `cards.js` 数值（数值变更需人工确认）。
2. 补剩余关键词（异名、遏制的施加方式），每个约 10~20 行。
3. 卡组编辑器（现在加卡组要改文件）。
4. 人机 AI 对战（单机目前是"自己打自己"，`test/sim.js` 的机器人逻辑可以直接搬）。
5. 悔棋 / 回放的前端入口（引擎侧 `game.record()` + `replay()` 已就绪，还差服务端保存记录与界面）。
6. 观战者聊天、房间码自定义。
7. `docs/screenshots/` 的配图都压成 webp（单张 20~60KB），界面大改后重新截图再压一次，别传原始 PNG；`test/shot_*.png` 是本地验收图，已被 gitignore。
8. 部署到云服务器，把网址固定下来（见 `使用说明.md` 方案 B）。
