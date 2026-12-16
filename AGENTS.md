# AGENTS.md · 给 AI 编码助手的项目说明

> 这份文件是给 **AI 编码助手**（Claude Code / Cursor / Codex / GitHub Copilot 等）看的。
> 人看的话，先读 `README.md`、`修改指南.md`。
> 每次开新会话，先读完这份文件再动手。

---

## 1. 这是什么

「升变」：一个按手写规则做成的 **1v1 联机卡牌对战原型**。服务端权威（所有判定在服务器），浏览器只负责展示与操作。当前 27 套卡组（14 套正式 + 13 套实验，其中 6 套实验已接线机制）、269 张卡，带观战与单机练习。

- 玩家在浏览器打开 `http://localhost:8080`，一个人建房拿到 4 位房间码，另一个输码加入。
- 规则来源是手写笔记，文字整理见 `规则原文整理.md`，取舍有说明，别自己发明规则。

## 2. 绝对不能破坏的三条

1. **零依赖**。不允许出现 `import` 第三方包、不允许 `npm install`、不允许改 `package.json` 的 `dependencies`。只用 Node 标准库。原因：这个文件夹要能整包拷给任何人直接跑。
2. **零构建**。前端是原生 HTML/CSS/JS，直接由 `server.js` 静态托管。不允许引入 React/Vue/Vite/TypeScript/打包步骤/`tsconfig`。
3. **服务端权威**。任何"能不能打/算多少伤害/谁赢了"的判断必须发生在 `engine/`（由 `server.js` 调用）。前端 `public/app.js` 里的合法性预判只用于即时反馈，**不能作为唯一判据**，也不要把它当成可以绕过的地方。

## 3. 目录职责（改东西先找对文件）

| 路径 | 职责 | 什么情况下改它 |
| --- | --- | --- |
| `engine/config.js` | 全部数值常量：生命、行动点、槽位数、抽牌数、耐久衰减、升变配方、取整规则 | 调规则数值 |
| `engine/cards.js` | 71 张正式卡 + 8 套卡组 + 关键词中文名；末尾把 `cards_extra` 合并进来 | 改正式卡面数值、加卡、加卡组 |
| `engine/cards_extra.js` | 19 套扩展卡组的**卡面数据**（卡名/等级/攻血/耐久/文字/静态关键词），默认 `wip: true` | 改卡面数据；不要在这里写机制 |
| `engine/wiring/*.js` | 每套卡组一个**机制接线文件**：按卡 id 写 effects/aura/kw/target/maxUses（纯数据） | 给某张卡接机制 |
| `engine/effects_extra.js` | 合并 19 个接线文件；`readyDecks` 声明哪几套已转正，`deckParts` 给界面显示已接线清单 | 把某套从“实验”转正 |
| `engine/engine.js` | 装配层：`Game` 构造函数 + 把 `game/*` 装到原型上（约 70 行，不要往里写规则） | 改对局的内存结构 |
| `engine/rng.js` | 可复现随机源：洗牌、先手、随机目标都走它；种子与随机状态进快照 | 加随机逻辑时（不要用 `Math.random`） |
| `engine/record.js` | 按记录重放：种子 + 卡组 + 动作序列 → 同一状态 | 改记录格式或 `action()` 时 |
| `engine/game/*.js` | 结算逻辑：`deploy` 部署升变 / `combat` 伤害攻击 / `cards` 抽弃牌 / `units` 进出场 / `turn` 回合 / `commands` 动作入口 / `view` 视角 | 加/改机制、修判定 bug |
| `engine/ops/*.js` | 137 个效果 op，按主题分 12 个文件；一个 op 只在一个 `case` 里 | 卡面效果怎么算 |
| `server.js` | 零依赖 HTTP + 手写 WebSocket 帧：静态托管、`/health`、`/r/`、把连接接到 `room_core` | 改传输层/HTTP 路由 |
| `room_core.js` | 房间与消息协议核心（Node 与 Worker 共用）：建房/加入/观战/断线重连/单机/错码冷却/保活清理 | **改消息格式或房间规则只改这里**（两边同时生效） |
| `worker/index.mjs` + `wrangler.toml` | Cloudflare Workers 版：`/health`、`/r/`、`/ws`→全局 Durable Object（`GameRoom`）、静态资源；部署 `npx wrangler@4 deploy` | 改 Worker 路由/DO 外壳；免费档必须 `new_sqlite_classes` |
| `server.js` 的 `/r/<code>` | 邀请链接：302 到 `/?code=<code>`，前端自动填好房间码 | 改邀请/分享入口 |
| `engine/offline_host.js` | 离线单机的本地裁判：把 `server.js` 里单机房间那一小段搬到进程内，接口伪装成 WebSocket | 改单机流程、离线版消息格式 |
| `build_offline.js` | 生成 `offline/升变卡牌-离线版.html`：把 engine + 卡池 + 样式 + 前端内联成一个自包含文件；依赖按“去注释后的 require”收集，Node 内建 `crypto` 用浏览器垫片补 | 改打包规则、改离线版大厅入口 |
| `tunnel.js` | 一键异地联机：选空闲端口起 `server.js`、起 cloudflared quick tunnel、解析公网网址、Ctrl+C 一起收 | 改异地联机的启动/收尾 |
| `get-tunnel.ps1` | 下载 `tunnel/cloudflared.exe`（免费、无需注册；`tunnel/` 已被 git 忽略） | 换下载源/版本 |
| `异地联机.bat` | 双击入口：找 Node → 缺 cloudflared 就补 → 跑 `tunnel.js`（ASCII 提示，别加中文 echo） | 改启动体验 |
| `render.yaml` + `云托管.md` | Render 免费蓝图（要绑卡）与 Cloudflare Workers（不绑卡）两条免费路（`startCommand: node server.js`、`healthCheckPath: /health`）+ 手机上发起异地联机的部署说明 | 改云部署方式/免费档说明 |
| `server.js` 的 `joinCooling` | 公网部署防枚举：同 IP 连续错码 8 次 → 冷却 30 秒（来源取 `X-Forwarded-For` 首段） | 调限流阈值或部署到新反代时确认转发头 |
| `public/index.html` `style.css` `app.js` | 大厅与牌桌前端 | 改界面、交互、提示文案 |
| `test/rules.js` | 41 条基础规则断言 | 基础规则改动必须同步补 |
| `test/rules_new.js` | 44 条新卡组/新机制断言 | 新机制改动必须同步补 |
| `test/mechanics.js` | 168 条卡组机制断言（前两批：少女乐队 / 迷途之子 / Another / 黑岩射手 / 寒蝉 / 轻音） | 改 `effects_extra.js` 必须同步补 |
| `test/sim.js` | 机器人自动对局（27 套轮转），查崩溃/非法状态 | 机制大改后跑 |
| `test/deterministic.js` | 可复现性断言：同种子同指纹、失败回滚不消耗随机数 | 动了随机或快照时跑 |
| `test/replay.js` | 记录与回放断言：整局重放、悔棋前缀、篡改检测 | 动了 `action()` 或记录格式时跑 |
| `test/net.js` | 真联机端到端：建房→加入→开局→部署→拒绝非法攻击→重连→观战 | 动了 `server.js` 必须跑 |
| `test/solo.js` | 单机端到端：双卡组开局→甲乙轮流换牌→视角翻面→双方可操作→重开→重连 | 动了单机/视角逻辑必须跑 |
| `test/cdp.js` | 无头 Edge 截图验收（自己起 8098 服务器；需本机 Edge，会删临时 profile） | 动了前端想看图 |
| `test/offline.js` | 离线单机协议断言：本地握手→开局→视角翻面→部署→非法操作被拒→重开→拒绝联机入口 | 动了 `engine/offline_host.js` 必须跑 |
| `test/offline_cdp.js` | 手机尺寸下真打开 `offline/` 里的单文件验收（需本机 Edge） | 动了离线版或前端，想看离线文件到底能不能跑 |
| `test/tunnel.js` + `test/fake_tunnel.js` | 一键异地联机的自动化测试：用假 cloudflared 走完整流程，不连外网 | 动了 `tunnel.js` 必须跑 |
| `test/worker.js` | Worker 版测试：假连接驱动 `room_core` + 假 `WebSocketPair`/`Response` 测路由与 `GameRoom` 外壳，不需 CF 账号 | 动了 `room_core.js` / `worker/` 必须跑 |
| `test/live.js` | 线上实例验收：`node test/live.js <网址> [HTTP代理]`，对已部署的 Worker/云服务器跑 HTTP 路由 + /r/ 跳转 + WSS 对局 + 重连（零依赖；国内验 workers.dev 要挂代理） | 部署完 / 改完线上路由后验真环境 |
| `test/export_cards.js` | 从 `cards.js` 生成 `卡表.md` | 改了卡池就跑 |
| `tools/check.js` | 零依赖自检：编码 / BOM / CRLF、JS 语法、HTML 标签与本地引用、CSS 配平、硬编码密钥；`--staged` 额外查暂存区 | 加检查规则时 |
| `get-node.ps1` | 下载免安装 Node 到 `runtime/`（`runtime/` 不入库） | 基本不用改 |
| `docs/screenshots/` | README 配图 | 界面大改后换图 |
| `offline/` | 生成的离线单机版单文件（生成物，不要手改） | 由 `build_offline.js` 生成 |

文档：`云托管.md`（免费云托管/手机上发起异地联机）、`README.md`（对外门面）、`使用说明.md`（给玩家）、`修改指南.md`（给改代码的人）、`卡表.md`（自动生成，**不要手改**）、`CONTRIBUTING.md`（协作约定）。

## 4. 跑起来 / 跑测试

本地若没有 `runtime\node.exe`（比如刚 clone 下来），先跑一次：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\get-node.ps1
```

之后统一用：

```powershell
.\runtime\node.exe server.js 8080                      # 起服务器
.\runtime\node.exe test\rules.js                       # 41 条基础断言
.\runtime\node.exe test\rules_new.js                   # 44 条新机制断言
.\runtime\node.exe test\deterministic.js               # 可复现性（同种子同指纹）
.\runtime\node.exe test\replay.js                      # 记录与回放（整局 / 悔棋前缀）
.\runtime\node.exe test\mechanics.js                   # 168 条卡组机制断言
.\runtime\node.exe test\sim.js 40                       # 40 局机器人对局
.\runtime\node.exe test\net.js                          # 联机 + 观战
.\runtime\node.exe test\solo.js                        # 单机（自己打自己）
.\runtime\node.exe test\offline.js                     # 离线单机协议（不开端口）
.\runtime\node.exe build_offline.js                    # 生成 offline/升变卡牌-离线版.html
.\runtime\node.exe test\offline_cdp.js                 # 可选：真打开离线文件验收（需 Edge）
.\runtime\node.exe test\tunnel.js                      # 一键异地联机（假隧道，不连外网）
.\runtime\node.exe test\worker.js                      # Cloudflare Worker 版协议/路由/DO 外壳（不需 CF 账号）
.\runtime\node.exe test\live.js https://xxx.workers.dev http://127.0.0.1:7890   # 线上实例验收（挂代理）
```

`test/cdp.js` **自己起服务器**（8098 端口）再截图，不要改成连 8080：
8080 上常常是用户自己开着的另一份拷贝，测到的会是别的版本的代码（真出过一次误报）。

改了 `engine/cards_extra.js` / `effects_extra.js` 之后**还要重新生成离线版**：
`node build_offline.js`，否则手机里那份还是旧卡池（和 `卡表.md` 是同一类约定）。

装了系统 Node 的机器上，把 `.\runtime\node.exe` 换成 `node` 即可（CI 就是这样跑的）。

## 5. 改动必须满足的验收线（提交前自查）

- 改了 `engine/` 的判定逻辑 → `rules.js` 和 `rules_new.js` **必须全绿**，而且**新行为要有新断言**（一条行为至少一条断言，写清"为什么这条断言能证明它"）。
- 动了随机（洗牌、先手、随机目标）或快照/回滚 → 跑 `test/deterministic.js`；`sim` 报错时用 `node test/sim.js 40 <种子>` 复现，不要只贴日志。
- 动了 `action()`、记录格式或悔棋/回放 → 跑 `test/replay.js`；记录里只能有种子/卡组/动作/结果，不能把玩家手牌等隐藏状态写进去。
- 改了 `engine/effects_extra.js`（给实验卡接机制 / 转正某套）→ 跑 `test/mechanics.js`，新接的卡要有断言；转正的卡组同时更新 README / AGENTS 里的“正式 / 实验”数量。
- 改了 `cards.js` → 跑 `node test/export_cards.js` 重新生成 `卡表.md`，并跑 `test\sim.js 40` 确认没崩溃。
- 改了 `server.js` → 必须跑 `test/net.js`（它会真起服务器、真连 WebSocket）；单机/视角相关再跑 `test/solo.js`。
- 改了前端 → 至少跑一次 `test/net.js` 确认页面还能被托管；有条件跑 `test/cdp.js` 出图。
- 提交前跑 `node tools/check.js`（`npm run check`）：它拦 BOM/CRLF、语法错、坏引用、硬编码密钥；先 `git add` 再 `node tools/check.js --staged` 可同时查暂存区有没有带上测试产物。
- 改了 `engine/`、`cards*.js`、`effects_extra.js`、`public/` 任意一处 → 必须重跑 `node build_offline.js`，再跑 `node test/offline.js`。离线版内容陈旧和 `卡表.md` 没更新是同一类错误。
- 改了 `engine/offline_host.js` 或离线接线 → 跑 `test/offline.js`，有条件再跑 `test/offline_cdp.js`（手机尺寸 + 零前端异常）。
- 改了 `tunnel.js` / `get-tunnel.ps1` / `异地联机.bat` → 跑 `test/tunnel.js`（不连外网，用假隧道）。
- 改了 `server.js` 的 `/r/` 或前端邀请/延迟逻辑 → `test/net.js`（跳转断言）和 `test/cdp.js`（复制邀请链接、`/r/` 落地页、顶栏 xxms）都要跑。
- 改了 `room_core.js` / `worker/` → `test/worker.js` + `test/net.js` + `test/solo.js` 都要跑；`server.js` 与 Worker 走同一份协议，别只改一边。
- 前端 `wsUrl()` 固定走 `/ws`（Worker 靠它路由到 Durable Object）；Node 版 `upgrade` 不挑路径，别改回无路径。
- 改了 `joinCooling` / 握手取 IP → `test/net.js` 末尾有「连错 8 次→冷却」断言；注意它按 IP 计、必须留在最后。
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

- CI（`.github/workflows/test.yml`）会在 push / PR 上跑 rules / rules_new / sim 40 / net 四步。**CI 红了就是改坏了，不要绕过。**

## 7. 代码风格（跟着现有代码走）

- 纯函数优先，结算逻辑保持"输入状态 → 输出状态/事件"，不要偷偷改全局。
- 命名用现有词汇：`deploy`、`ascend`（升变）、`attack`、`discard`、`graveyard`（阵亡区）、`hand`、`deck`、`field`、`slot`。
- 注释与文案一律中文；不要引入表情符号。
- 不写 class 继承、不用装饰器、不用 `async` 做同步逻辑。`server.js` 里手写 WebSocket 帧解析是刻意为之，不要换成 `ws` 库。
- 单个函数超过 ~80 行就该拆；单文件超过 400 行 `test/arch.js` 会报错。加机制请进 `engine/game/` 或 `engine/ops/`，不要堆回 `engine.js`。
- 新增文件一律放在既有目录层级里，不要新建 `src/`、`lib/` 之类的新顶层目录。
- 源码一律 UTF-8 无 BOM、LF 换行；`.vscode/settings.json` 与 `.gitattributes` 已固定，不要改成 CRLF（`.bat` 除外，cmd 需要 CRLF）。

## 8. 不要碰的东西

- `LICENSE` 与 README 末尾的**同人非商用声明**。卡池角色均属原版权方，本项目为非商业二创，这条不能改。
- `.gitignore` 里对 `runtime/`、`tunnel/`、`test/*.png` 的排除规则。
- `offline/` 里的 html 是生成物，**不要手改**；要改就改源头再生成。
- `tunnel/cloudflared.exe` 是第三方二进制（约 60MB），不入库；`get-tunnel.ps1` 只从 Cloudflare 官方 Releases 取。
- `runtime/`（免安装 Node，已被 git 忽略，体积 83MB，**不要提交**）。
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
| 改界面 | `public/` 三个文件；改完跑 `test/cdp.js` 出图对比。**注意：一张牌可能有多条用法**（`kw.equip` 的单位同时能部署/升变），`onHandClick` 里不能按关键词提前 `return` 把另一条路堵死——历史上就是这里把海贼王整队卡死（2026-12-15 修复，`fixes.js` 第 8 组断言守着） |
| 加联机功能 | `server.js`（房间/座位/广播）+ `public/app.js`（前端）+ `test/net.js`（断言） |

## 10. 提需求给 AI 时的推荐句式

- 先让它读：`读 AGENTS.md、README 的「引擎架构」、engine/game/deploy.js、engine/cards.js，再……`
- 先要方案：`只给方案和改动清单，先别改代码`
- 划清边界：`不要引入依赖、不要动 LICENSE、只改 xxx 文件`
- 要证据：`改完跑 rules.js / rules_new.js / sim.js 40，把输出贴给我`

---

## 11. 已知待办（可以主动认领）

1. 继续把剩下的 13 套实验卡组接线（一次 2~3 套）：下一批需要装置系统的 GQuX / BLACK SOULS 2，其余按卡面难度排序。
2. 装置系统（装置不占槽、可把攻血挂到己方单位、耐久损耗触发）。
3. 卡组编辑器（现在加卡组要改文件）。
4. 人机 AI 对战（单机目前是"自己打自己"，`test/sim.js` 的机器人逻辑可以直接搬）。
5. 悔棋 / 回放（引擎侧记录与重放已就绪：`game.record()` + `replay()`；还差服务端保存记录与前端入口）。
6. 观战者聊天、房间码自定义。
7. `docs/screenshots/` 的配图都压成 webp（单张 20~60KB），界面大改后重新截图再压一次，别传原始 PNG；`test/shot_*.png` 是本地验收图，已被 gitignore。
