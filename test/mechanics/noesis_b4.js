'use strict';
/**
 * NOeSIS 批次 B4 断言（自 test/mechanics/noesis.js 拆出，避免单文件超过 500 行上限）：
 *   noesis-11 鹰白千夜：部署时手选数张入墓、每张手选双方 1 张单位/装置耐久 -1；阵亡完整召回鹰白一夜
 *   noesis-12 鹰白一夜：回合结束双方各手选 3 张入墓、得 6 人偶；亡计除外墓地 25 张召回千夜
 *   noesis-13 红皮书：失去 2 生命，拿 2+2×此前次数 张人偶，耐久 7（第 7 次后除外）
 *   noesis-14 屠杀：手选任意张入墓，每张全场单位/装置 30；每阵亡 1 张生命 +1、拿 2 人偶
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  const countIn = (list, cid) => list.filter((x) => cidOf(x) === cid).length;

  // 测试用卡：装置（与 noesis.js 里的同名测试卡定义一致，本文件自足）、遗言装置与新入场装置
  DB.cards.t_noesis_dev = { id: 't_noesis_dev', name: '测试装置-共享', type: 'unit', level: 1, atk: 0, hp: 50, dur: 2, kw: { device: true }, text: '' };
  DB.cards.t_noesis_newdev = { id: 't_noesis_newdev', name: '测试新装置', type: 'unit', level: 1, atk: 0, hp: 20, kw: { device: true }, text: '' };
  DB.cards.t_noesis_bearer = {
    id: 't_noesis_bearer', name: '测试遗言装置', type: 'unit', level: 1, atk: 0, hp: 20, kw: { device: true }, text: '',
    effects: { onDie: [{ op: 'deployToken', cid: 't_noesis_newdev' }] }
  };

  console.log('— noesis-11：鹰白千夜（部署手选数张入墓、每张场上 1 张耐久 -1；阵亡完整召回鹰白一夜）—');
  {
    // 选 0 张（空手）：不挂起待选，千夜直接入场
    const g0 = fresh({ interactive: true });
    g0.me('P1').hand = [];
    g0.beginDeploy('P1', g0.makeUnit('x_noesis_5', 'P1'), { slot: 0, device: false, ascend: false, log: '' });
    ok(!!g0.me('P1').field[0] && g0.me('P1').field[0].cardId === 'x_noesis_5' && g0.me('P1').pending.length === 0,
      '选 0 张（空手）时不挂起任何待选，千夜直接入场');
  }
  {
    // 选 2 张：逐次挂起 noesis-02 fieldPick，可选双方单位/装置、可重复同目标，选完千夜才入场
    const g = fresh({ interactive: true });
    const ally = put(g, 'P1', 'u_yan_1', 0, 100);
    const foeU = put(g, 'P2', 'u_yan_2', 0, 100);
    const dev = g.makeUnit('t_noesis_dev', 'P2');
    g.me('P2').devices.push(dev);
    g.recalcAll();
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g.beginDeploy('P1', g.makeUnit('x_noesis_5', 'P1'), { slot: 1, device: false, ascend: false, log: '' });
    const hit = g.me('P1').pending[0];
    ok(!!hit && hit.kind === 'handToGravePick' && hit.any === true && hit.max === 3, '部署时挂起任意张手牌入墓（noesis-01）');
    ok(g.me('P1').field.filter(Boolean).length === 1, '选牌挂起期间千夜还没入场');
    ok(g.action('P1', { type: 'handToGravePick', cards: [0, 1] }).ok, '选 2 张入墓应成功');
    const fp1 = g.me('P1').pending[0];
    ok(!!fp1 && fp1.kind === 'fieldPick' && fp1.side === 'any' && fp1.devices === true && fp1.skip === true,
      '入墓 2 张后挂起第 1 次 fieldPick（side=any、含装置、可跳过）');
    const cands = g.fieldPickTargets('P1', fp1).map((u) => String(u.uid));
    ok(cands.indexOf(String(ally.uid)) >= 0 && cands.indexOf(String(foeU.uid)) >= 0 && cands.indexOf(String(dev.uid)) >= 0,
      '候选含双方场上单位与装置（千夜不在场不算候选），实际 ' + cands.length + ' 个');
    ok(g.action('P1', { type: 'fieldPick', uid: foeU.uid }).ok, '第 1 次选敌方单位应成功');
    ok(foeU.dur === 2, '所选目标耐久 -1，实际 ' + foeU.dur);
    const fp2 = g.me('P1').pending[0];
    ok(!!fp2 && fp2.kind === 'fieldPick' && g.me('P1').field.filter(Boolean).length === 1,
      '第 1 次选完再挂起第 2 次选择，此时千夜仍未入场');
    ok(g.action('P1', { type: 'fieldPick', uid: foeU.uid }).ok, '第 2 次仍可选同一张（每轮重算候选）');
    ok(foeU.dur === 1, '同一张目标再次耐久 -1，实际 ' + foeU.dur);
    ok(ally.dur === 3 && dev.dur === 2, '没被选中的己方单位与装置耐久不变');
    ok(g.me('P1').pending.length === 0 && !!g.me('P1').field[1] && g.me('P1').field[1].cardId === 'x_noesis_5',
      '两次选择都选完后千夜才入场');
  }
  {
    // 每轮都可跳过；跳过也继续剩余次数的选择
    const g = fresh({ interactive: true });
    const tgt = put(g, 'P1', 'u_yan_1', 0, 100);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    g.beginDeploy('P1', g.makeUnit('x_noesis_5', 'P1'), { slot: 1, device: false, ascend: false, log: '' });
    g.action('P1', { type: 'handToGravePick', cards: [0, 1] });
    ok(g.action('P1', { type: 'fieldPick', skip: true }).ok && tgt.dur === 3, '跳过这一次不改任何目标耐久');
    ok(!!g.me('P1').pending[0] && g.me('P1').pending[0].kind === 'fieldPick', '跳过后仍挂起剩余次数的选择');
    ok(g.action('P1', { type: 'fieldPick', skip: true }).ok && g.me('P1').pending.length === 0 && tgt.dur === 3,
      '剩余次数都跳过后待选清空、目标耐久不变');
    ok(!!g.me('P1').field[1] && g.me('P1').field[1].cardId === 'x_noesis_5', '全部跳过也照常入场');
  }
  {
    // 耐久致死：普通单位进弃牌区、凋亡单位阵亡进阵亡区、装置按装置规则阵亡进阵亡区
    const g = fresh({ interactive: true });
    const plain = put(g, 'P2', 'u_yan_1', 0, 100); plain.dur = 1;
    const witherU = put(g, 'P2', 'x_noesis_8', 1); witherU.dur = 1;
    const dev = g.makeUnit('t_noesis_dev', 'P2'); dev.dur = 1; g.me('P2').devices.push(dev);
    g.recalcAll();
    const once = (uid) => {
      g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
      g.beginDeploy('P1', g.makeUnit('x_noesis_5', 'P1'), { slot: 0, device: false, ascend: false, log: '' });
      g.action('P1', { type: 'handToGravePick', cards: [0] });
      return g.action('P1', { type: 'fieldPick', uid });
    };
    ok(once(plain.uid).ok, '选普通单位耐久 -1 应成功');
    ok(countIn(g.me('P2').discard, 'u_yan_1') === 1 && countIn(g.me('P2').grave, 'u_yan_1') === 0,
      '耐久降到 0 的普通单位按普通规则进弃牌区（不算阵亡）');
    ok(once(witherU.uid).ok, '选凋亡单位耐久 -1 应成功');
    ok(countIn(g.me('P2').grave, 'x_noesis_8') === 1 && countIn(g.me('P2').discard, 'x_noesis_8') === 0,
      '凋亡单位耐久耗尽阵亡进阵亡区');
    ok(once(dev.uid).ok, '选装置耐久 -1 应成功');
    ok(g.me('P2').devices.length === 0 && countIn(g.me('P2').grave, 't_noesis_dev') === 1,
      '装置耐久耗尽按装置规则离场（移出装置区并进阵亡区）');
  }
  {
    // 阵亡时完整召回鹰白一夜：有空槽立即部署并重算；无空槽只留手牌；手牌进墓不触发
    const g = fresh();
    g.me('P1').hand = [];
    const k = put(g, 'P1', 'x_noesis_5', 0);
    g.damageUnit(k, 999);
    ok(k.dead && countIn(g.me('P1').grave, 'x_noesis_5') === 1, '千夜阵亡进阵亡区');
    const rec = g.me('P1').field[0];
    ok(!!rec && rec.cardId === 'x_noesis_8' && rec.level === 5 && countIn(g.me('P1').hand, 'x_noesis_8') === 0,
      '有部署槽时阵亡召回直接生成鹰白一夜入场（落在离场空出的槽并重算）');
    ok(rec.atk === 90 && rec.hpMax === 90, '召回走完整入场流程（面板按卡面重算），实际 ' + rec.atk + '/' + rec.hpMax);

    const gNo = fresh({ interactive: true });
    for (let i = 0; i < gNo.cfg.fieldSlots; i++) put(gNo, 'P1', 'u_yan_1', i);
    gNo.fireCard('P1', 'x_noesis_5', 'onDie');
    ok(countIn(gNo.me('P1').hand, 'x_noesis_8') === 1 && gNo.me('P1').pending.length === 0
      && gNo.me('P1').field.filter((x) => x && x.cardId === 'x_noesis_8').length === 0,
      '没有空部署槽时阵亡召回只把鹰白一夜加入手牌（不挂起、不替换场上单位）');

    const gHand = fresh({ interactive: true });
    gHand.me('P1').hand = [{ cid: 'x_noesis_5', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    gHand.handToGraveAny('P1', { max: 1, reason: '测试：千夜从手牌进墓' });
    ok(gHand.action('P1', { type: 'handToGravePick', cards: [0] }).ok && countIn(gHand.me('P1').grave, 'x_noesis_5') === 1,
      '手牌中的千夜被效果加入墓地');
    ok(countIn(gHand.me('P1').hand, 'x_noesis_8') === 0 && gHand.me('P1').field.filter(Boolean).length === 0,
      '手牌进墓只触发进墓时，不触发阵亡时（不生成鹰白一夜）');
  }

  console.log('— noesis-12：鹰白一夜（回合结束双方各手选 3 张入墓、得 6 人偶；亡计除外 25 张召回千夜）—');
  {
    // 真人：拥有者先、对方后各手选 3 张入墓（触发 onGrave），选完拥有者拿 6 张人偶，不额外抽牌
    const g = fresh({ interactive: true });
    put(g, 'P1', 'x_noesis_8', 0);
    g.me('P1').ap = 0;
    const hand3 = () => [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g.me('P1').hand = hand3().concat([{ cid: 'u_yan_4', uses: 0 }, { cid: 'u_yan_5', uses: 0 }]);
    g.me('P2').hand = hand3().concat([{ cid: 'u_yan_4', uses: 0 }]);
    const deck0 = g.me('P1').deck.length;
    const graves = [];
    const origFireCard = g.fireCard.bind(g);
    g.fireCard = (pid, cid, hook, ctx) => { if (hook === 'onGrave') graves.push(cidOf(cid)); return origFireCard(pid, cid, hook, ctx); };
    ok(g.action('P1', { type: 'endTurn' }).ok, '鹰白一夜：结束回合应成功');
    const pd = g.me('P1').pending[0];
    ok(!!pd && pd.kind === 'handToGravePick' && pd.exact === true && pd.max === 3, '先挂起拥有者手选 3 张手牌（必须选满）');
    ok(g.active === 'P1' && g.me('P1').deck.length === deck0, '挂起期间不换人、不抽牌');
    ok(!g.action('P1', { type: 'handToGravePick', cards: [0, 1] }).ok, '不足 3 张应被拒绝');
    ok(g.action('P1', { type: 'handToGravePick', cards: [0, 1, 2] }).ok, 'P1 选 3 张应成功');
    ok(g.me('P1').grave.length === 3 && graves.length === 3, 'P1 所选 3 张进阵亡区并各触发 1 次 onGrave');
    const pf = g.me('P2').pending[0];
    ok(!!pf && pf.exact === true && pf.max === 3 && countIn(g.me('P1').hand, 'x_noesis_6') === 0,
      'P1 选完再挂起对方手选 3 张，此时还没发人偶');
    ok(!g.action('P2', { type: 'handToGravePick', cards: [0, 1, 2, 3] }).ok, '超过 3 张应被拒绝');
    ok(g.action('P2', { type: 'handToGravePick', cards: [0, 1, 2] }).ok, 'P2 选 3 张应成功');
    ok(g.me('P2').grave.length === 3 && graves.length === 6, 'P2 所选 3 张进阵亡区并各触发 1 次 onGrave');
    ok(countIn(g.me('P1').hand, 'x_noesis_6') === 6, '双方选完拥有者拿 6 张人偶，实际 ' + countIn(g.me('P1').hand, 'x_noesis_6'));
    ok(g.me('P1').deck.length === deck0, '由羽/一夜的回合末选牌不抽牌（拥有者牌库未动）');
    ok(g.active === 'P2', '全部选完才换对方回合');
  }
  {
    // 非交互：空手跳过、不足 3 张弃光、多张一夜各触发
    const gE = fresh();
    put(gE, 'P1', 'x_noesis_8', 0);
    gE.me('P1').ap = 0;
    gE.me('P1').hand = [];
    gE.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    gE.action('P1', { type: 'endTurn' });
    ok(gE.me('P1').grave.length === 0 && countIn(gE.me('P1').hand, 'x_noesis_6') === 6, '空手跳过弃牌，仍拿 6 张人偶');
    ok(countIn(gE.me('P2').grave, 'u_yan_1') === 1, '对方只有 1 张手牌时弃光');

    const gS = fresh();
    put(gS, 'P1', 'x_noesis_8', 0);
    gS.me('P1').ap = 0;
    gS.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    gS.me('P2').hand = [{ cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_4', uses: 0 }];
    gS.action('P1', { type: 'endTurn' });
    ok(gS.me('P1').grave.length === 2 && gS.me('P2').grave.length === 2 && countIn(gS.me('P1').hand, 'x_noesis_6') === 6,
      '双方各只有 2 张手牌时全部弃光（不足 3 张），仍拿 6 张人偶');

    const gM = fresh();
    put(gM, 'P1', 'x_noesis_8', 0);
    put(gM, 'P1', 'x_noesis_8', 1);
    gM.me('P1').ap = 0;
    const five = () => [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_4', uses: 0 }, { cid: 'u_yan_5', uses: 0 }];
    gM.me('P1').hand = five();
    gM.me('P2').hand = five();
    gM.action('P1', { type: 'endTurn' });
    // 第二次触发时可能把第一批人偶弃进墓（人偶进墓还会再抽牌），所以按「手牌 + 阵亡区里的人偶总数」统计
    const dolls = countIn(gM.me('P1').hand, 'x_noesis_6') + countIn(gM.me('P1').grave, 'x_noesis_6');
    ok(dolls === 12, '两张鹰白一夜各触发 1 次：共生成 12 张人偶，实际 ' + dolls);
  }
  {
    // 亡计：该牌先离墓不计入 25 张；其余墓地 24 张拒绝且不消耗；其余 25 张时从墓顶除外 25 张并完整召回千夜
    const g = fresh();
    g.me('P1').hand = [];
    g.me('P1').grave = new Array(24).fill('u_yan_1').concat(['x_noesis_8']);
    const bad = g.action('P1', { type: 'deathrattle', grave: 24 });
    ok(!bad.ok, '其余墓地只有 24 张时应拒绝发动亡计：' + (bad.error || '通过'));
    ok(countIn(g.me('P1').grave, 'x_noesis_8') === 1 && g.me('P1').exile.length === 0 && (g.me('P1').deathrattleCount || 0) === 0,
      '被拒绝时不消耗：一夜留在阵亡区、不除外、亡计次数不变');

    const g2 = fresh();
    g2.me('P1').hand = [];
    g2.me('P1').grave = ['u_yan_5'].concat(new Array(25).fill('u_yan_1')).concat(['x_noesis_8']);
    const good = g2.action('P1', { type: 'deathrattle', grave: 26 });
    ok(good.ok, '其余墓地 25 张时应可发动亡计：' + (good.error || ''));
    ok(g2.me('P1').exile.length === 26 && countIn(g2.me('P1').exile, 'x_noesis_8') === 1,
      '从墓顶除外 25 张，一夜结算后自身除外（共 26 张在除外区），实际 ' + g2.me('P1').exile.length);
    ok(g2.me('P1').grave.length === 1 && cidOf(g2.me('P1').grave[0]) === 'u_yan_5', '除外的是墓顶 25 张，墓底 1 张留下');
    ok(!!g2.me('P1').field[0] && g2.me('P1').field[0].cardId === 'x_noesis_5' && countIn(g2.me('P1').hand, 'x_noesis_5') === 0,
      '生成鹰白千夜走完整召回（非交互下自动落位入场，不留在手牌）');
  }

  console.log('— noesis-13：红皮书（失去 2 生命，拿 2+2×此前次数 张人偶，耐久 7）—');
  {
    ok(DB.cards.x_noesis_c1.usesBeforeExile === 7, '红皮书写了 usesBeforeExile: 7（配合 noesis-03：第 7 次后除外）');
    const g = fresh({ interactive: true });
    g.me('P1').life = 100;
    g.me('P1').ap = 20;
    put(g, 'P1', 'u_yan_1', 0, 100);
    const idxOf = () => g.me('P1').hand.findIndex((h) => h.cid === 'x_noesis_c1');
    g.me('P1').hand = new Array(7).fill(null).map(() => ({ cid: 'x_noesis_c1', uses: 0 }));
    const life0 = g.me('P1').life;
    const lost = [];
    const origFire = g.fire.bind(g);
    g.fire = (u, hook, ctx) => { if (hook === 'onLoseLife') lost.push(u && u.uid); return origFire(u, hook, ctx); };
    const gains = [];
    for (let k = 1; k <= 7; k++) {
      const before = countIn(g.me('P1').hand, 'x_noesis_6');
      const r = g.action('P1', { type: 'command', hand: idxOf() });
      ok(r.ok, `第 ${k} 次使用红皮书应成功：` + (r.error || ''));
      gains.push(countIn(g.me('P1').hand, 'x_noesis_6') - before);
      ok(g.me('P1').life === life0 - 2 * k, `第 ${k} 次使用失去 2 点生命，实际剩余 ` + g.me('P1').life);
      if (k < 7) {
        ok(countIn(g.me('P1').discard, 'x_noesis_c1') === k && countIn(g.me('P1').exile, 'x_noesis_c1') === 0,
          `第 ${k} 次使用后进弃牌区（耐久 7 还没到上限）`);
      }
    }
    ok(gains.join(',') === '2,4,6,8,10,12,14', '每次拿 2+2×此前次数 张人偶（读本次之前的次数），实际 ' + gains.join(','));
    ok(countIn(g.me('P1').exile, 'x_noesis_c1') === 1 && countIn(g.me('P1').discard, 'x_noesis_c1') === 6,
      '第 7 次结算后进除外区，前 6 次在弃牌区');
    ok(lost.length === 7, '每次失去生命都走 damagePlayer（7 次各触发 1 次失去生命类效果），实际 ' + lost.length);
    ok(g.me('P1').commandUses.x_noesis_c1 === 7, '累计使用次数记在施放者身上');
  }
  {
    // 洗回牌库后次数延续；生命 ≤0 正常判负
    const g = fresh({ interactive: true });
    g.me('P1').life = 100;
    g.me('P1').ap = 10;
    g.me('P1').hand = [{ cid: 'x_noesis_c1', uses: 0 }, { cid: 'x_noesis_c1', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '第 1 次使用红皮书应成功');
    const di = g.me('P1').discard.findIndex((x) => cidOf(x) === 'x_noesis_c1');
    g.me('P1').deck.push(g.me('P1').discard.splice(di, 1)[0]);
    const dollB = countIn(g.me('P1').hand, 'x_noesis_6');
    ok(g.action('P1', { type: 'command', hand: g.me('P1').hand.findIndex((h) => h.cid === 'x_noesis_c1') }).ok,
      '洗回牌库后第 2 次使用应成功');
    ok(countIn(g.me('P1').hand, 'x_noesis_6') - dollB === 4 && g.me('P1').commandUses.x_noesis_c1 === 2,
      '洗回牌库后次数延续：第 2 次按累计的 1 次读，拿 4 张人偶');

    const gL = fresh({ interactive: true });
    gL.me('P1').life = 2;
    gL.me('P1').ap = 5;
    gL.me('P1').hand = [{ cid: 'x_noesis_c1', uses: 0 }];
    const rl = gL.action('P1', { type: 'command', hand: 0 });
    ok(rl.ok && gL.me('P1').life === 0 && gL.phase === 'over' && gL.winner === 'P2',
      '失去 2 点生命后归零正常判负（走 damagePlayer 与胜负检查）');
  }

  console.log('— noesis-14：屠杀（手选任意张入墓，每张全场单位/装置 30；每阵亡 1 张生命 +1、拿 2 人偶）—');
  {
    // K=2：双方全场单位/装置（含装置、跳过敌方指令免疫）各受两次 30，来源为施放者
    const g = fresh({ interactive: true });
    g.me('P1').ap = 5;
    const surv = put(g, 'P1', 'u_yan_1', 0, 100);
    const ownDie = put(g, 'P1', 'u_yan_1', 1, 25);   // 血上限 45：第 1 波后剩 15，第 2 波阵亡
    const foeDie = put(g, 'P2', 'u_yan_1', 0, 30);   // 血上限 55：第 1 波后剩 25，第 2 波阵亡
    const dev = g.makeUnit('t_noesis_dev', 'P2');
    g.me('P2').devices.push(dev);
    const imm = put(g, 'P2', 'u_op_5', 1, 100);
    g.recalcAll();
    const sources = [];
    const origDmg = g.damageUnit.bind(g);
    g.damageUnit = (u, amount, o) => {
      if (amount === 30) sources.push(o && o.source && o.source.owner);
      return origDmg(u, amount, o);
    };
    const life0 = g.me('P1').life;
    g.me('P1').hand = [{ cid: 'x_noesis_c2', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '施放屠杀应成功');
    const hp = g.me('P1').pending[0];
    ok(!!hp && hp.kind === 'handToGravePick' && hp.any === true && hp.max === 2, '屠杀挂起手选任意张手牌入墓（noesis-01）');
    ok(g.action('P1', { type: 'handToGravePick', cards: [0, 1] }).ok, '选 2 张入墓应成功（K=2）');
    ok(countIn(g.me('P1').grave, 'u_yan_2') === 1 && countIn(g.me('P1').grave, 'u_yan_3') === 1, '所选 2 张进阵亡区');
    ok(surv.dmg === 60, '存活单位每波受一次 30，共 60，实际 ' + surv.dmg);
    ok(ownDie.dead && foeDie.dead && dev.dead, '第 2 波后己方 1 张、敌方 1 张与 1 台装置阵亡');
    ok(sources.length === 8 && sources.every((o) => o === 'P1'),
      '2 波 × 每波 4 张可作用目标（跳过敌方免疫）各 1 次独立 30 伤害，来源都是施放者，实际 ' + sources.length);
    ok(imm.dmg === 0 && !imm.dead, '敌方免疫指令的单位被跳过（不受伤）');
    ok(g.me('P1').life === life0 + 3, '3 张阵亡 → 施放者生命 +3，实际 +' + (g.me('P1').life - life0));
    ok(countIn(g.me('P1').hand, 'x_noesis_6') === 6, '3 张阵亡 → 手牌 +6 张人偶，实际 ' + countIn(g.me('P1').hand, 'x_noesis_6'));
  }
  {
    // K=0 无事发生；K>0 但无人阵亡（m=0）不加生命与人偶
    const g0 = fresh({ interactive: true });
    g0.me('P1').ap = 5;
    const a0 = put(g0, 'P1', 'u_yan_1', 0, 100);
    const b0 = put(g0, 'P2', 'u_yan_1', 0, 100);
    g0.me('P1').hand = [{ cid: 'x_noesis_c2', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    ok(g0.action('P1', { type: 'command', hand: 0 }).ok, '施放屠杀应成功');
    const life00 = g0.me('P1').life;
    ok(g0.action('P1', { type: 'handToGravePick', cards: [] }).ok, '选 0 张入墓应成功');
    ok(a0.dmg === 0 && b0.dmg === 0 && g0.me('P1').life === life00 && countIn(g0.me('P1').hand, 'x_noesis_6') === 0,
      'K=0 无事发生：不造成伤害、不加生命、不拿人偶');

    const gN = fresh({ interactive: true });
    gN.me('P1').ap = 5;
    const t1 = put(gN, 'P1', 'u_yan_1', 0, 200);
    const t2 = put(gN, 'P2', 'u_yan_1', 0, 200);
    gN.me('P1').hand = [{ cid: 'x_noesis_c2', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    ok(gN.action('P1', { type: 'command', hand: 0 }).ok, '施放屠杀应成功');
    const lifeN = gN.me('P1').life;
    ok(gN.action('P1', { type: 'handToGravePick', cards: [0] }).ok, '选 1 张入墓应成功（K=1）');
    ok(t1.dmg === 30 && t2.dmg === 30, 'K=1 时双方各受一次 30');
    ok(gN.me('P1').life === lifeN && countIn(gN.me('P1').hand, 'x_noesis_6') === 0, 'm=0 时不加生命、不拿人偶');
  }
  {
    // 新入场又被下一波打死也计入阵亡张数（重复阵亡计多次）
    const g = fresh({ interactive: true });
    g.me('P1').ap = 5;
    const bearer = g.makeUnit('t_noesis_bearer', 'P2');
    g.me('P2').devices.push(bearer);
    g.recalcAll();
    const life0 = g.me('P1').life;
    g.me('P1').hand = [{ cid: 'x_noesis_c2', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '施放屠杀应成功');
    ok(g.action('P1', { type: 'handToGravePick', cards: [0, 1] }).ok, '选 2 张入墓应成功（K=2）');
    ok(bearer.dead && countIn(g.me('P2').grave, 't_noesis_newdev') === 1 && g.me('P2').devices.length === 0,
      '第 1 波打死的遗言装置带来 1 台新装置入场，第 2 波又把这台新装置打死');
    ok(g.me('P1').life === life0 + 2 && countIn(g.me('P1').hand, 'x_noesis_6') === 4,
      '两波各计 1 张阵亡（共 2）：生命 +2、手牌 +4 张人偶，实际 +' + (g.me('P1').life - life0)
      + '/' + countIn(g.me('P1').hand, 'x_noesis_6'));
  }
};
