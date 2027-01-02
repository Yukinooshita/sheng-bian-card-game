'use strict';
/**
 * 实验卡组机制断言（四批，覆盖 24 套卡组）
 * 用法： node test/mechanics.js
 */
const { createHarness } = require('./harness');
const batches = [
  require('./mechanics/batch1'),
  require('./mechanics/batch2'),
  require('./mechanics/batch3'),
  require('./mechanics/batch4'),
  require('./mechanics/blackrock'),
  require('./mechanics/gakkou'),
  require('./mechanics/gakkou_cmds'),
  require('./mechanics/higurashi'),
  require('./mechanics/higurashi_b2'),
  require('./mechanics/higurashi_b3'),
  require('./mechanics/higurashi_b5'),
  require('./mechanics/kessoku'),
  require('./mechanics/keion'),
  require('./mechanics/anohana_b4'),
  require('./mechanics/noesis'),
  require('./mechanics/noesis_b3'),
  require('./mechanics/noesis_b4'),
  require('./mechanics/shoujoend')
];
const t = createHarness({ deckSize: 30 });
batches.forEach((run) => run(t));

console.log('— Another 全局：额外抽牌定义与抽牌事件拆分 —');
{
  const { ok, fresh, put } = t;
  const watch = (g) => {
    const draws = [], allDraws = [], extras = [];
    const origDraw = g.draw.bind(g), origFire = g.fire.bind(g);
    g.draw = (pid, n, reason, opts) => {
      draws.push({ pid, n, reason, extra: !!(opts && opts.extra) });
      return origDraw(pid, n, reason, opts);
    };
    g.fire = (u, hook, ctx) => {
      if (hook === 'onDraw') allDraws.push({ owner: u.owner, drawer: ctx && ctx.drawer });
      if (hook === 'onExtraDraw') extras.push({ owner: u.owner, drawer: ctx && ctx.drawer });
      return origFire(u, hook, ctx);
    };
    return { draws, allDraws, extras };
  };

  {
    const g = fresh();
    g.turn = 2; g.active = 'P1';
    g.me('P1').limitBreak = { turns: 2 };
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4', 'u_yan_5', 'u_yan_6'];
    g.me('P1').hand = [];
    put(g, 'P1', 'u_yan_1', 0);
    const w = watch(g);
    g.beginTurn();
    const mine = w.draws.filter((d) => d.pid === 'P1');
    ok(mine.length === 2, '回合开始基础抽牌与「限制解除」额外抽 2 应分两次事件，实际 ' + mine.length);
    ok(mine[0].n === 2 && mine[0].reason === '回合开始' && !mine[0].extra, '先结算基础抽牌');
    ok(mine[1].n === 2 && mine[1].extra, '再结算独立的同刻额外抽牌');
    ok(w.extras.length === 1 && w.extras[0].drawer === 'P1', '仅额外事件触发 onExtraDraw 一次');
    ok(w.allDraws.length === 2, '每次抽牌事件均触发 onDraw 钩子');
  }
  {
    const g = fresh();
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4', 'u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4'];
    g.me('P1').hand = [];
    put(g, 'P1', 'u_yan_3', 0);
    const w = watch(g);
    g.draw('P1', 3, '效果');
    ok(w.extras.length === 1, '单次抽 N 张只触发 1 次额外事件');
    ok(w.allDraws.length === 1, '单次抽 N 张只触发 1 次抽牌事件钩子');
    g.draw('P1', 1, '未使用行动点');
    g.draw('P1', 1, '回合开始');
    ok(w.extras.length === 1, '回合结束未用行动点抽牌与回合开始自动抽牌不触发 onExtraDraw');
    put(g, 'P1', 'u_yan_1', 0);
    put(g, 'P1', 'u_yan_2', 1);
    g.draw('P1', 2, '效果');
    ok(w.extras.length === 3, '多张同类效果在场各自独立触发 onExtraDraw');
  }
}

console.log('— Another 全局：立即攻击无视无法攻击（含装置） —');
{
  const { ok, fresh, put } = t;
  {
    const g = fresh();
    const dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev);
    const def = put(g, 'P2', 'u_yan_4', 0, 200);
    def.kw.counter = 50;
    g.recalcAll();
    const dies = [];
    const origFireCard = g.fireCard.bind(g);
    g.fireCard = (pid, cid, hook, ctx) => {
      if (hook === 'onDie') dies.push(cid);
      return origFireCard(pid, cid, hook, ctx);
    };
    const r = g.resolveImmediateAttack('P1', dev, { kind: 'unit', uid: def.uid });
    ok(r.ok && def.dmg === dev.baseAtk, '装置立即攻击应造成等于攻击的伤害，实际 ' + def.dmg);
    ok(dev.dead && g.me('P1').devices.length === 0, '装置遭致命反击应按装置规则离场');
    ok(dies.includes(dev.cardId), '装置离场应触发阵亡时');
  }
  {
    const g = fresh();
    const dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev);
    const life0 = g.me('P2').life;
    g.forceAttack(dev);
    ok(g.me('P2').life === life0 - dev.level, '装置立即攻击玩家应按等级扣血');
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_5', 0, 100);
    const def = put(g, 'P2', 'u_yan_4', 0, 200);
    u.stunned = true; u.attacksLeft = 0; u.tapped = true;
    g.me('P1').ap = 0;
    g.forceAttack(u);
    ok(u.stunned === true, '立即攻击后仍眩晕，不因此解除眩晕');
    ok(g.me('P1').ap === 0 && u.attacksLeft === 0, '立即攻击不耗 AP 与正常次数');
    ok(def.dmg === u.atk, '次数耗尽且眩晕的单位仍可立即攻击');
  }
}
console.log('— noesis-04：衍生单位完整召回（noesisRecall）—');
{
  const { ok, fresh, put, DB } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  const countIn = (list, cid) => list.filter((x) => cidOf(x) === cid).length;
  // 测试用卡：带部署时 / 部署后 / 升变时的 Ⅲ 级单位与凋亡单位（验证完整入场流程与不算升变）
  DB.cards.t_noesis_recall = {
    id: 't_noesis_recall', name: '测试召回', type: 'unit', level: 3, atk: 10, hp: 10, kw: {}, text: '',
    effects: {
      onDeploy: [{ op: 'healPlayer', value: 3 }],
      onAfterDeploy: [{ op: 'healPlayer', value: 4 }]
    }
  };
  DB.cards.t_noesis_wither = {
    id: 't_noesis_wither', name: '测试凋亡', type: 'unit', level: 4, atk: 10, hp: 10, kw: { wither: true }, text: '',
    effects: {
      onAscend: [{ op: 'healPlayer', value: 99 }],
      onDeploy: [{ op: 'healPlayer', value: 1 }]
    }
  };
  const SRC = { owner: 'P1', name: '测试源', cardId: 't_noesis_src', level: 1 };
  const recall = (g, cid) => g.applyEffect('P1', SRC, { op: 'noesisRecall', cid }, {});

  {
    // 机器人（非交互）：有空槽自动落位，不耗 AP、无视等级配方、走完整入场流程、手牌无残留
    const g = fresh();
    g.me('P1').hand = [];
    const ap0 = g.me('P1').ap, life0 = g.me('P1').life;
    const deck0 = g.me('P1').deck.length, grave0 = g.me('P1').grave.length;
    recall(g, 't_noesis_recall');
    const u = g.me('P1').field.find(Boolean);
    ok(!!u && u.cardId === 't_noesis_recall' && u.level === 3, '非交互生成 Ⅲ 级衍生单位：不看等级配方、自动落到第 1 槽');
    ok(g.me('P1').ap === ap0, '效果召回不耗行动点，实际 ' + (ap0 - g.me('P1').ap));
    ok(g.me('P1').life === life0 + 7, '经 beginDeploy 完整入场：部署时 +3 与部署后 +4 都触发，实际 +' + (g.me('P1').life - life0));
    ok(g.me('P1').hand.length === 0 && g.me('P1').deck.length === deck0 && g.me('P1').grave.length === grave0,
      '召回直接生成新牌：不读不消耗牌库与墓地，入场后手牌无残留');
  }
  {
    // 凋亡入场不算升变（不触发升变时）
    const g = fresh();
    const life0 = g.me('P1').life;
    recall(g, 't_noesis_wither');
    ok(g.me('P1').life === life0 + 1, '凋亡单位召回入场不算升变：只触发部署时 +1，不触发升变时 +99');
  }
  {
    // 真人有 ≥2 空槽：挂 slotPick 待选，选槽后续跑入场；快照恢复后同样续跑
    const g = fresh({ interactive: true });
    g.me('P1').hand = [];
    recall(g, 't_noesis_recall');
    const it = g.me('P1').pending[0];
    ok(!!it && it.kind === 'slotPick' && it.slots.length === g.cfg.fieldSlots && !!it.info && it.info.type === 'freeDeploy',
      '真人有 ≥2 空槽时挂起 slotPick（freeDeploy 续跑），实际 ' + JSON.stringify(it && { kind: it.kind, type: it.info && it.info.type }));
    ok(g.me('P1').field.filter(Boolean).length === 0 && g.me('P1').hand.length === 0 && g.me('P1').pending.length === 1,
      '挂起期间单位既不在场上也不留在手牌');
    const snap = g.snapshot();
    const r = g.action('P1', { type: 'slotPick', slot: 2 });
    ok(r.ok && !!g.me('P1').field[2] && g.me('P1').field[2].cardId === 't_noesis_recall' && g.me('P1').pending.length === 0,
      '选槽后由 applySlotPick 续跑入场到所选槽：' + (r.error || ''));
    g.restore(snap);
    ok(g.me('P1').pending.length === 1 && g.me('P1').field.filter(Boolean).length === 0, '快照恢复后挂起待选与空场都还原（待选信息是纯数据）');
    const r2 = g.action('P1', { type: 'slotPick', slot: 2 });
    ok(r2.ok && !!g.me('P1').field[2] && g.me('P1').field[2].cardId === 't_noesis_recall', '恢复后同一选择仍能续跑入场');
  }
  {
    // 无空槽留手牌（含装置：满槽同样留手牌，不挂起、不替换场上单位）
    const g = fresh({ interactive: true });
    g.me('P1').hand = [];
    for (let i = 0; i < g.cfg.fieldSlots; i++) put(g, 'P1', 'u_yan_1', i);
    const ap0 = g.me('P1').ap;
    recall(g, 't_noesis_recall');
    ok(countIn(g.me('P1').hand, 't_noesis_recall') === 1 && g.me('P1').pending.length === 0 && g.me('P1').ap === ap0,
      '没有空部署槽时召回的衍生单位只加入手牌，不挂起也不耗行动点');
    ok(g.me('P1').field.filter((x) => x && x.cardId === 'u_yan_1').length === g.cfg.fieldSlots, '满槽时场上单位不被替换');
    recall(g, 'x_noesis_6');
    ok(countIn(g.me('P1').hand, 'x_noesis_6') === 1 && g.me('P1').devices.length === 0 && g.me('P1').pending.length === 0,
      '满槽时人偶同样留手牌（不挂选槽待选、不进装置区）');
  }
  {
    // 装置不占部署槽：有空槽时直接进装置区
    const g = fresh({ interactive: true });
    g.me('P1').hand = [];
    recall(g, 'x_noesis_6');
    ok(g.me('P1').devices.length === 1 && g.me('P1').devices[0].cardId === 'x_noesis_6'
      && g.me('P1').field.filter(Boolean).length === 0 && g.me('P1').pending.length === 0 && g.me('P1').hand.length === 0,
      '人偶是装置：有空槽时直接进装置区，不占部署槽、不挂选槽待选');
  }
  {
    // 墓地 / 牌库已有同名仍生成新牌，且不动牌库与墓地
    const g = fresh();
    g.me('P1').hand = [];
    g.me('P1').grave = ['t_noesis_recall'];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1'];
    recall(g, 't_noesis_recall');
    ok(g.me('P1').field.filter(Boolean).length === 1 && g.me('P1').grave.length === 1 && g.me('P1').deck.length === 2,
      '墓地与牌库已有同名时仍直接生成新牌，不从牌库/墓地取牌');
  }
}
console.log('— noesis-05：遥进入墓地时拿 1 张人偶 —');
{
  const { ok, fresh, put } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  const countIn = (list, cid) => list.filter((x) => cidOf(x) === cid).length;
  {
    // 场上阵亡：阵亡进阵亡区触发一次，只加 1 张人偶
    const g = fresh();
    const yao = put(g, 'P1', 'x_noesis_1', 0);
    ok(countIn(g.me('P1').hand, 'x_noesis_6') === 0, '遥阵亡前手牌没有人偶');
    g.damageUnit(yao, 50);
    ok(yao.dead && countIn(g.me('P1').grave, 'x_noesis_1') === 1, '遥被致命伤害后阵亡进阵亡区');
    ok(countIn(g.me('P1').hand, 'x_noesis_6') === 1, '场上阵亡触发 1 次，只加 1 张人偶，实际 ' + countIn(g.me('P1').hand, 'x_noesis_6'));
  }
  {
    // 从手牌被效果加入墓地：同样触发且只 +1 张人偶
    const g2 = fresh({ interactive: true });
    g2.me('P1').hand = [{ cid: 'x_noesis_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g2.handToGraveAny('P1', { max: 1, reason: '测试：遥进墓地' });
    const sub = g2.action('P1', { type: 'handToGravePick', cards: [0] });
    ok(sub.ok && countIn(g2.me('P1').grave, 'x_noesis_1') === 1, '手牌中的遥被效果加入墓地：' + (sub.error || ''));
    ok(countIn(g2.me('P1').hand, 'x_noesis_6') === 1 && countIn(g2.me('P1').hand, 'u_yan_1') === 1,
      '手牌进墓地触发 1 次，只加 1 张人偶，其它手牌不动');
  }
  {
    // 多张遥同时进墓地：逐张各自触发
    const g3 = fresh({ interactive: true });
    g3.me('P1').hand = [{ cid: 'x_noesis_1', uses: 0 }, { cid: 'x_noesis_1', uses: 0 }];
    g3.handToGraveAny('P1', { max: 2, reason: '测试：两张遥进墓地' });
    const sub3 = g3.action('P1', { type: 'handToGravePick', cards: [0, 1] });
    ok(sub3.ok && countIn(g3.me('P1').grave, 'x_noesis_1') === 2 && countIn(g3.me('P1').hand, 'x_noesis_6') === 2,
      '两张遥同时进墓地各触发 1 次（共 2 张人偶），实际 ' + countIn(g3.me('P1').hand, 'x_noesis_6'));
  }
  {
    // 两张遥在场先后阵亡：各触发 1 次
    const g4 = fresh();
    const yA = put(g4, 'P1', 'x_noesis_1', 0);
    const yB = put(g4, 'P1', 'x_noesis_1', 1);
    g4.damageUnit(yA, 50);
    g4.damageUnit(yB, 50);
    ok(countIn(g4.me('P1').hand, 'x_noesis_6') === 2, '两张遥先后阵亡各自触发，人偶共 2 张');
  }
  {
    // 非凋亡耐久耗尽进弃牌区：不触发
    const g5 = fresh({ interactive: true });
    const y5 = put(g5, 'P1', 'x_noesis_1', 0);
    y5.dur = 1;
    g5.turn = 2; g5.active = 'P1';
    g5.beginTurn();
    ok(countIn(g5.me('P1').discard, 'x_noesis_1') === 1 && countIn(g5.me('P1').hand, 'x_noesis_6') === 0,
      '遥耐久耗尽进弃牌区（不进阵亡区）不触发，人偶仍为 0');
  }
  {
    // 直接进弃牌区 / 被放逐（除外） / 返回手牌：都不触发
    const g6 = fresh({ interactive: true });
    g6.toDiscard('P1', { cid: 'x_noesis_1', uses: 0 }, '测试');
    ok(countIn(g6.me('P1').hand, 'x_noesis_6') === 0, '遥直接进入弃牌区不触发');
    const g7 = fresh({ interactive: true });
    const y7 = put(g7, 'P1', 'x_noesis_1', 0);
    g7.banishUnit(y7);
    ok(countIn(g7.me('P1').hand, 'x_noesis_6') === 0 && countIn(g7.me('P1').exile, 'x_noesis_1') === 1, '遥被放逐（除外）不触发');
    const g8 = fresh({ interactive: true });
    const y8 = put(g8, 'P1', 'x_noesis_1', 0);
    g8.applyEffect('P1', y8, { op: 'bounce', target: 'self' }, {});
    ok(countIn(g8.me('P1').hand, 'x_noesis_6') === 0 && countIn(g8.me('P1').hand, 'x_noesis_1') === 1, '遥返回手牌不触发');
  }
}
console.log('— noesis-06：时雨受伤时相邻 +10/+10 并修复 —');
{
  const { ok, fresh, put } = t;
  {
    // 左右相邻己方单位各 +10/+10 且修复回满；时雨自身与装置区不受影响
    const g = fresh({ interactive: true });
    const l = put(g, 'P1', 'u_yan_1', 0, 100);
    const shi = put(g, 'P1', 'x_noesis_3', 1);
    const r = put(g, 'P1', 'u_yan_1', 2, 100);
    const dev = g.makeUnit('x_noesis_6', 'P1');
    g.me('P1').devices.push(dev);
    g.recalcAll();
    l.dmg = 30; g.recalcAll();
    const lAtk0 = l.atk, lHpMax0 = l.hpMax, lHp0 = l.hp;
    const rAtk0 = r.atk, rHpMax0 = r.hpMax;
    const sAtk0 = shi.atk, sHpMax0 = shi.hpMax;
    const devAtk0 = dev.atk, devHpMax0 = dev.hpMax;
    g.damageUnit(shi, 20);
    ok(l.atk === lAtk0 + 10 && l.hpMax === lHpMax0 + 10, '左邻 +10/+10（面板立即重算），实际 ' + (l.atk - lAtk0) + '/' + (l.hpMax - lHpMax0));
    ok(l.hp === l.hpMax && l.hp > lHp0, '受伤的左邻被修复回满，并按新的血量上限回满');
    ok(r.atk === rAtk0 + 10 && r.hpMax === rHpMax0 + 10 && r.hp === r.hpMax, '右邻同样 +10/+10 并修复（原本满血也吃到加成）');
    ok(shi.atk === sAtk0 && shi.hpMax === sHpMax0, '时雨自身不吃自己的加成');
    ok(dev.atk === devAtk0 && dev.hpMax === devHpMax0 && dev.dmg === 0, '装置区不算相邻，不受影响');
  }
  {
    // 空槽隔开：不跨槽
    const gGap = fresh({ interactive: true });
    const far = put(gGap, 'P1', 'u_yan_1', 0);
    const shiGap = put(gGap, 'P1', 'x_noesis_3', 2);
    gGap.recalcAll();
    gGap.damageUnit(shiGap, 10);
    ok(far.atkMod === 0 && far.hpMod === 0 && far.dmg === 0, '中间隔着空槽的单位不算相邻，不吃加成也不被修复');
  }
  {
    // 格挡 / 0 伤害：不算实际受伤，不触发
    const gB = fresh({ interactive: true });
    const nbB = put(gB, 'P1', 'u_yan_1', 0);
    const shiB = put(gB, 'P1', 'x_noesis_3', 1);
    gB.recalcAll();
    shiB.blockGranted = true;
    gB.damageUnit(shiB, 20);
    ok(nbB.atkMod === 0 && nbB.hpMod === 0 && shiB.hp === shiB.hpMax, '格挡把伤害抵消为 0 时不触发受伤效果');
    const gZ = fresh({ interactive: true });
    const nbZ = put(gZ, 'P1', 'u_yan_1', 0);
    const shiZ = put(gZ, 'P1', 'x_noesis_3', 1);
    gZ.recalcAll();
    gZ.damageUnit(shiZ, 0);
    ok(nbZ.atkMod === 0 && nbZ.hpMod === 0 && nbZ.dmg === 0, '0 点伤害不算实际受伤，不触发');
  }
  {
    // 致命伤：阵亡结算前先触发，时雨随后阵亡，邻居仍生效
    const gL = fresh({ interactive: true });
    const nbL = put(gL, 'P1', 'u_yan_1', 0);
    const shiL = put(gL, 'P1', 'x_noesis_3', 1);
    gL.recalcAll();
    gL.damageUnit(shiL, 999);
    ok(shiL.dead && gL.me('P1').field[1] === null, '致命伤害下时雨阵亡离场');
    ok(nbL.atkMod === 10 && nbL.hpMod === 10, '致命伤在阵亡结算前触发受伤效果，邻居照样 +10/+10');
  }
  {
    // 多次受伤：每次伤害事件各触发一次，加成可叠加且重算后保留
    const gS = fresh({ interactive: true });
    const nbS = put(gS, 'P1', 'u_yan_1', 0);
    const shiS = put(gS, 'P1', 'x_noesis_3', 1);
    gS.recalcAll();
    const atkS0 = nbS.atk;
    gS.damageUnit(shiS, 10);
    gS.damageUnit(shiS, 10);
    ok(nbS.atk === atkS0 + 20 && nbS.hpMod === 20, '两次伤害事件各触发一次，加成叠加为 +20/+20');
    gS.recalcAll();
    ok(nbS.atk === atkS0 + 20, '加成记在单位身上，光环重算后仍保留到离场');
  }
  {
    // 敌方单位造成的伤害：仍按时雨自身所在槽找相邻（不是按伤害来源）
    const gA = fresh({ interactive: true });
    const nbA = put(gA, 'P1', 'u_yan_1', 0);
    const shiA = put(gA, 'P1', 'x_noesis_3', 1);
    const atkA = put(gA, 'P2', 'u_yan_1', 0);
    gA.recalcAll();
    gA.damageUnit(shiA, 10, { source: atkA });
    ok(nbA.atkMod === 10 && nbA.hpMod === 10, '敌方来源的伤害同样按时雨所在槽的相邻己方单位结算');
  }
}
console.log(`\n✅ 实验卡组机制测试全部通过（${t.pass} 条断言）`);
