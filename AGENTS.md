# AGENTS.md · 给 AI 编码助手的项目说明

> 这份文件是给 **AI 编码助手**（Claude Code / Cursor / Codex / GitHub Copilot / Trae 等）看的。Trae 会自动加载它——**不要再整读一遍**。
> 人看的话先读 `README.md`、`修改指南.md`。每次开新会话，按本文件硬规则行事。
> 若仓库根存在 `_local/AGENTS.md`（协作者本地私有目录，不进版本控制），开工前先读它：里面有本地 skill、任务卡流程与验收工具。
> **本次会话要做任何新增、修改或修复游戏功能 / 规则的改动前，先读下面第 0 节并按它执行。**
> 完整目录职责表、全部命令、验收矩阵、常见任务步骤、行数上限细节与待办已移到 `docs/仓库地图.md`，本文件只留硬规则与入口。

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

「升变」：一个按手写规则做成的 **1v1 联机卡牌对战原型**。服务端权威（所有判定在服务器），浏览器只负责展示与操作。当前 24 套卡组（5 套基础 + 19 套扩展，扩展卡组机制已全部接线）、241 张卡，带观战与单机练习。

- 玩家在浏览器打开 `http://localhost:8080`，一个人建房拿到 4 位房间码，另一个输码加入。
- 规则来源是手写笔记：基础概念与规则见 `BRT概念与规则.md`，通用措辞解读见 `BRT效果描述语法.md`，单卡 / 场景特判见 `BRT卡牌效果特判.md`；取舍有说明，别自己发明规则。

## 2. 绝对不能破坏的三条

1. **零依赖**。不允许出现 `import` 第三方包、不允许 `npm install`、不允许改 `package.json` 的 `dependencies`。只用 Node 标准库。原因：这个文件夹要能整包拷给任何人直接跑。
2. **零构建**。前端是原生 HTML/CSS/JS，直接由 `server.js` 静态托管。不允许引入 React/Vue/Vite/TypeScript/打包步骤/`tsconfig`。
3. **服务端权威**。任何"能不能打/算多少伤害/谁赢了"的判断必须发生在 `engine/`：本地/局域网由 `server.js` 调用；GitHub Pages 静态页没有服务器时，由房主浏览器经 `public/js/room.js` 调用同一套 `engine/`（公共 MQTT 中继只转发消息，适合朋友间娱乐）。前端 `public/app.js` 与 `public/js/*` 里的合法性预判只用于即时反馈，**不能作为唯一判据**，也不要把它当成可以绕过的地方。

## 3. 目录、命令与验收速查

- **完整目录职责表**（每个文件管什么、什么情况下改）、**全部常用命令**、**改动验收矩阵**、**常见任务步骤**、**代码风格与行数上限细节**、**已知待办**：见 [`docs/仓库地图.md`](docs/仓库地图.md)。
- 核心入口速记：`engine/config.js`（数值）、`engine/cards.js` + `engine/cards_extra.js`（卡面）、`engine/wiring/*.js`（接线）、`engine/effects_extra.js`（合并/转正）、`engine/game/*.js`（结算）、`engine/ops/*.js`（154 个 op，14 个主题文件）、`server.js`（联机）、`public/`（前端）、`test/`（断言）、`tools/check.js`（自检）。
- 最常用自检：`node tools/check.js`、`node test/arch.js`、`node test/rules.js`、`node test/rules_new.js`、`node test/mechanics.js`、`node test/fixes.js`、`node test/commands_smoke.js`、`node test/sim.js 40`、`node test/net.js`、`node test/solo.js`、`node test/export_cards.js`。
- 若本地有 `_local/`（私有工具，不入库）：迭代用 `node _local/tools/verify.js fast --quiet --log`，批末按任务卡档位（`engine` / `cards` / `server`）加 `--quiet --log`，收尾 `all --quiet --log`。

## 4. 验收线（提交前自查，完整矩阵见 `docs/仓库地图.md` §3）

- 改了 `engine/` 判定 → `arch`、`rules`、`rules_new`、`mechanics`、`fixes`、`commands_smoke` 必须全绿，且**新行为要有新断言**（写清"为什么这条断言能证明它"）；动了随机/快照 → `deterministic`；动了 `action()`/记录/回放 → `replay`；动了 `wiring`/`effects_extra` → `mechanics`；改了 `cards.js` → `export_cards.js` 重新生成 `卡表.md` + `mechanics`/`commands_smoke`/`sim 40`；改了 `server.js` → `net.js`（单机/视角再 `solo.js`）；改前端 → 至少 `net.js`（动单机/视角 `solo.js`，动中继 `relay.js` + `local.js`，有条件 `cdp.js`）。
- 提交前跑 `node tools/check.js`（`--staged` 查暂存区）；它拦 BOM/CRLF、语法错、坏引用、硬编码密钥。
- **不要在测试里放宽断言来"让它变绿"**；不要为了让测试通过而引入 `try/catch` 吞异常。

## 5. 提交与协作

- 分支：从 `main` 切，命名 `cards/xxx`、`engine/xxx`、`server/xxx`、`ui/xxx`、`docs/xxx`、`test/xxx`。
- 提交信息：`前缀: 中文简述`，前缀用上面那几种。一个提交只做一件事。
- 一个 PR 只做一件事；PR 描述写"改了什么 / 为什么 / 跑了哪些测试"。
- 推送（本机若开着加速器，需要临时跳证书校验）：`git -c http.sslVerify=false push`。
- CI（`.github/workflows/test.yml`）在 push / PR 上跑全套检查（清单见 `docs/仓库地图.md` §2）。**CI 红了就是改坏了，不要绕过。**

## 6. 代码风格

- 纯函数优先；命名用现有词汇（`deploy`、`ascend`、`attack`、`discard`、`graveyard`、`hand`、`deck`、`field`、`slot`）；注释与文案中文、无表情符号。
- 不写 class 继承、不用装饰器、不用 `async` 做同步逻辑；`server.js` 的手写 WebSocket 帧解析不要换成 `ws` 库。
- 单函数 > ~80 行该拆；行数上限由 `test/arch.js` 守（数值清单见 `docs/仓库地图.md` §5）。加机制进 `engine/game/` 或 `engine/ops/`，不要堆回 `engine.js`。
- 新增文件放既有目录层级，不新建 `src/`、`lib/` 等新顶层目录。
- 源码一律 UTF-8 无 BOM、LF 换行（`.bat` 除外，cmd 需要 CRLF）；不要改 `.vscode/settings.json` 与 `.gitattributes` 的换行设定。

## 7. 不要碰的东西

- `LICENSE` 与 README 末尾的**同人非商用声明**。卡池角色均属原版权方，本项目为非商业二创，这条不能改。
- `.gitignore` 里对 `runtime/`、`test/*.png` 的排除规则。
- `runtime/`（免安装 Node，已被 git 忽略，体积大，**不要提交**）。
- `_local/`（协作者各自的本地私有目录：个人文件、skill、工具、工作约定）。已被 git 整体忽略，**里面的内容永远不要提交或推送**，`tools/check.js` 会跳过它；不要把其中文件当成项目的事实来源。
- 已有的房间码位数（4 位）、WebSocket 协议字段名（`type`/`action` 等），改了会同时破坏前端与 `test/net.js`。

## 8. 本地工作流入口（若存在 `_local/`）

本地工作流 v2 以**批次**为执行单位：一批 2–4 张同模块卡，一批一次 implementer + 一次 adversary，一批一提交；任务卡预算（`spec.md` ≤ 6KB、单卡 ≤ 1.5KB）、工具与协作协议见 `_local/AGENTS.md` 与 `_local/workflow/team-plan.md`。本文件与 `_local/` 冲突时以本文件为准。
