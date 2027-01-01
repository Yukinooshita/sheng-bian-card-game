'use strict';

/**
 * 规则断言（十五）：结城友奈是勇者——满开 / 结城友奈
 * 1. 满开：0 费；己方场上单位或装置 +30/+20、当前等级 +2（不是设为Ⅱ，可累加、受 995 上限、装备等级保留）；
 *    目标进入弃牌区时（耐久耗尽 / 升变材料 / 清场 / 阵亡转弃牌）按印刷等级加永久账本
 *    levelEq -10/-10（己方全区域同印刷等级牌，含自身），与原 onDiscard 同时生效；
 *    阵亡进阵亡区（含装置离场默认进阵亡区）或离场到非弃牌区不触发并消除标记，再入场是新实例。
 * 2. 结城友奈：Ⅴ 50/60 耐久 3；部署时（入场前）双方场上单位或装置里选 1 张放逐（不含自身、敌方按隐匿、
 *    四皇照常放逐），记下放逐前当前等级；入场后 ≥Ⅳ 则在场上立即攻击 1 次（不耗 AP 与次数、可被反击阵亡），
 *    最后才触发部署后/己方部署后；<Ⅳ 不攻击；敌方空场打玩家 5 血。
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const { Game } = require('../../engine/engine');
  const CARDS = DB.cards;

  function putDevice(g, pid, cid) {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  }
  function cidOf(raw) { return raw && typeof raw === 'object' ? raw.cid : raw; }

  console.log('— 断言 1：满开（+30/+20、等级 +2、进入弃牌区的永久账本） —');
  {
    const d = CARDS.c_yuyu_1;
    ok(d.name === '满开' && d.cost === 0 && d.target === 'allyUnit' && d.deviceTargets === true,
      '满开：0 费，目标是己方场上单位或装置（deviceTargets）');
    ok(d.text === '使己方场上一张单位 +30/+20、等级 +2；该单位进入弃牌区时，同等级单位永久 -10/-10。',
      '满开文案应为新口径');
    ok(d.effects[0].levelAdd === 2 && !d.effects[0].level && d.effects[0].discardPenalty,
      '满开用 levelAdd 累加等级而不是设成固定等级，并带进入弃牌区的永久账本标记');
  }
  {
    const g = fresh();
    const x = put(g, 'P1', 'u_op_2', 0); // 印刷 Ⅱ 25/25
    const i1 = t.giveHand(g, 'P1', 'c_yuyu_1');
    const r1 = g.action('P1', { type: 'command', hand: i1, target: { kind: 'unit', uid: x.uid } });
    ok(r1.ok, '满开应能对己方场上单位施放：' + (r1.error || ''));
    ok(x.atk === 55 && x.hpMax === 45 && x.level === 4,
      '印刷 Ⅱ 25/25 → +30/+20 且当前等级 +2（Ⅱ→Ⅳ，不是变为Ⅱ）：' + x.atk + '/' + x.hpMax + ' 等级 ' + x.level);
    const i2 = t.giveHand(g, 'P1', 'c_yuyu_1');
    const r2 = g.action('P1', { type: 'command', hand: i2, target: { kind: 'unit', uid: x.uid } });
    ok(r2.ok && x.atk === 85 && x.hpMax === 65 && x.level === 6,
      '满开可累加：第二次再 +30/+20 且等级再 +2（Ⅳ→Ⅵ）');
    x.level = 994;
    const i3 = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i3, target: { kind: 'unit', uid: x.uid } });
    ok(x.level === 995, '等级累加受 995 上限约束（994 + 2 → 995）');
    const i4 = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i4, target: { kind: 'unit', uid: x.uid } });
    ok(x.level === 995, '已在上限时继续满开仍为 995');
    const foeU = put(g, 'P2', 'u_yan_1', 0);
    const i5 = t.giveHand(g, 'P1', 'c_yuyu_1');
    const bad = g.action('P1', { type: 'command', hand: i5, target: { kind: 'unit', uid: foeU.uid } });
    ok(!bad.ok, '满开只能选己方场上单位或装置（敌方单位不合法）');
  }
  {
    const g = fresh();
    const y = put(g, 'P1', 'u_op_2', 0); // 印刷 Ⅱ
    y.equip = [{ cid: 'u_yan_1', atk: 0, hp: 0, levelBonus: 1, owner: 'P1' }];
    g.recalcAll();
    ok(y.level === 3, '装备等级：印刷 Ⅱ + 装备 levelBonus 1 → 当前 Ⅲ');
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: y.uid } });
    ok(y.level === 5 && y.atk === 55, '满开叠在装备等级之上（Ⅲ + 2 → Ⅴ，攻击 25+30=55）');
    y.equip = [];
    g.recalcAll();
    ok(y.level === 4 && y.atk === 55, '装备离场后装备等级保留的差值被扣回：Ⅴ - 1 → Ⅳ，满开的 +2 保留');
  }
  {
    const g = fresh();
    const dev = putDevice(g, 'P1', 'x_gqux_12'); // Ⅴ 装置 60/60
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: dev.uid } });
    ok(r.ok && dev.atk === 90 && dev.hpMax === 80 && dev.level === 7,
      '满开可选己方装置：Ⅴ 60/60 → 90/80 且等级 Ⅴ→Ⅶ：' + (r.error || ''));
    ok(dev.discardPenalty && dev.discardPenalty.level === 5, '满开给装置附加标记（按印刷等级Ⅴ）');
    g.destroyDevice(dev); // 装置耐久耗尽默认进阵亡区，不触发满开账本
    ok(g.me('P1').permRules.length === 0 && !dev.discardPenalty,
      '装置耐久耗尽进阵亡区不触发满开账本：不加账本，标记消除');
    ok(g.permBonus('P1', 'u_yuyu_5').atk === 0, '印刷 Ⅴ 的牌不受账本影响（未触发）');
    ok(cidOf(g.me('P1').grave[g.me('P1').grave.length - 1]) === 'x_gqux_12' && !g.me('P1').discard.some((z) => cidOf(z) === 'x_gqux_12'),
      '耐久耗尽的装置进阵亡区、不进弃牌区');
  }
  {
    const g = fresh();
    const x = put(g, 'P1', 'u_op_2', 0);   // 满开目标，印刷 Ⅱ
    const same = put(g, 'P1', 'u_op_2', 1); // 场上同印刷等级 Ⅱ
    const other = put(g, 'P1', 'u_yan_1', 2); // 场上 Ⅰ
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: x.uid } });
    ok(!!x.discardPenalty && x.discardPenalty.level === 2 && !same.discardPenalty && !other.discardPenalty,
      '标记只挂在满开目标身上，记录它的印刷等级Ⅱ');
    g.killUnit(x, false); // 耐久耗尽进弃牌区
    ok(g.permBonus('P1', 'u_op_2').atk === -10 && g.permBonus('P1', 'u_op_2').hp === -10,
      '进弃牌区按印刷等级Ⅱ加永久账本 -10/-10（己方全区域的同印刷等级牌与自身都命中）');
    ok(g.permBonus('P1', 'u_yan_1').atk === 0, '不同印刷等级（Ⅰ）不吃账本');
    ok(same.atk === 15 && same.hpMax === 15, '场上同印刷等级 Ⅱ 的单位吃 -10/-10（25/25 → 15/15）');
    ok(other.atk === 5 && other.hpMax === 5, '场上 Ⅰ 级单位（焰苗 5/5）不受影响');
    ok(!x.discardPenalty && g.me('P1').permRules.length === 1, '标记触发后消耗，账本只有 1 条');
    ok(g.triggerDiscardPenalty(x) === false && g.me('P1').permRules.length === 1,
      '已消耗的标记不会二次触发（一次性）');
  }
  {
    const g = fresh();
    const x = put(g, 'P1', 'u_op_2', 0);
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: x.uid } });
    g.killUnit(x, true); // 阵亡进阵亡区
    ok(g.me('P1').permRules.length === 0 && !x.discardPenalty,
      '阵亡进阵亡区不触发满开标记：不加账本，标记消除');
    ok(g.me('P1').grave.some((z) => cidOf(z) === 'u_op_2'), '阵亡单位进入阵亡区');
  }
  {
    const g = fresh();
    const x = put(g, 'P1', 'u_yan_1', 0);
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: x.uid } });
    ok(!!x.discardPenalty, '满开标记已附加');
    g.bounceUnit(x, false); // 离场到非弃牌区（返回手牌）
    ok(!x.discardPenalty && g.me('P1').permRules.length === 0, '离场到非弃牌区：标记消除且不触发账本');
    const hi = g.me('P1').hand.length - 1;
    const r = g.action('P1', { type: 'deploy', hand: hi, slot: 0 });
    ok(r.ok, '返回手牌的单位可重新部署：' + (r.error || ''));
    const again = g.me('P1').field[0];
    ok(again && again.cardId === 'u_yan_1' && !again.discardPenalty, '再入场是全新实例，不带满开标记');
    g.killUnit(again, false);
    ok(g.me('P1').permRules.length === 0, '新实例进弃牌区不会触发旧标记');
  }
  {
    const g = fresh();
    const mat = put(g, 'P1', 'u_yan_1', 0); // Ⅰ 20/20 → 满开后当前 Ⅲ
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: mat.uid } });
    ok(mat.level === 3, '满开后 Ⅰ → 当前 Ⅲ（满足 Ⅲ×1 → Ⅳ 的升变配方）');
    g.me('P1').hand = [{ cid: 'u_yan_6', uses: 0 }];
    g.me('P1').ap = 3;
    const up = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(up.ok, '用带满开标记的牌作升变材料：' + (up.error || ''));
    ok(g.me('P1').permRules.length === 1 && g.permBonus('P1', 'u_yan_1').atk === -10,
      '升变材料进弃牌区触发满开标记（印刷等级Ⅰ的牌永久 -10/-10）');
    ok(g.me('P1').field[0].cardId === 'u_yan_6' && g.me('P1').field[0].atk === 20,
      '新单位 Ⅳ 熔岩巨兽不吃Ⅰ级账本（20 攻击不变）');
  }
  {
    const g = fresh();
    const x = put(g, 'P1', 'u_op_2', 0);
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: x.uid } });
    g.applyEffect('P1', null, { op: 'clearFieldDraw' }, {}); // 魔女之夜清场
    ok(g.me('P1').permRules.length === 1 && g.permBonus('P1', 'u_op_2').atk === -10,
      '清场把带标记的单位送进弃牌区同样触发账本');
  }
  {
    const g = fresh();
    const dong = put(g, 'P1', 'u_yuyu_4', 0); // 东乡美森 Ⅳ 80/50（带进入弃牌区时账本）
    const yuyuAlly = put(g, 'P1', 'u_yuyu_5', 1); // Ⅴ 50/60
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: dong.uid } });
    ok(r.ok && dong.level === 6 && dong.atk === 110, '满开东乡：Ⅳ → Ⅵ，80+30=110');
    g.killUnit(dong, false); // 进弃牌区
    ok(g.me('P1').permRules.length === 2, '东乡自身 onDiscard 与满开标记都触发（两条账本）');
    ok(g.permBonus('P1', 'u_yuyu_4').atk === -20 && g.permBonus('P1', 'u_yuyu_5').atk === -10,
      '印刷 Ⅳ 同时吃 levelAtLeast 4 与 levelEq 4（-20），印刷 Ⅴ 只吃 levelAtLeast（-10）');
    ok(yuyuAlly.atk === 40 && yuyuAlly.hpMax === 50, '场上友奈只吃东乡的 levelAtLeast 4 账本（50/60 → 40/50）');
  }
  {
    const g = fresh();
    const x = put(g, 'P1', 'u_op_2', 0);
    x.dur = 1;
    const i = t.giveHand(g, 'P1', 'c_yuyu_1');
    g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: x.uid } });
    g.action('P1', { type: 'endTurn' });
    g.action('P2', { type: 'endTurn' }); // P1 下一个回合开始时耐久 -1 → 0 → 离场弃牌
    ok(x.dead && g.me('P1').permRules.length === 1, '回合开始耐久耗尽进弃牌区也触发满开标记');
  }

  console.log('— 断言 2：结城友奈（部署时放逐、≥Ⅳ 入场后立即攻击、最后触发部署后） —');
  {
    const d = CARDS.u_yuyu_5;
    ok(d.name === '结城友奈' && d.level === 5 && d.atk === 50 && d.hp === 60 && d.dur === 3,
      '结城友奈：Ⅴ 50/60 耐久 3');
    ok(d.text === '部署时：放逐场上 1 张单位，若其等级不小于Ⅳ，立即攻击 1 次。', '友奈文案应为新口径');
    ok(d.effects.onDeploy.length === 1 && d.effects.onDeploy[0].op === 'banishThenAttack'
      && d.effects.onDeploy[0].minLevel === 4 && !d.effects.onDeploy.some((e) => e.op === 'exileReturn'),
      '友奈部署时走新放逐 op（旧 exileReturn、仅敌方随机与返回眩晕已移除）');
  }
  {
    const g = fresh({ interactive: true });
    const watcher = put(g, 'P1', 'x_keion_1', 0); // 小佐和：己方单位部署后 +10/+10
    const m1 = put(g, 'P1', 'u_op_2', 1);
    const m2 = put(g, 'P1', 'u_op_2', 2);
    const dong = put(g, 'P2', 'u_yuyu_4', 0); // Ⅳ 80/50 放逐目标
    const low = put(g, 'P2', 'u_yan_1', 1);   // Ⅰ 20/20 立即攻击目标
    g.me('P1').hand = [{ cid: 'u_yuyu_5', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 1, materials: [m1.uid, m2.uid] });
    ok(r.ok, '友奈由 Ⅱ×2 升变部署成功：' + (r.error || ''));
    const item = g.me('P1').pending[0];
    ok(g.me('P1').pending.length === 1 && item.kind === 'exilePick', '部署时先挂起放逐选择（入场前）');
    ok(!g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_5'), '放逐选择期间友奈尚未入场');
    ok(g.banishTargets('P1', null).indexOf(watcher) >= 0 && g.banishTargets('P1', null).indexOf(dong) >= 0
      && g.banishTargets('P1', null).indexOf(low) >= 0, '放逐候选含双方场上单位（不含自身、装置也可选）');
    const self = g.action('P1', { type: 'exilePick', uid: item.sourceUid });
    ok(!self.ok, '不能把来源自身（友奈）选为放逐目标：' + (self.error || ''));
    // 被拒绝的行动整局回滚过，重新取一次当前对象
    const dongNow = g.me('P2').field[0];
    const lowNow = g.me('P2').field[1];
    const pick = g.action('P1', { type: 'exilePick', uid: dongNow.uid });
    ok(pick.ok, '选择敌方 Ⅳ 级单位放逐：' + (pick.error || ''));
    ok(dongNow.dead && g.me('P2').exile.some((z) => cidOf(z) === 'u_yuyu_4') && g.me('P2').pendingRecall.length === 1,
      '被放逐单位进所有者除外区并登记下回合召回');
    const y = g.me('P1').field[1];
    ok(y && y.cardId === 'u_yuyu_5', '放逐完成后友奈入场到选定槽位（第 2 槽）');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'immediateAttackPick',
      '放逐前等级 ≥Ⅳ：入场后挂起立即攻击目标选择');
    ok(y.atk === 50 && y.hpMax === 60, '立即攻击选目标前还没到“部署后”（小佐和 +10/+10 尚未结算）');
    const badAtk = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'player' } });
    ok(!badAtk.ok, '敌方场上还有单位时立即攻击不能打玩家：' + (badAtk.error || ''));
    const snap = g.snapshot();
    const lowNow2 = g.me('P2').field[1];
    const atk = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: lowNow2.uid } });
    ok(atk.ok, '友奈立即攻击敌方 Ⅰ 级单位成功：' + (atk.error || ''));
    ok(lowNow2.dead && g.me('P2').grave.some((z) => cidOf(z) === 'u_yan_1'), '50 攻击力击杀 20 血单位（1 级焰苗 5 血以下）');
    const yAfter = g.me('P1').field[1];
    ok(yAfter.attacksLeft === 1 && g.me('P1').ap === 3, '立即攻击不耗行动点与攻击次数（AP 仍 3、attacksLeft 仍 1）');
    ok(yAfter.atk === 60 && yAfter.hpMax === 70, '立即攻击结算后才触发“己方单位部署后”（小佐和 +10/+10）');
    ok(g.me('P1').pending.length === 0 && g.me('P1').deploySuspend === undefined && g.me('P2').life === 10,
      '立即攻击选完后入场事务收尾，无遗留待选、未打玩家');
    const fp = g.fingerprint();
    g.restore(snap);
    const y2 = g.me('P1').field[1];
    const low2 = g.me('P2').field[1];
    ok(g.me('P1').pending[0].kind === 'immediateAttackPick' && g.me('P1').pending[0].afterEntry.uid === y2.uid,
      '快照回滚后入场立即攻击的待选（含 afterEntry）完整恢复');
    g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: low2.uid } });
    ok(g.fingerprint() === fp, '同一立即攻击待选重跑后指纹一致（入场事务可复现）');
  }
  {
    const g = fresh({ interactive: true });
    const m1 = put(g, 'P1', 'u_op_2', 0);
    const m2 = put(g, 'P1', 'u_op_2', 1);
    const mid = put(g, 'P2', 'u_op_3', 0); // Ⅲ 20/20
    g.me('P1').hand = [{ cid: 'u_yuyu_5', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [m1.uid, m2.uid] });
    ok(r.ok, '友奈升变部署成功：' + (r.error || ''));
    ok(mid.dead && g.me('P2').exile.length === 1, '放逐目标唯一时自动放逐（Ⅲ 级单位）');
    const y = g.me('P1').field[0];
    ok(y && y.cardId === 'u_yuyu_5' && y.deployAttack === undefined, '入场后标记已消费');
    ok(g.me('P1').pending.length === 0 && g.me('P2').life === 10 && y.atk === 50,
      '放逐前当前等级 <Ⅳ：不立即攻击（无待选、敌方生命 10 不变）');
  }
  {
    const g = fresh();
    const m1 = put(g, 'P1', 'u_op_2', 0);
    const m2 = put(g, 'P1', 'u_op_2', 1);
    const foe = put(g, 'P2', 'u_yan_6', 0); // Ⅳ 20/25
    g.me('P1').hand = [{ cid: 'u_yuyu_5', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [m1.uid, m2.uid] });
    ok(r.ok, '非交互：友奈升变部署成功：' + (r.error || ''));
    ok(foe.dead && g.me('P2').exile.length === 1, '非交互：放逐走随机源选到唯一候选（Ⅳ 熔岩巨兽）');
    ok(g.me('P2').life === 5, '敌方空场时立即攻击玩家，按友奈等级Ⅴ造成 5 点生命伤害（10 → 5）');
    ok(g.me('P1').field[0] && g.me('P1').field[0].cardId === 'u_yuyu_5' && g.me('P1').ap === 3,
      '友奈入场且立即攻击不耗行动点（AP 仍 3）');
  }
  {
    const g = fresh({ interactive: true });
    const m1 = put(g, 'P1', 'u_op_2', 0);
    const m2 = put(g, 'P1', 'u_op_2', 1);
    const dong = put(g, 'P2', 'u_yuyu_4', 0); // Ⅳ 放逐目标
    const tank = put(g, 'P2', 'u_yan_1', 1);
    tank.kw.counter = 60; // 让 20 血单位反击 60：友奈 60 血刚好阵亡
    g.me('P1').hand = [{ cid: 'u_yuyu_5', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [m1.uid, m2.uid] });
    ok(r.ok, '友奈升变部署成功：' + (r.error || ''));
    g.action('P1', { type: 'exilePick', uid: dong.uid });
    const y = g.me('P1').field[0];
    ok(g.me('P1').pending[0].kind === 'immediateAttackPick', '放逐 Ⅳ 级后挂起立即攻击目标选择');
    const atk = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: tank.uid } });
    ok(atk.ok, '立即攻击带反击的单位：' + (atk.error || ''));
    ok(y.dead && g.me('P1').grave.some((z) => cidOf(z) === 'u_yuyu_5'), '立即攻击可被反击阵亡（友奈进阵亡区）');
    ok(g.me('P1').pending.length === 0 && g.me('P2').life === 10 && g.me('P1').field[0] === null,
      '阵亡后入场事务仍收尾：无遗留待选、槽位清空');
  }
  {
    // 满开标记与账本都在状态里：同种子同动作指纹一致、快照可回滚重做
    const mkSeed = (seed) => {
      const g = new Game({
        p1: 'A', p2: 'B',
        deckP1: t.deck('a', [['u_yan_1', 30]]), deckP2: t.deck('b', [['u_yan_1', 30]]),
        seed, config: {}
      });
      g.first = 'P1';
      g.active = 'P1';
      g.action('P1', { type: 'mulligan', cards: [] });
      g.action('P2', { type: 'mulligan', cards: [] });
      return g;
    };
    const build = (seed) => {
      const g = mkSeed(seed);
      const x = put(g, 'P1', 'u_op_2', 0);
      const i = t.giveHand(g, 'P1', 'c_yuyu_1');
      g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: x.uid } });
      g.killUnit(x, false);
      return g;
    };
    const a = build(20261225);
    const b = build(20261225);
    ok(a.fingerprint() === b.fingerprint(),
      '同种子同动作（满开 → 进弃牌区触发账本）指纹一致：' + a.fingerprint() + ' vs ' + b.fingerprint());
    ok(a.me('P1').permRules.length === 1 && b.me('P1').permRules.length === 1, '两次都落下 1 条永久账本');
    const g3 = mkSeed(20261225);
    const x3 = put(g3, 'P1', 'u_op_2', 0);
    g3.me('P1').hand.push({ cid: 'c_yuyu_1', uses: 0 });
    const snap = g3.snapshot();
    g3.action('P1', { type: 'command', hand: g3.me('P1').hand.length - 1, target: { kind: 'unit', uid: x3.uid } });
    const fp = g3.fingerprint();
    g3.restore(snap);
    const x3b = g3.me('P1').field[0];
    ok(!x3b.discardPenalty, '快照回滚后满开标记随状态一起撤销');
    g3.action('P1', { type: 'command', hand: g3.me('P1').hand.length - 1, target: { kind: 'unit', uid: x3b.uid } });
    ok(g3.fingerprint() === fp, '回滚后重做同一张满开，指纹一致（回放可复现）');
  }
};
