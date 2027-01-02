# BRT概念与规则

> 定位：BRT 的基础概念、游戏规则、术语与通用细则的唯一来源；不记录具体卡牌的效果断言。
> 同级文档：[BRT效果描述语法.md](BRT效果描述语法.md)（通用措辞解读）· [BRT卡牌效果特判.md](BRT卡牌效果特判.md)（单卡 / 场景特判）。
> 解读优先级：特判 > 语法 > 本文件。
> 来源：手写笔记 5 页（`IMG_20261004_095151` ~ `095211`）、2026-12-18 确认稿、2026-12-19 海贼王确认稿、2026-12-19 孤独摇滚确认稿、2026-12-19 黑岩射手确认稿、2026-12-25 结城友奈确认稿、2026-12-26 学院孤岛确认稿、2026-12-26 寒蝉鸣泣之时确认稿、2026-12-27 少女乐队的呐喊确认稿、2026-12-27 轻音少女 卡组逐条确认与通用裁定、2026-12-31 Another 卡组逐条确认与通用裁定；已对照现行规则与引擎校正。
> 说明：文末附录是原型实现说明（非规则），改代码时参考。

---

## 一、基础概念

1. **场**：你的桌子。
2. **区**：分为抽牌区（牌库）、弃牌区、阵亡区（墓地）、手牌。
3. **卡组**：包括 24 张单位和 3 张指令。
4. **单位**：包括等级、攻击、血量、耐久、效果 5 部分。
5. **行动点**：每回合开始时获得 3 点，用于部署、攻击、发动指令。
6. **生命**：玩家生命，初始 10 点，归零则失败；没有上限，不按 5 取整。卡面写「生命」一律指玩家生命；单位使用「血量 / 最大血量」。
7. **等级**：常规为 Ⅰ、Ⅱ、Ⅲ、Ⅳ、Ⅴ；卡面可定义更高等级（目前仅黑岩射手卡组的由宇为 Ⅵ 级，不能直接部署，只能按卡面写明的配方由 Ⅴ 级升变）。一般，Ⅰ 级单位可直接部署，Ⅱ 级及以上单位经升变部署。
8. **直接部署**：消耗 1 点行动点，将手牌中 1 张单位置于场上。
9. **升变部署**：将场上符合配方的若干张己方单位加入弃牌区，将手牌中 1 张等级更高的单位置于所选空部署槽（材料先进入弃牌区，材料腾出的槽也可选）。升变不消耗行动点（除非卡面注明额外消耗）。配方如下：

   | 目标 | 配方 |
   | --- | --- |
   | Ⅱ | Ⅰ×1 |
   | Ⅲ | Ⅰ×2 或 Ⅱ×1 |
   | Ⅳ | Ⅰ×3 或 Ⅲ×1 |
   | Ⅴ | Ⅱ×2 或 Ⅳ×1 |
   | Ⅵ | Ⅴ×1（仅由宇，见卡牌特判） |

10. **部署槽**：一般为 3。当场上单位数不少于部署槽数时，无法直接部署。直接部署、升变与特殊升变由单位所有者选择空槽作为落点；效果入场（衍生物、免费部署、除外返回、放逐召回等）在真人玩家有 2 个及以上空槽时由玩家选择，只有 1 个空槽或机器人对局自动落第一个空槽，没有空槽则跳过（放逐召回留在手牌、除外返回进弃牌区）；装置直接进装置区、不选槽。
11. **抽牌**：将抽牌区顶的数张牌加入手牌。
12. **攻击**：消耗 1 点行动点。若目标为单位，使其受到相当于攻击力的伤害；若目标为玩家，使其失去相当于等级的生命。攻击力为 0 的单位也可正常攻击；攻击玩家时按等级扣生命，与攻击力无关。
13. **伤害**：使单位减少相应血量。
14. **阵亡**：单位血量不大于 0 时触发，将其加入阵亡区。
15. **耐久**：一般为 3。回合开始时，所有己方单位耐久 -1；单位耐久不大于 0 时，将其加入弃牌区。
16. **指令**：包括效果和消耗。使用时，失去相当于消耗的行动点，触发效果，加入弃牌区。同一卡号第 3 次使用后，改为除外。
17. **除外**：置于场和区以外，和游戏无关了。

---

## 二、游戏规则

### 游戏开始前

1. 双方各选择 1 个卡组，再从中选择 1 张指令，与 24 张单位一起洗入牌库。
2. 猜拳决定先后手。先手抽 4 张牌，后手抽 6 张牌。
3. 双方各将数张手牌加入弃牌区，抽等量的牌（可换 0 张至全部手牌）。

### 游戏开始后

1. 从第 2 回合起，回合开始时抽 2 张牌。
2. 抽牌区空时，将弃牌区洗入抽牌区。
3. 若敌方场上存在单位，不能攻击敌方玩家。
4. 一般，单位不能在部署同回合攻击。
5. 玩家被攻击时，抽 1 张牌。回合结束后，每有 1 点行动点未使用，抽 1 张牌。
6. 任一方生命归零，游戏结束。

### 游戏结束后

1. 将牌收好。（收尾事项，不影响对局逻辑）

---

## 三、术语与关键词

1. **修复**：使 1 个单位或装置的血量增加至其最大血量（修复本身不改变最大血量）。只对在场且实际受伤（当前血量低于最大血量）的目标生效：满血或已离场的目标不算被修复，不触发修复时的联动（如「己方单位修复时，使其 +20+20」），也不计入「每修复 1 张」类计数；目标被选中后清零伤害并回满。
2. **+a+b+X**：使 1 个单位攻击增加 a，血量增加 b，**当前等级增加 X**（`+Ⅲ` 即等级 +3，不是设为 Ⅲ 级；设等级须另写「等级变为 X」）。
3. **装备**：将己方场上 1 个具有装备能力的单位置于另一个符合条件的场上单位下方（目标范围按卡面文字：写明「己方」的只能装备给己方；未限定的可装备给任意场上单位，含敌方与装置；装备来源与宿主都必须在场），使其获得相应的攻击、血量、等级与效果（按卡面写明的项逐项累加，未写明的不提供；装备提供的等级计入宿主的当前等级）；不占用部署槽，不消耗行动点；装备不视为在场，也不能再作为装备来源；被装备单位离场时，装备进入其主人的弃牌区。仅卡面写明「升变时，继承装备」的单位作为升变材料时，其装备由新单位继承，否则随材料进入弃牌区。
4. **眩晕**：无法攻击，无法升变，无法发动固有，回合开始时不能失去耐久；装置被眩晕时同样在回合开始时不能失去耐久。
5. **立即**：两层含义：一是无条件，无视限制（不消耗行动点、不消耗攻击次数，可使「无法攻击」的单位攻击，含装置、眩晕与攻击次数耗尽等；「立即攻击」不因此解除眩晕）；二是玩家必须执行完它之后才能进行其它操作（不能跳过或插入别的行动）。
6. **压制**：每有 1 层压制，攻击额外消耗 1 点行动点；拥有 2 层压制，无法攻击。
7. **遏制**：每有 1 层遏制，升变额外消耗 1 点行动点；拥有 2 层遏制，无法升变。只有「遏制」，没有「逼制」。「完全遏制」指施加 2 层遏制。「不可压制」只免疫压制，不免疫遏制。
8. **弃牌**：选 1 张手牌加入弃牌区。只能从手牌弃；默认由手牌所有者自己选择（不随机）；合法手牌只有 1 张时自动弃掉；弃掉的牌进入弃牌区会触发其「进入弃牌区时」效果；没有合法手牌或无法选择时，跳过这段效果。
9. **防御 n**：用于单位。受到一切伤害（攻击、反击、指令与效果伤害）-n，最低减到 0。
10. **反击 n**：用于单位。被攻击时，使攻击单位受到 n 点伤害。
11. **一次性**：用于指令，使用后除外。
12. **亡计**：用于单位，仅当处于阵亡区时，可触发相应效果并除外，一般仅在己方回合使用。
13. **冲击**：用于单位，第 1 次攻击单位时触发效果。指令等效果写明「也算作冲击」时按冲击效果伤害结算，不触发单位「冲击」关键词本身、不消耗单位的冲击次数（见 `BRT效果描述语法.md` 三·11）。
14. **追击**：用于单位，攻击单位时，若其已受伤，触发效果。
15. **隐匿**：用于单位，若己方场上存在非隐匿单位，无法被攻击。
16. **凋亡**：用于单位，无法升变，耐久耗尽即阵亡。
17. **召回**：加入手牌，如果可能，将其部署。
18. **返回**：若是场上单位，加入手牌；若是手牌，加入**卡组顶**。
19. **迅速**：可在部署同回合攻击敌方单位（不能攻击玩家）。
20. **闪击**：可在部署同回合攻击敌方单位与玩家（与迅速的唯一区别是能攻击玩家）。
21. **装置**：带有「装置」关键词的单位。装置区是场上用于放置不占用部署槽的单位的区域；装置在场上，算场上单位。装置无法升变，不占用部署槽，无法攻击（「立即攻击」等写明无条件 / 无视限制的效果除外），不替代玩家承受攻击，耐久耗尽阵亡。**任意在手的装置均可直接从手牌部署进装置区（消耗 1 行动点、不看等级与升变配方，不限于被返回手牌后的装置）**。卡面未特别限定的「单位」「场上单位」「己方场上单位」等范围、条件、计数与目标判定均包括装置。装置返回手牌后仍保留装置及「迅速」「耐久2」等固有关键词，从手牌部署时按卡面关键词回到装置区。**装置离场（耐久耗尽或受到致命伤害）默认进阵亡区并算阵亡**：进其拥有者阵亡区，触发「阵亡时」与「进入阵亡区时」，不触发「进入弃牌区时」；若该装置被「己方装置耐久耗尽时将其召回」（古兰吉涅尔）等替代去向接走，则按替代去向处理、不算阵亡。
22. **群攻**：对敌方每个单位造成等于本单位攻击力的伤害。
23. **战吼**：部署及回合开始后。
24. **放逐**：将双方场上 1 张单位或装置移出场上、置入其所有者除外区（即除外），并触发其「除外时」效果；到「当前回合号 + 1」的回合开始阶段召回并部署：先回到所有者手牌，再按通用选位由所有者选空槽部署（装置直接回装置区；无空槽时留在手牌），不消耗行动点、不看等级配方，保留放逐前的当前等级与格挡，走完整部署流程（「部署时」「部署后」照常触发）。
25. **格挡**：免疫下一次受到的伤害。任意来源对该单位的一次伤害事件（即使结算后伤害为 0）都会抵消并立即使格挡消失；不可叠加，不影响其它状态或关键词。格挡跟牌跨区域保留，离场后恢复（再次入场重新可用）。
26. **耐久 n（指令）**：用于指令卡，卡面写「耐久 n」表示该指令在本局中被使用第 n 次、结算完后进除外区（前 n-1 次进弃牌区）。次数按卡号累计记在施放者身上，洗回牌库或移出弃牌区都不清零。未写耐久的普通指令默认第 3 次使用后除外；「一次性」仍是使用后立即除外（等同耐久 1）。
27. **行动点债**：卡面写「（各方）下回合开始时失去 n 点行动点」按行动点债结算：给对应方记 n 点债（可叠加）。该方下一个自己的回合开始时，行动点按 `max(0, 基础 3 + 额外增减 - 债务)` 结算，实际少拿的点数（`min(基础 3 + 额外增减, 债务)`，最低 0）计入该回合「因效果失去的行动点」，随后清零债务。
28. **「本回合每失去 1 点行动点」**：只统计本回合内因效果额外扣除的**己方**行动点——① 回合开始时行动点债少拿的实际点数；② 回合开始时因效果扣除的实际点数（如大雪，扣到 0 为止，行动点已为 0 时不扣也不计）；③ 压制加耗（攻击每有 1 层压制额外 +1 行动点）与遏制加耗（升变 / 特殊升变每有 1 层遏制额外 +N 行动点）的额外部分。通用操作的正常费用（部署 / 升变 / 攻击 / 指令 / 固有 / 装备）与回合结束未用完的行动点换抽牌都不计入。统计按卡牌拥有者一方在其当前回合内累计，到其下一个己方回合开始时清零。

---

## 四、通用细则

1. 立即攻击或部署不消耗行动点。
2. 单位攻击后，顺时针转动 π/2 以记录（即「已行动」）。
3. 无法被 5 整除的攻击、伤害或血量向上取整至 5；大于 995 的数字降至 995。（生命不取整，见一·6）
4. 未注明持续时间的控制效果（压制、遏制、眩晕等）默认持续 1 回合：从释放时开始，到释放者另一方的回合结束时解除。己方回合释放 → 敌方回合结束时解除；敌方回合释放 → 当前回合结束时解除；每层压制 / 遏制单独计算结束时间。「+a+b(+X)」类攻血 / 等级加成未写明「永久」时默认持续到该单位离场；永久效果必须在卡面写明「永久」，持续到游戏结束并跟着那张牌跨区域保留。
5. **部署**：单位从场外进入场上即算部署，无论直接部署、升变、除外返回、效果放置、放逐召回或召回入场；「部署时」「部署前」「战吼」在**入场前**结算（结算期间该单位尚未在场，不计入己方场上、光环、条件、计数与可选目标；效果需要选择时先选完再入场），随后单位入场并重算，最后结算「部署后」及己方单位「部署后」联动。
6. 单位触发效果时，若不在场，必须出示。
7. 表述「持续 n 回合」时，按释放者另一方的回合数计算：n = 1 即第 4 条；每多 1 回合，多跨 2 个游戏回合。
8. 若效果的一部分无法触发，跳过它。
9. 凡涉及增加血量的效果，默认同时提高最大血量与当前血量；单位失去血量时，不失去血量上限。
10. 效果触发时或触发一半时，触发了第二个效果，则优先触发后触发的效果，即「后发先至」。
11. 仅有血量有血量上限，攻击、等级、耐久没有各自上限；所有没有明确设置上限的数值统一最高为 995。

---

## 五、附录：原型实现说明（非规则）

> 本附录记录原稿留白在原型引擎里的处理方式、实现现状与代码位置，只供改代码参考；规则解释以正文与另两份规则文档为准。

### A. 原稿留白与本原型处理

| 问题 | 原稿 | 本原型的处理 | 代码位置 |
| --- | --- | --- | --- |
| 玩家掉血要不要按 5 取整 | 细则 3 说「攻击 / 伤害 / 血量」取整，但第 12 条说玩家失去「等级」点生命 | 单位数值取 5 的倍数；玩家掉血 = 单位等级（1~5），不取整。10 点生命刚好够 Ⅰ 级打 10 次、Ⅴ 级打 2 次 | `engine/config.js` 的 `roundStep`；`engine/game/combat.js` 的 `damagePlayer` |
| 升变到底吃几张 | 第 9 条说「将场上 1 张单位加入弃牌区」，但配方里出现 Ⅰ×2、Ⅰ×3、Ⅱ×2 | 按配方吃多张，材料等级必须与配方完全吻合，新单位落在第一张材料的位置 | `engine/config.js` 的 `upgradeRecipes`；`engine/game/deploy.js` 的 `doUpgrade` |
| Ⅳ 的配方 | 原稿写「Ⅰ×3 或 Ⅲ×1 ⇒ Ⅳ」 | 照抄原稿，没有擅自改成 Ⅱ×2 | 同上 |
| 指令「第 3 次使用后除外」 | 没说是同一张实体卡还是同一卡名 | 按同一卡号累计：一张指令第 3 次被使用时进除外区，防止无限洗回 | `engine/config.js` 的 `commandUsesBeforeExile`；`engine/game/commands.js`、`engine/game/picks.js` |
| 指令卡面的「耐久 n」 | 原稿在部分指令写「耐久 2 / 耐久 7」，没说明与「第 3 次除外」的关系 | 作为该指令的除外上限：第 n 次使用后进除外区，前 n-1 次进弃牌区；没写耐久 / 一次性的指令仍按默认（3 次 / 1 次），见三·26 | `engine/cards_extra.js` 的 `usesBeforeExile`；`engine/game/picks.js` 的 `finishCommandCard` |
| 起手能不能全换 | 开局第 3 条「各将数张手牌加入弃牌区，抽等量」 | 可以换 0~全部，换完即进入对局 | `engine/config.js` 的 `mulliganEnabled`；`engine/game/commands.js` 的 `doMulligan` |
| 死亡时点 | 第 14 条「血量不大于 0 触发」 | 攻击期间允许血量暂时为负，一次攻击的所有伤害结算完再统一阵亡 | `engine/game/combat.js` 的 `sweepDead` |
| 亡计谁发动、什么时候 | 「仅当处于阵亡区时可触发，一般仅在己方回合使用」 | 做成一个主动操作：己方回合点阵亡区里的亡计牌发动，结算后除外 | `engine/game/commands.js` 的 `doDeathrattle` |
| 群攻 / 弹射会不会打到主目标 | 原稿写「对敌方每个单位」 | 主目标已吃普攻，群攻 / 弹射只结算其它敌方单位，避免同一目标双倍 | `engine/game/combat.js` 的 `resolveAttack` |
| 眩晕持续多久 | 细则 4 说未标明时间的控制效果 = 1 回合 | 标记在单位上，到释放者另一方的回合结束解除；眩晕期间该单位回合开始不失去耐久 | `engine/game/status.js` 的 `addStun` / `expireStatuses` |
| 洗回牌库时，指令的「使用次数」 | 未写 | 记在玩家身上（`commandUses`），洗回也不清零 | `engine/game/core.js`；`engine/game/commands.js` 的 `doCommand` |
| 「下回合开始时失去 n 点行动点」/「本回合每失去 1 点行动点」 | 原稿没写行动点债怎么记、哪些算「因效果失去的行动点」 | 做成 `apDebt` 债务（下回合开局按 `max(0, 3 + 额外 - 债务)` 抵扣并清零）与 `apEffectLossThisTurn` 统计（只算债务少拿、大雪扣除、压制 / 遏制加耗的额外部分；普通消耗与未用行动点换牌不计），见三·27 / 三·28 | `engine/game/turn.js` 的 `beginTurn`；`engine/game/commands.js` 的 `payAp`；`engine/ops/hand.js` 的 `apDebt`；`engine/ops/finale.js` 的 `apSpentPunish` |

### B. 原稿机制实现现状

| 关键词 / 规则 | 现状 | 位置 / 备注 |
| --- | --- | --- |
| 装备（第 3 条） | 已实现：带 `kw.equip` 的单位可装备到符合条件的宿主（默认己方场上单位；`equipAnySide` 可含敌方与装置，排除自己；被眩晕时不可装备），不消耗行动点；装备条目记录主人 `owner` 与格挡标记 `block`，离场按主人进弃牌区；仅带 `inheritEquipOnUpgrade` 的材料升变时装备由新单位继承 | `engine/game/deploy.js` 的 `doEquip` / `doUpgrade`；`engine/game/recalc.js` |
| 装置（第 21 条） | 已实现：`kw.device`；不占部署槽、不能攻击（「立即攻击」等写明无视限制的效果除外，如「意外」可让装置立即攻击）、不替代玩家承受攻击；任意在手的装置均可直接部署（`engine/game/deploy.js` 对 `kw.device` 跳过等级校验，消耗 1 行动点进装置区，不限于被返回的装置）；返回手牌时由 `handEntry` 携带装置与固有关键词、从手牌再次部署进装置区（`placeUnit` 继承手牌条目 `kw`）；已有 GQuX、BLACK SOULS 2、Anohana、Noesis 等卡组使用；装置装备到己方单位消耗 1 点行动点；装置可被 `equipAnySide` 单位装备，眩晕装置回合开始不掉耐久。装置离场（耐久耗尽或受到致命伤害）统一由 `destroyDevice` 处理：默认进阵亡区并算阵亡（触发 `onDie` / `onGrave` / `onLeaveField`，满开标记直接消除，不触发进入弃牌区时），被古兰吉涅尔召回手牌等替代去向除外；`doubleDeathrattle` 只双倍亡计（`doDeathrattle`），不双倍阵亡时 / 进入阵亡区时。装置区在场：`fieldUnits()`（部署槽 + 装置）驱动 `cond` 条件、光环重算、唯一判定、`suppressChosen` / `suppressAllHighest`、`directDeployIfSole` 与隐匿 `targetable`；但 `resolveTargets` 的 `allEnemyUnits` / `allAllies` / `allUnits` 仍只取部署槽（全场合集用 `allAlliesWithDevices` / `allEnemyUnitsWithDevices`），指令要选装置需卡面 `deviceTargets: true`（武装色、阴暗地爬行、满开、毁坏、学院生活部、紧急状况应对手册、佐仓慈伤害型 / 增益型、忘却、小小鸟、惩罚、不登校、滑滑蛋、意外；见闻色选己方装置），其余 `target:'unit'` 的 5 张指令（回家！/ 肘击！/ 腐蚀 / 夺取 / 东京塔）不能选装置 | `engine/game/device.js`；`engine/game/deploy.js` 的 `doAttach`；`engine/game/turn.js`；`engine/config.js` 的 `equipCost`；`engine/game/core.js` 的 `fieldUnits`；`engine/game/effects.js` 的 `resolveTargets`；`engine/game/commands.js` 的 `resolveCommandTarget` |
| 压制 / 遏制 | 状态层均已实现（2 层封顶、每层单独计时）；「完全压制」= 施加 2 层压制，「完全遏制」= 施加 2 层遏制；黑岩射手的黑金锯手 / 忘却 / 暴走已按确认稿施加遏制（`addPressure`），迷途之子、中二病等其它卡组目前仍把遏制近似接成压制（既有差距，另开任务） | `engine/game/status.js` 的 `addSuppress` / `addPressure` |
| 抽牌封锁（力量 / 由宇） | 已实现：由宇在场时封锁双方回合开始阶段的所有抽牌（规则抽牌 + 该阶段卡牌效果抽牌）；力量在场时封锁敌方回合结束后抽牌（未使用行动点抽牌 + 卡面明确写「回合结束后」的抽牌，「回合结束时」触发的抽牌不封锁） | `engine/game/cards.js` 的 `drawBlocked`；`engine/game/turn.js` 的 `beginTurn` / `endTurn` |
| 放逐（第 24 条） | 已实现为「除外 + 下回合开始召回并部署」：从双方场上单位与装置里选 1 张（不含来源自身、敌方按隐匿、排除 `noExile`），立即移出场上进入所有者除外区并触发 `onExile`，记下放逐前当前等级与格挡；在「当前回合号 + 1」的回合开始阶段召回（早于除外返回、抽牌与耐久衰减），先回手牌再按通用选位部署（装置直接回装置区，无空槽留手牌），不耗行动点、不看等级配方、走完整入场事务、不再眩晕；指令放逐可选中四皇但跳过放逐 | `engine/game/units.js` 的 `banishTargets` / `banishUnit`；`engine/game/banish.js` 的 `banishByCommand`；`engine/game/turn.js` 的 `_advanceRecalls`；`engine/game/picks.js` 的 `doExilePick`；`engine/ops/exile.js` 的 `exileRecall` / `banishThenAttack` / `banishPickCommand` |
| 战吼（第 23 条） | 未做成独立关键词：卡面写「战吼」的牌按各卡接线（如 `onDeploy`）处理，未实现通用的「回合开始后」再触发 | `engine/wiring/*` |
| 召回（第 17 条） | 部分实现：`op:'recall'` 从墓地 / 弃牌区回手牌；「如果可能，将其部署」目前只在放逐召回里按通用选位实现，其它召回效果的「将其部署」未做 | `engine/ops/zones.js` 的 `recall`；`engine/game/turn.js` 的 `_advanceRecalls` |
| 后发先至（细则 10） | 已实现（2026-12-18）：嵌套触发同步结算、后触发先结算；批量进入弃牌区按收集顺序逆序结算；没有 `_firing` 抑制 | `engine/game/cards.js` 的 `fireCard`；`engine/game/effects.js` 的 `queueThen`；`engine/ops/summon.js` 的 `clearFieldDraw` |
| 「部署时 / 部署后」时点（细则 5） | 已实现：所有入场路径（直接部署、升变、特殊升变、除外返回、衍生物生成、免费部署、放逐召回）走同一入场事务——先结算 `onDeploy`（部署时 / 部署前 / 战吼）及连锁（期间单位不在场，不计入己方场上 / 光环 / 条件 / 计数 / 目标），需要待选时先把未入场单位存进 `deploySuspend`，待选完成后续跑；再入场并重算，最后触发 `onAfterDeploy`（部署后）与己方单位部署后 | `engine/game/deploy.js` 的 `beginDeploy` / `enterDeployed` / `resumeDeploys`；`engine/game/banish.js` 的 `runDeployAttack` / `resumeEntryAfterAttack` |
| 部署位置选择 | 已实现：直接部署 / 升变 / 特殊升变由单位所有者选空部署槽（材料先离场，腾出的槽可选；真人升变与特殊升变必须经动作传 `slot`，非交互取第一个空槽）；效果入场（衍生物 / 免费部署 / 除外返回 / 放逐召回）真人有 ≥2 空槽时挂起 `slotPick`，只有 1 个空槽或非交互自动落第一个空槽，没有空槽时跳过（放逐召回留在手牌、除外返回进弃牌区）；装置直接进装置区不选槽；`slotPick` 非当前回合方也可提交，进入 history / 视角 / 重放 | `engine/game/deploy.js` 的 `pickUpgradeSlot` / `upgradeSlotIdx`；`engine/game/units.js` 的 `requestEffectSlot`；`engine/game/picks.js` 的 `doSlotPick` / `applySlotPick`；`engine/game/turn.js` |
| 持续 n 回合（细则 7） | 临时加成用 `tempBuffs` 按回合递减；控制状态用 `suppressLayers` / `pressureLayers` / `stunUntil`；没有统一的 `buffs:[{untilTurn}]` 字段 | `engine/game/combat.js` 的 `buffTempOn`；`engine/game/turn.js`；`engine/game/status.js` |
| 等级 / 攻血阈值与 995 上限 | 已实现：「X级及以上」「等级不小于X」「等级不大于X」「等级更高」「Ⅴ在场」及「攻击力/血量不小于X」按当前等级 / 当前面板；「同等级」「其等级」按印刷基础等级；没有明确上限的数值最高 995；加成未写「永久」默认持续到离场 | `engine/game/recalc.js` 的 `permBonus` / `recalcAll`；`engine/game/effects.js` 的 `checkCond`；`engine/shared.js` 的 `capNum`；`engine/ops/summon.js` 的 `durPlus` |
| 不受敌方指令影响 | 已实现：仅在场时生效；敌方指令仍可选中该单位并正常施放、扣费、结算，只是跳过它（含非伤害效果）；己方指令与敌方单位 / 非指令效果照常影响 | `engine/game/effects.js` 的 `isCommandImmune` / `filterCommandTargets`；`engine/game/commands.js`；`engine/ops/*` |
| 格挡 | 已实现：任意来源的一次伤害事件（结算为 0 也消耗）立即被抵消并消耗；不可叠加；玩家生命损失不受影响；跟牌跨区域保留，离场后恢复；光环条件提供（蓝毛）与指令授予（见闻色）共用 `unitHasBlock` | `engine/game/core.js` 的 `unitHasBlock`；`engine/game/combat.js` 的 `damageUnit`；`engine/game/recalc.js`；`engine/ops/onepiece.js` |
| 防御 n（第 9 条） | 已实现：单位受到的一切伤害（攻击、反击、指令与效果伤害）都先减 `kw.defense` + 光环 `defBonus` + 装备 `equipDefBonus`，最低减到 0；玩家生命损失不受影响 | `engine/game/combat.js` 的 `damageUnit`；`engine/game/recalc.js` 的 `recalcAll` |
| 指令耐久（第 26 条） | 已实现：指令卡顶层 `usesBeforeExile: n`，上限按 `usesBeforeExile` → `once`（1 次）→ 配置 `commandUsesBeforeExile`（默认 3）取；到上限那次结算完进除外区、其余进弃牌区；次数记在施放者 `commandUses[卡号]`，随快照 / 回放保留，洗回牌库不清零；NOeSIS 红皮书耐久 7、少女终末旅行回忆耐久 2 | `engine/game/picks.js` 的 `finishCommandCard`；`engine/cards_extra.js`；`engine/config.js` 的 `commandUsesBeforeExile` |
| 行动点债与每回合失去行动点（第 27、28 条） | 已实现：`apDebt` 记在玩家身上（`apDebt` op 的 `side` 取 `both` / `self` / `foe`，可叠加），回合开始 `p.ap = max(0, 3 + nextAp - apDebt)` 并先按 `min(3 + nextAp, apDebt)` 计入 `apEffectLossThisTurn` 后清零；大雪（`kw.apDrainBoth`）按双方在场张数在每方回合开始各扣 1 点（AP ≥1 才扣）并计入；压制 / 遏制加耗只把 `extra` 计入（`payAp`）；`apEffectLossThisTurn` 在回合开始先清零 | `engine/game/turn.js` 的 `beginTurn`；`engine/game/commands.js` 的 `payAp`；`engine/game/core.js`；`engine/ops/hand.js` 的 `apDebt`；`engine/cards_extra.js` |

### C. 扩展卡组（原稿第 2、3、4、5、6、8 页及 7 寒蝉鸣泣之时）

这些页是完整的 24 单位 + 3 指令卡组，已全部录入 `engine/cards.js`，大厅里可以直接选。其中「魔法少女小圆」已按 2026-12-18 确认稿重做，「海贼王」「孤独摇滚」已按 2026-12-19 确认稿重做，「黑岩射手」已按 2026-12-19 确认稿校正，「结城友奈」已按 2026-12-25 确认稿重做，「学院孤岛」已按 2026-12-26 确认稿重做，「寒蝉鸣泣之时」已按 2026-12-26 确认稿校正，「少女乐队的呐喊」「轻音少女」已按 2026-12-27 确认稿重做，「Another」已按 2026-12-31 确认稿校正，「未闻花名」「NOeSIS」已按 2027-01-01 确认稿校正，「少女终末旅行」已按 2027-01-02 确认稿校正，具体解读见 [BRT卡牌效果特判.md](BRT卡牌效果特判.md)。

| 页码 | 卡组 | 关键机制 |
| --- | --- | --- |
| 第 2 页 | 魔法少女小圆 | 阵亡改道、永久成长、进入阵亡区 / 弃牌区 / 升变时触发、修复否则、立即攻击、清场抽牌 |
| 第 3 页 | 海贼王 | 装备与超新星继承、超新星 1 费直跃 Ⅳ、固有主动技、皇副动态光环、四皇双向眩晕与敌方指令免疫、格挡 |
| 第 4 页 | 孤独摇滚 | 唯一单位加成（装置计入、忽略其它隐匿）、选择压制（双方含装置）、闪击后自晕、0 消耗指令、完全压制与视为唯一、下回合额外行动点 |
| 第 5 页 | 黑岩射手 | 弃牌联动（弃掉时仅认手牌弃牌）、遏制 / 完全遏制、击杀触发、手牌成长、抽牌封锁、Ⅵ 级升变 |
| 第 6 页 | 结城友奈 | 等级光环授予「不可压制」、唯一最高等级抽 4 选 1 进墓地、可攻击 2 次 + 下回合欠 1 点行动点、东乡消灭 ≤Ⅱ 与永久减益账本、放逐后 ≥Ⅳ 立即攻击、满开等级 +2 与弃牌减益标记、毁坏失血弃牌 80/4、勇者部落败条件与 AP 债、放逐召回 |
| 第 7 页 | 寒蝉鸣泣之时 | 御灶神在双方手里流转与弃掉时加牌、己方伤害归属、永久 +5+5 跟牌实体跨区域保留、相邻压制、弃目标默认跳过（仅惩罚）、雏见泽逐张选目标与正常结束回合 |
| 第 8 页 | 学院孤岛 | 相邻光环与自身按相邻数量叠层、恰好第 2 张指令减费（按在场张数叠加）、3 种一次性衍生物「佐仓慈」（三选一、可跳过）、任意目标返回与弃牌 |

#### 原稿字迹取舍与当前处理

| 卡牌 | 原稿歧义 / 旧取舍 | 当前处理 |
| --- | --- | --- |
| 佐仓杏子（小圆 Ⅱ） | 旧版：升变时「弃 1 张 Ⅲ 级及以上单位」，曾按随机弃手牌实现 | 已按 2026-12-18 重做：升变时弃 1 张手牌中等级 ≥Ⅱ 的单位牌（由手牌所有者选择） |
| 巴麻美（小圆 Ⅲ） | 旧版：第二次攻击额外加伤害 | 已重做：可攻击 2 次；任何效果使其立即攻击时额外多进行 1 次 |
| 奇迹与魔法（小圆） | 旧版：从墓地选牌再选等级的简化实现 | 已重做：选 1 张手牌入墓地 → 从己方墓地选 1 张单位回手 → 同印刷等级己方全区域永久 +10/+10 |
| 佐仓慈（学院孤岛衍生物） | 旧版仅实现「造成 25（唯一单位 50）伤害并抽 1」一种、非一次性；原稿三种并列 | 已按 2026-12-26 重做：三种同名「佐仓慈」（伤害 / 增益 / 回复），各 1 费、一次性（用后除外），由丈枪由纪 / 学院生活部三选一加入手牌（可跳过） |
| 学院生活部（学院孤岛） | 旧卡面「生命 +2，选 1 张佐仓慈加入手牌」 | 已按 2026-12-26 重做：1 费，任意场上 1 张单位（双方含装置，手动选、可跳过）+15/+15，再选 1 张佐仓慈加入手牌（可跳过） |
| 惠飞须泽胡桃（学院孤岛 Ⅲ） | 旧版 15/30 耐久 3、迅速 + 可攻击 2 次 | 已按 2026-12-26 重做：耐久 2，仅迅速（删除连击），每有 1 张相邻己方单位 +15 攻击 |
| 若狭悠里（学院孤岛 Ⅳ） | 旧版给相邻己方单位 +15 防御；第 2 张及以后指令 -1 且不叠加 | 已按 2026-12-26 重做：自身每有 1 张相邻己方单位 +15 防御；恰好第 2 张指令 -1 消耗，按在场若狭悠里张数叠加（含佐仓慈，最低 0） |
| 丈枪由纪（学院孤岛 Ⅴ） | 旧卡面「战吼：选 1 张佐仓慈加入手牌」（引擎按部署时 + 回合开始时） | 已按 2026-12-26 重做：仅回合开始时三选一加入佐仓慈（可跳过） |
| 紧急状况应对手册（学院孤岛） | 旧版只能选敌方单位，由被返回单位的主人弃牌 | 已按 2026-12-26 重做：任意场上 1 张单位（双方含装置），由施放者的敌方弃掉等于其（返回前）当前等级张 |
| 毕业（学院孤岛） | 旧版己方部署槽不含装置、第 2 张及以后都 +60/+60 | 已按 2026-12-26 重做：己方全体含装置；恰好第 2 张指令改为总共 +60/+60 |
| 新人（海贼 Ⅰ） | 旧版仅能装备给己方 Ⅱ 级及以上单位 | 已按 2026-12-19 重做：在场时可将自身装备给场上任意当前等级 ≥Ⅱ 的单位（含敌方与装置，排除自己），可叠加；被眩晕时不可装备 |
| 超新星（海贼 Ⅱ） | 旧版缺「1 点行动点升变为 Ⅳ」，且引擎对所有升变都继承装备 | 已重做：详情页「升变为 Ⅳ」按钮（1 行动点 + 遏制层数）为唯一入口，可选任意手牌 Ⅳ 级单位；仅带「升变时，继承装备」描述的单位（现仅超新星）作为材料时装备由新单位继承 |
| 王下七武海（海贼 Ⅲ） | 原稿固有描述较简略 | 主动「固有」：每张每回合手动 1 次，消耗 1 点行动点，自身耐久 +1（可超 3，最高 995）、抽 1 张牌；眩晕时不可发动 |
| 皇副（海贼 Ⅳ） | 旧版 65/65、按等级不同给自己 +5/+5 | 已重做：60/60；动态光环，己方场上除自己外每有 1 张当前等级 ≥Ⅲ 的单位（含装置），己方场上全体单位（含装置）各 +15/+15 |
| 四皇（海贼 Ⅴ） | 旧版只眩晕敌方 ≤Ⅱ 1 回合；免疫只挡选目标 | 已重做：部署时眩晕双方场上所有当前等级 ≤Ⅱ 的单位（含装置）2 回合；在场时免疫敌方指令全部效果（可被选中但跳过，不拒绝指令） |
| 见闻色 / 武装色 / 霸王色（海贼指令） | 旧版缺格挡、随机放牌库底、多抽 / 修复 / 需 Ⅳ 级与只花 1 费等 | 已按 2026-12-19 重做；见闻色含新关键词「格挡」与查看选牌放牌库底；武装色 +50%/+50% + 耐久 +1 + 抽 1；霸王色 3 费、己方场上存在 Ⅴ 时 -1 |
| 下北泽的暑假（下北泽） | 旧稿：仅压制双方各自最高等级、下回合额外行动点比现在少 1 点、未写视为唯一；原稿已补「所有单位视为唯一单位，直到下回合结束」 | 已按 2026-12-19 确认稿重做：完全压制双方整体当前等级最高的所有单位（含装置与并列全部；跳过不可压制与不受敌方指令影响者）2 层；所有单位视为唯一单位直到下回合结束；施放者下回合开始额外 +3 行动点（可叠加）；额外部署槽不再采用 |
| 勇者部（友奈） | 原稿含免费部署，需要额外选牌 UI | 已按 2026-12-25 确认稿重做：2 费，放逐场上 1 张单位（可选中四皇但跳过放逐）；实际放逐且放逐前当前等级 ≥Ⅳ 时抽 4 张并选己方 1 张非装置单位立即攻击 1 次（无法升变、回合结束阵亡），否则不抽牌；结算结束无条件欠下回合 1 点行动点；免费部署未做，见特判 |
| 犬吠埼树（友奈） | 原稿小注「无法解除被压制单位的压制」语义不明 | 已按 2026-12-25 确认稿重做：光环给己方当前等级 ≥Ⅱ 的单位与装置（含被提到 ≥Ⅱ 的自己）+5/+5 并授予「不可压制」；已有压制层保留仍生效、只免疫新压制，光环撤销或降到 Ⅰ 级后恢复可压制；原稿小注未做，见特判 |
| 古手梨花（寒蝉 Ⅰ） | 旧版随机选己方部署槽单位、不含装置与梨花自己 | 已按 2026-12-26 确认稿重做：目标为己方场上单位与装置（含梨花自己），仅 1 个候选自动自伤，多个手动选、不可跳过 |
| 前原圭一（寒蝉 Ⅳ） | 旧版「永久 +5+5」只记在当前场上单位，离场 / 回手再入场清零 | 已按 2026-12-26 确认稿重做：按牌实体跨区域保留、可累加；洗牌库含弃牌区洗回 / 效果洗入 / 诗音阵亡；每次失去生命事件触发 1 次 |
| 龙宫礼奈（寒蝉 Ⅴ） | 旧版己方伤害只认来源单位（指令 / 效果伤害不算己方） | 已按 2026-12-26 确认稿重做：己方阵营来源的伤害（己方单位 / 指令 / 效果；含敌方雏见泽弃己方御灶神造成的 20 点）才算己方伤害 |
| 一切都会结束（寒蝉指令） | 旧版仅施放者弃 2 张 | 已按 2026-12-26 确认稿重做：双方各加入 2 张御灶神入手牌后，双方各自弃 2 张（先后不影响结果） |
| 惩罚（寒蝉指令） | 旧版只能选双方部署槽单位不含装置、目标不可跳过、目标为装置时相邻取错 | 已按 2026-12-26 确认稿重做：双方场上单位与装置（含己方）可选、可跳过选目标（无单位也能打出并只能跳过）、目标装置无相邻不压制、相邻压制不跳过隐匿但跳过不可压制与不受敌方指令影响者 |
| 雏见泽症候群（寒蝉指令） | 旧版固定 P1→P2、每张随机选己方部署槽单位、不含装置 | 已按 2026-12-26 确认稿重做：施放者先再对方；每张由被弃御灶神主人手动选己方场上单位与装置（不可跳过、无单位则失 1 命）；结算完走正常回合结束 |
| 御灶神（寒蝉指令） | 旧版有己方单位就必须选单位受伤（不能失去生命） | 已按 2026-12-26 确认稿重做：「对 1 个己方单位造成 20 伤害或失去 1 点生命」由使用者二选一；目标含己方装置、手动选不可跳过；无单位才只能失去生命 |
| 鲁帕（少女乐队 Ⅰ） | 旧版「部署后 +10 防御」只给己方部署槽单位（不含装置） | 已按 2026-12-27 确认稿校正：部署后给己方部署槽单位与装置各 +10 防御（含鲁帕自身，不含敌方与手牌 / 弃牌区），非光环、持续到离场 |
| 海老冢智（少女乐队 Ⅱ） | 旧版卡名用简称、带「冲击」关键词，部署时抽 1 张 | 已按 2026-12-27 确认稿重做：改名海老冢智、去掉冲击关键词；部署时不抽牌，光环「己方冲击伤害 +10，抽 1 张牌」只在每次冲击伤害事件按在场每张光环各抽 1 张 |
| 安和昴（少女乐队 Ⅲ） | 旧版卡名用字有误，部署时随机压制 1 张敌方单位 | 已按 2026-12-27 确认稿重做：改名安和昴；部署时手选双方场上任意 1 张单位或装置压制 1 层（不可跳过、排除不可压制与隐匿、无合法目标跳过）；首次攻击单位时冲击对攻击目标额外 30 点伤害 |
| 河原木桃香（少女乐队 Ⅳ） | 旧版卡名用字有误、带「冲击」关键词，反击抽牌只抽 1 张 | 已按 2026-12-27 确认稿重做：改名河原木桃香、去掉冲击关键词；受击单位有压制层时冲击伤害 ×2（逐目标、不分敌我）；己方实际反击后按在场每张光环各抽 1 张 |
| 井芹仁菜（少女乐队 Ⅴ） | 旧版卡名与现名不一致，冲击 AOE 只打敌方部署槽 | 已按 2026-12-27 确认稿重做：改名井芹仁菜；冲击对敌方全体部署槽单位与装置各造成 20 点伤害（受防御、逐目标吃 +10 与 ×2），攻击玩家不触发、第 2 次攻击不再触发 |
| 不登校（少女乐队指令） | 旧版卡面把获得的攻击也写作冲击、目标限己方单位并赋予「冲击」关键词 | 已按 2026-12-27 确认稿重做：删去旧冲击文案，目标改为双方场上任意 1 张单位或装置（`deviceTargets`、手动选、不可跳过）；按当前面板反击 + 防御加攻（含光环与装备），恢复冲击与攻击次数，不赋予冲击关键词、不清 `tapped` |
| 刺有刺无（少女乐队指令） | 旧版只给己方部署槽单位 +20 防御 / 反击 | 已按 2026-12-27 确认稿校正：己方部署槽单位与装置各 +20 防御、+20 反击，持续到离场、可叠加，空场也能打出 |
| 熙熙攘攘我们的城市（少女乐队指令） | 旧版只打敌方部署槽且按普通伤害、不视为冲击 | 已按 2026-12-27 确认稿校正：先对敌方全体单位与装置造成 40 点伤害（按「也算作冲击」吃冲击加成与压制 ×2、触发一次冲击抽牌、不触发 `onAttack` / 不写 `impactUsed`），再各施加 1 层压制（跳过不可压制与不受敌方指令影响者） |
| 轻音少女（真锅和 / 中野梓 / 田井中律 / 秋山澪 / 平泽唯 / 平泽忧 / 滑滑蛋等） | 旧版短名与旧数值、部分效果不含装置；「结束回合时」曾被当作自然结束触发；滑滑蛋不能选装置、不召回平泽忧 | 已按 2026-12-27 确认稿重做：全名与确认数值；未限定部署槽的计数 / 条件 / 目标均含装置；「结束回合时」仅在强制结束时触发（语法二·8）；滑滑蛋可眩晕装置，并在己方有Ⅴ在场（含装置）时召回平泽忧立即入场 |
| 未闻花名（全卡组） | 旧版卡名有误（波波 / 鹤间知利子 / 宿海仁泰），修复对满血目标也触发联动、修复目标不含装置，装置耐久耗尽进弃牌区，安城鸣子只按「伤害来源在安城一方」加伤，宿海仁太的亡计双倍扩到阵亡时 / 进入阵亡区时，十年后八月的重逢不统计上回合亡计 | 已按 2027-01-01 确认稿校正：卡名改为久川铁道 / 鹤见知利子 / 宿海仁太；修复只对实际受伤生效（三·1）；装置离场默认进阵亡区并算阵亡（三·21）；安城鸣子对敌方已受伤单位任意来源伤害 +20（多张叠加、含装置）；宿海仁太只双倍亡计并按 2 次计数；十年后八月的重逢按上回合己方触发亡计次数加本间芽衣子；逐卡见特判 |
| NOeSIS（全卡组） | 旧版卡面用「友方」、带「【实验】」标记；指令副作用（耐久）无统一口径，手选任意张入墓、召回衍生牌、亡计成本与屠杀波次未落档 | 已按 2027-01-01 确认稿校正：卡面「友方」改为「己方」并去掉实验标记；新增指令耐久（三·26）、手选任意张手牌入墓与完整召回（语法 三·14 / 三·15）；小夜美的压制按语法三·10；鹰白一夜亡计要求其余阵亡区不少于 25 张才可发动；逐卡见特判 |
| 少女终末旅行（全卡组） | 旧版带「【实验】」标记；行动点债与「本回合每失去 1 点行动点」无统一口径，亡计次数与神明连锁、回忆触发全场亡计与从弃牌区手选单位未落档 | 已按 2027-01-02 确认稿校正：去掉实验标记；新增行动点债（三·27）与「本回合每失去 1 点行动点」统计口径（三·28）、「双方回合结束时」与「双方」结算顺序（语法 二·8 / 三·3）、区域手选不取顶（语法三·5）；逐卡见特判 |

#### 扩展机制实现索引

| 机制 | 写法 / 说明 |
| --- | --- |
| 光环（静态增益） | 卡上加 `aura: [{ scope, atk, hp, defense, ... }]`；`scope` 支持 `adjacent`（相邻）、`allyAtLeast`（≥N 级友军）、`allyLevelDiff`（等级不同的友军）、`selfIfSole`（唯一单位）、`selfPerAdjacent`（每个相邻叠一次）、`allAlly`（全体）、`allAllyWithDevices`（己方场上全体含装置，可配 `perQualifying` 按符合条件的其它单位数叠层）、`ownFieldBaseLevelAtLeast`（己方场上当前等级 ≥N，可含自己）；光环项 `cmdDiscount: true` 给己方全体单位与装置各记 1 层减费标记，`cmdDiscountCount` 取其中的最大值作为「恰好第 2 张指令」的减费点数（若狭悠里，按在场张数叠加，最低 0，对衍生物指令同样生效） |
| 装备（单位） | `kw: { equip: true, equipMinLevel: 2 }`；`engine/game/deploy.js` 的 `doEquip`（不消耗行动点，不占部署槽；目标按卡面；`equipAnySide` 可含敌方与装置；离场装备回主人弃牌区；仅 `inheritEquipOnUpgrade` 单位升变时继承） |
| 装置装备 | `kw.attach`；`engine/game/deploy.js` 的 `doAttach`，消耗 `config.equipCost`（默认 1）点行动点 |
| 可攻击 2 次 | `kw: { double: true }`，每回合 `attacksLeft` 从 2 开始 |
| 唯一单位 | 效果里加 `cond: { sole: true }`，或光环 `selfIfSole`；判定含己方装置、忽略其它带隐匿的己方单位（见 `BRT效果描述语法.md` 三·7）；`soleAll` 期间全场都视为唯一 |
| 压制 | `{ op: 'suppress', value: 1 }`；攻击消耗 +1 / 层，2 层不能攻击；到释放者另一方的回合结束解除，每层单独计时 |
| 眩晕多回合 | `{ op: 'stun', value: 2 }` / `stunEnemyAtMost` / `stunAllAtMost` / `stunEnemyAll`；记 `stunUntil` |
| 格挡 | 关键词 `block`；伤害结算入口消耗一次；跟牌跨区域保留（区域条目携带 `block: true`），离场后恢复；`view.js` 按可用状态暴露 `kw.block` | `engine/game/combat.js`、`engine/game/cards.js`、`engine/ops/onepiece.js` |
| 海贼王专用 op | `grantBlock`、`inspectEnemyHandBottom`、`stunAllAtMost`；`specialUpgrade` 动作与 `inheritEquipOnUpgrade` | `engine/ops/onepiece.js`、`engine/ops/board.js`、`engine/game/deploy.js` |
| 孤独摇滚专用 op | `suppressChosen`（双方单位与装置、血量追问、可跳过可重复）、`suppressAllHighest`（双方整体最高等级各 2 层）、`freeLevel2`（施放方 Ⅱ 级部署与攻击免费）、`nextTurnAp`（下回合额外行动点，可叠加）、`soleAll`（全场视为唯一直到下回合结束）；关键词开关 `directDeployIfSole`；卡面顶层字段 `flashSelfStun`（部署当回合的普通攻击结算后眩晕自身，不是 `kw`） | `engine/ops/summon.js`、`engine/game/cards.js` 的 `needSuppressPick` / `suppressTargets`、`engine/game/deploy.js`、`engine/game/core.js` 的 `isSoleOnField`、`engine/game/combat.js` 的 `doAttack` |
| 进阵亡区 / 进弃牌区触发 | `effects.onGrave` / `effects.onDiscard`，由进入对应区域的流程自动触发 |
| 放逐与召回 | `banishUnit`（`engine/game/units.js`）把场上单位或装置移出、装备归主人弃牌区、进所有者除外区并触发 `onExile`，记下放逐前当前等级与格挡并压入所有者 `pendingRecall`；`engine/game/turn.js` 的 `_advanceRecalls` 在「当前回合号 + 1」的回合开始召回（先回手牌再按通用选位部署，无空槽留手牌）；对应 op：`exileRecall`（通用放逐选择）、`banishThenAttack`（结城友奈）、`banishPickCommand` + `braveRitualDraw`（勇者部） |
| 衍生物 | `{ op: 'addToken', cid: 't_gak_ci1' }` 直接进手牌、不进牌库；`{ op: 'chooseOneOf', cids: [...], skip: true }` 由玩家从候选里选 1 张加入手牌（真人挂 `addOneOfPick`，带 `canSkip` 可跳过；非交互随机拿 1 张）。学院孤岛 3 种一次性「佐仓慈」`t_gak_ci1`（伤害）/ `t_gak_ci2`（增益）/ `t_gak_ci3`（回复）由丈枪由纪、学院生活部用 `chooseOneOf` 三选一加入手牌 |
| 学院孤岛专用 op 与条件 | `chooseOneOf`（三选一加入手牌、可跳过）、`bounceAndDiscard`（返回手牌并令施放者的敌方弃等于目标返回前当前等级张）、`damage` 的 `soleValue`（唯一单位改用另一数值）；目标 `allAlliesWithDevices`（己方部署槽全部单位 + 己方装置，毕业）；条件 `cmdIndexEq`（恰好第 N 张指令，`ctx.cmdIndex` 只在指令效果结算时才有） | `engine/ops/misc.js`、`engine/ops/board.js`、`engine/ops/basic.js`、`engine/game/effects.js` 的 `resolveTargets` / `checkCond` |
| 清场抽牌 | `{ op: 'clearFieldDraw' }`（魔女之夜），双方各抽全场被清掉的单位总数 |
| 立即攻击与永久加成（小圆） | `repairChoice`、`discardFiltered`、`permBuff`、`immediateAttack`、`markNoUpgrade`、`markDoomed`、`healPlayerByLevel`、`miracleMagic`；见 `engine/ops/madoka.js`、`engine/game/picks.js` |
| 选目标默认跳过（效果判定） | 效果判定的默认，不是游戏规则：由玩家选目标的效果默认可主动跳过选目标；逐卡「不可跳过」以特判为准，既有卡保留原裁定。引擎由卡顶层 `allowSkipTarget: true` 放行跳过（`engine/cards.js` 从接线合并，`canSkipCommandTarget` 识别，前端同规则）：本卡组仅「惩罚」带此标记（有目标也可跳过、无目标也能打出并只能跳过）；梨花 / 御灶神 / 雏见泽不可跳过。跳过只略去依赖所选目标的部分，费用照付。见 `BRT效果描述语法.md` 三·5 |
| 寒蝉专用 op 与机制 | `damageAndSuppressAdjacent`（惩罚：目标双方场上单位与装置、装置无相邻、相邻压制跳过不可压制 / 不受敌方指令影响、不跳过隐匿）；`damageOrLoseLife`（御灶神二选一 + 己方场上单位与装置目标、1 个候选自动）；`feast`（雏见泽：施放者先 → 对方、逐张由被弃御灶神主人手动选己方单位与装置、无单位失 1 命、跨玩家待选后正常 `endTurn`）；`needAllyDamage`（候选含己方装置、1 个候选自动、来源透传）；`selfDamage` 条件（按 `damageUnit` 的 `opts.source.owner` 判己方伤害）；永久加成随牌实体跨区域（`permAtk` / `permHp` 与区域条目携带） | `engine/ops/misc.js`、`engine/ops/basic.js`、`engine/game/cards.js`、`engine/game/combat.js`、`engine/game/effects.js`、`engine/game/commands.js`、`engine/game/picks.js`、`engine/game/recalc.js`、`engine/wiring/higurashi.js`、`public/js/panels.js`、`public/js/mid.js` |
| 少女乐队专用 op 与机制 | 目标 `allEnemyUnitsWithDevices`（敌方部署槽全部单位 + 敌方装置，与 `allAlliesWithDevices` 对称）；`atkFromCounterDefense`（按当前面板反击 + 当前防御加到攻击，含装备与光环，持续到离场）、`resetImpact`（重置 `impactUsed` / `attacksLeft`，不授予冲击、默认不清 `tapped`）；冲击伤害上下文 `impactCommand` / `ctx.impact` / `ctx.impactBonus` / `ctx.impactMult`（逐目标 `(基础 + 加成) × 2`，指令「也算作冲击」不触发 `onAttack`、不写 `impactUsed`）；`damage` 的 `target:'attackTarget'` 与条件 `hasAttackTarget`（攻击玩家不触发）；光环项 `impactBonus` / `impactDraw`（海老冢智：己方冲击伤害 +N，每次冲击事件按在场光环各抽 1 张，部署时不抽）、`impactVsSuppressed`（河原木桃香：受击单位有压制层时冲击伤害 ×2，逐目标）、`counterDraw`（河原木桃香：己方实际反击造成伤害后按在场光环各抽 1 张）；安和昴手选压制走 `resolveSuppressPick` / `doSuppressPick`（双方单位与装置、排除不可压制与隐匿、不可跳过）；`deviceTargets` 指令（不登校）可选双方场上单位与装置 | `engine/ops/basic.js`、`engine/ops/zones.js`、`engine/ops/misc.js`、`engine/game/combat.js`、`engine/game/effects.js`、`engine/game/recalc.js`、`engine/game/commands.js`、`engine/game/picks.js`、`engine/wiring/kessoku.js`、`engine/cards_extra.js` |
| 轻音少女专用 op 与机制 | 条件 / 光环 `soleHighest` / `notSoleHighest` / `selfIfSoleHighest`（含装置、按当前等级）；`directDeployIfNotSoleHighest`（真锅和直出）与 `onDirectDeploy`（仅手牌直出入场抽牌）；`swiftIfTop`（中野梓部署时点条件迅速）；`suppressLowerAtk`（秋山澪自动压制敌方攻击更低者）、`suppress` 带 `lowerAtk` 走 `resolveSuppressPick`（中野梓强制结束手选双方单位与装置、可跳过）；`scaledBuff` / `scaledDraw`（按己方场上当前等级 ≥N 单位与装置数乘算，含装置）；`onTurnForcedEnd` + `forcedEndTurn`（仅强制结束时按己方场上顺序结算，支持待选挂起续跑）；`deployBuff`（滑滑蛋临时部署加成含装置，到施放者下个己方回合结束撤销）；`recallDeploy`（滑滑蛋召回平泽忧并立即入场，不耗行动点、不看配方、不占槽）；`freeSlot`（平泽忧不占部署槽、不能手牌直出）；`deviceTargets`（滑滑蛋可选装置） | `engine/wiring/keion.js`、`engine/ops/misc.js`、`engine/ops/summon.js`、`engine/ops/board.js`、`engine/game/effects.js`、`engine/game/deploy.js`、`engine/game/units.js`、`engine/game/recalc.js`、`engine/game/turn.js`、`engine/game/status.js`、`engine/cards_extra.js` |
| Another 专用 op 与机制 | 顺序抽取 / 洗牌后顺序取（`draw`、`discardRandom`、`discardToGrave`、`discardToGraveFoe`、`recall`、`drawBoth`）；抽牌事件钩子 `onExtraDraw` 与回合开始自动抽牌 / 额外抽牌拆分（`engine/game/cards.js` 的 `draw` 按 `extra` / 来源区分，`fireDrawEvents` 触发）；返回进卡组顶（`returnHandToDeckTop`）、装置返回保留固有关键词（`handEntry` / `zoneEntryWithKw`、`placeUnit` 继承手牌条目 `kw`）；立即攻击无视无法攻击（含装置）；`drawThenReturnRest`（樱木由加利：抽 3 手选 1 张进卡组顶、其余「弃掉其余」）、`foeGraveDiscardDraw`（樱木由加利进墓地：敌方手选 1 张入墓地并抽 1）、`discardChosenToGrave`（赤泽泉美 / 意外：手选 N 张手牌加入墓地）、`deployAttackMark`（赤泽泉美入场并重算后立即攻击 1 次）、`drawThenRecallRest`（风见智彦：抽 3 手选 1 张召回、其余「弃掉其余」）、`bounceAnyDraw`（榊原恒一：双方任意单位 / 装置手选返回并令所有者抽牌）、`graveTopRecallDiscard`（见崎鸣：墓地顶 3 张加入手牌、手选 1 张召回、手选 3 张手牌加入墓地底）、`extraDrawDiscard`（三神怜子：额外抽牌时由实际抽牌方弃 1 张入墓地）、`immediateAttackChosen`（意外：+40/+30 且当前等级 +3 后立即攻击 1 次）、`repeatWithStealthSnapshot`（不存在的人：按隐匿单位与装置数快照重复 1+N 轮并比较本轮入墓地牌等级）、`witherAllWithDevices`（合宿：双方场上单位与装置永久凋亡）、`millEqualDrawEqual`（合宿：双方各手选等量入墓地再按实弃数各抽一次）；`discardRestToDiscard`（「弃掉其余」进弃牌区且不计弃掉时）；三神怜子动态隐匿由 `stealthIfNoOtherStealth` 计算；待选解析 `returnRest` / `recallRest` / `gravePick` / `bouncePick` / `recallGraveTop` / `graveBottomPick` | `engine/wiring/another.js`、`engine/ops/another.js`、`engine/cards.js`（`readyDecks` 去 wip）、`engine/game/cards.js`、`engine/game/turn.js`、`engine/game/combat.js`、`engine/game/effects.js`、`engine/game/units.js`、`engine/game/picks.js`、`engine/game/recalc.js`、`engine/shared.js`、`engine/ops/zones.js`、`engine/ops/basic.js` |
| 未闻花名专用 op 与机制 | 关键词开关：`woundedBonus`（安城鸣子：敌方已受伤单位受任意来源伤害 +N，多张叠加、含装置；加成在 5 取整之后、扣防御之前加入）、`repairBuff`（鹤见知利子：己方单位被实际修复时 +N/+N，多张各自结算，含被修复者自身与装置，非光环）、`doubleDeathrattle`（宿海仁太：己方每次发动亡计时整体结算 2 次并按 2 次计数，不双倍阵亡时 / 进入阵亡区时）；`repairChoice`（本间芽衣子：部署前手选双方场上单位与装置修复，可跳过、跳过不回血，只对实际受伤生效，无候选自动跳过，真人挂 `repairPick`）、`damageAllUnits`（本间芽衣子亡计 / 冲突：双方场上全部单位与装置）、`damageAllOther`（本间芽衣：除自身外双方全部单位与装置）、`healFull` 配 `allAlliesWithDevices`（本间芽衣亡计：修复己方全体含装置）、`immuneOwnDamage`（本间芽衣亡计：记 `immuneOwnDamageTurn`，本回合己方不再受到己方伤害）、`repairAllBuff`（烟火：按实际被修复张数 n 给己方全体含装置 +10n/+10n、生命 +n，n=0 不结算）、`stunWoundedAndAdd`（十年后八月的重逢：眩晕双方受伤单位与装置后按 `deathrattleTimesLastTurn` 把等量本间芽衣子加入施放者弃牌区）、`recallDeploy`（宿海仁太：部署前召回本间芽衣，完整入场进装置区不占槽）；`deathrattleTimesThisTurn` / `deathrattleTimesLastTurn` 在己方回合开始保存上回合次数并清零（`engine/game/turn.js`） | `engine/wiring/anohana.js`、`engine/ops/madoka.js`、`engine/ops/device.js`、`engine/ops/support.js`、`engine/ops/recover.js`、`engine/ops/summon.js`、`engine/game/combat.js`、`engine/game/units.js`、`engine/game/commands.js`、`engine/game/turn.js`、`engine/game/picks.js` |
| NOeSIS 专用 op 与机制 | 共享待选：`handToGravePick` 的 `any` 模式（手选任意张手牌入墓，0~上限、可 0 张，`handToGraveAny` / `exact` 必选满）；`fieldPick` 场上目标手选（`side` / `devices` / `skip` / `suppressible` / `uids`，每轮重算候选，候选全离场按无目标跳过结掉，`settleEmptyFieldPicks`）；指令耐久 `usesBeforeExile`（`finishCommandCard`）。卡组 op：`noesisRecall` / `spawnRecall`（生成 1 张牌走完整入场：不读牌库与墓地、不耗行动点、不看配方，装置直接进装置区，无空槽只进手牌）、`bothHandPickGrave`（`advanceTurnEndBoth`：拥有者先、对方后各手选 `pick` 张入墓，选完拥有者拿 `count` 张）、`kizuna` / `durPick`（千夜：任意张入墓后逐次手选场上耐久 -1）、`noesisFinale`（一夜亡计：先离墓后其余墓地 ≥25 才可发动，从墓顶除外 25 张再召回千夜）、`noesisMassacre` / `massacreWaves`（屠杀：按入墓张数逐波全场 30，逐波计阵亡 `m`，生命 +m、拿 2m 人偶）、`dollGrave` / `dollLife`（人偶：抽 1 后手选己方场上 1 张受 10 伤换生命 +1，跳过或无候选生命 -1）、`nayuInherent` / `nayuInherentGain` / `nayuAllyBuff`（那由多固有与入墓 / 受伤加成）、`onoSuppressPick`（小夜美受伤压制 1 层）、`noesisAttackFuelGain` + `kw.attackHandFuel`（小夜美攻击前弃牌每张本次 +30）、`redBook`（红皮书按此前次数 2+2×n 张人偶） | `engine/wiring/noesis.js`、`engine/ops/noesis.js`、`engine/ops/archetype.js`、`engine/game/noesis.js`、`engine/game/picks.js`、`engine/game/commands.js`、`engine/cards_extra.js` |
| 少女终末旅行专用 op 与机制 | 行动点：`apDebt`（`side: both/self/foe` 记债，回合开始抵扣并计入 `apEffectLossThisTurn` 后清零）、`kw.apDrainBoth`（大雪：每方回合开始按双方在场张数各扣 1，AP ≥1 才扣）、`apSpentPunish`（千都 `mode:'discard'` 每 1 点失去让敌方弃 2 张；尤莉 `mode:'dur'` 转 `apDurPickNext` 逐次挂起 `fieldPick`（`side:'any'`、`devices:true`、`skip:true`，可重复选同一张）耐久 -1）；亡计计数 `deathrattleCount`（回合开始清零；手动发动与回忆各触发 `onDeathrattle`，神明据此把双方弃牌区顶进阵亡区 `millTopDiscardToGrave`，条件 `deathrattleCountAtLeast`）；`triggerAllDeathrattle`（回忆：按己方部署槽槽序 → 装置部署序触发 `onDeath`，单位留场，逐张计次数并先触发神明）、`recallDiscardUnit`（弃牌区手选 1 张单位回手，`graveUnitPick`（`zone:'discard'`、可跳过），无单位牌自动跳过）；`destroyLowDur`（尤莉部署后：拥有者先、对方后，单位走 `killUnit(u,false)`、装置走 `discardDevice`）；`discardToHandSize`（终末：`handToGravePick` 的 `mode:'shoujoendDownTo'`，拥有者先、对方后，`any` + `exact` 必选满）；`onAnyTurnEnd`（自动机械：任一方回合结束都触发，队列为当前回合方槽序 → 对方槽序）；`drawBoth` / `discardBoth` / `addCard`（废墟 token）/ `durMinus` | `engine/wiring/shoujoend.js`、`engine/ops/hand.js`、`engine/ops/finale.js`、`engine/ops/recover.js`、`engine/ops/zones.js`、`engine/ops/misc.js`、`engine/game/turn.js`、`engine/game/turnend.js`、`engine/game/commands.js`、`engine/game/picks.js`、`engine/cards_extra.js` |

> 这些不是「漏做」，是原型刻意留白；补哪一项按需接线即可。
