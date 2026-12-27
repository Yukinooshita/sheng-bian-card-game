'use strict';

/** keion-review / B1：keion-01 强制结束回合与 onTurnForcedEnd 钩子；keion-02 含装置计数与压制目标 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const { Game } = require('../../engine/engine');

  // 装置：直接放入装置区并重算（与测试夹具摆场一致）
  const device = (g, pid, cid) => {
    const d = g.makeUnit(cid, pid);
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };

  // 临时给某张卡挂测试钩子（合成 effects），块结束恢复卡面，不依赖 wiring/keion.js
  const withHooks = (cid, extra, fn) => {
    const def = DB.cards[cid];
    const old = def.effects;
    def.effects = Object.assign({}, old || {}, extra);
    try { return fn(); } finally {
      if (old === undefined) delete def.effects; else def.effects = old;
    }
  };

  console.log('— keion-01：强制结束回合与 onTurnForcedEnd 钩子 —');

  // 自然结束不触发 onTurnForcedEnd，onTurnEnd 语义不变
  {
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);            // 紬：wiring 的 onTurnEnd 抽 1
    withHooks('x_keion_4', { onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'self' }] }, () => {
      const atk0 = a.atk;
      g.me('P1').ap = 0;                               // 排除未用 AP 抽牌干扰
      const h0 = g.me('P1').hand.length;
      const r = g.action('P1', { type: 'endTurn' });
      ok(r.ok, '自然结束回合应成功：' + (r.error || ''));
      ok(a.atk === atk0, '自然结束不触发 onTurnForcedEnd（攻击不变，实际 +' + (a.atk - atk0) + '）');
      ok(g.me('P1').hand.length === h0 + 1, '自然结束仍触发 onTurnEnd（紬抽 1）');
      ok(g.active === 'P2' && g.turn === 2, '自然结束正常换人并推进回合');
    });
  }

  // 强制结束：全部 onTurnForcedEnd 先于 onTurnEnd / 未用AP抽牌 / 临时加成倒数 / 换人
  {
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);            // 紬 atk30：强制时给己方全体 +30
    const b = put(g, 'P1', 'x_keion_8', 1);            // 忧 atk50：强制时自身 +20/+20（后续触发）
    const foeU = put(g, 'P2', 'x_keion_6', 0);         // 秋山澪 atk50：检验压制先后
    const foe2 = put(g, 'P2', 'x_keion_1', 1);         // 小佐和 atk20：对方钩子不应触发
    const aBase = a.atk, bBase = b.atk;
    g.buffTempOn(b, 10, 10, 1);                        // 忧的 1 回合临时 +10/+10
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'allAllies' }],
      onTurnEnd: [{ op: 'suppressLowerAtk' }]
    }, () => withHooks('x_keion_8', {
      onTurnForcedEnd: [{ op: 'buff', atk: 20, hp: 20, target: 'self' }],
      onTurnEnd: []
    }, () => withHooks('x_keion_1', {
      onTurnForcedEnd: [{ op: 'buff', atk: 100, hp: 0, target: 'self' }]
    }, () => {
      g.me('P1').ap = 2;
      const h0 = g.me('P1').hand.length;
      const r = g.forcedEndTurn('P1');
      ok(r === 'done', '强制结束入口应完成本次强制结束，实际 ' + r);
      ok(a.atk === aBase + 30 && b.atk === bBase + 30 + 20, 'onTurnForcedEnd 按己方单位顺序全部触发（紬 allAllies +30、忧再 self +20）');
      ok(foeU.suppress === 1, 'onTurnEnd 在 onTurnForcedEnd 之后：紬先 +30（atk60）才压到同攻 50 的敌单位');
      ok(b.atk === bBase + 50 && !(b.tempBuffs || []).length, '临时 +10 在收尾倒数到期（否则忧会是 +60：50+临时10+allAllies30+self20），实际 ' + b.atk);
      ok(foe2.atk === 20, '对方单位的 onTurnForcedEnd 不触发（小佐和仍 atk20）');
      ok(g.me('P1').hand.length === h0 + 2, '未用 AP 2 点在收尾每点抽 1');
      ok(g.active === 'P2' && g.turn === 2 && g.me('P1').ap === 0, '强制结束算回合结束：换人、推进回合并清空行动点');
    })));
  }

  // 装置按 fieldUnits 顺序排在部署槽单位之后触发 onTurnForcedEnd
  {
    const g = fresh();
    put(g, 'P1', 'x_keion_4', 0);                      // 紬 atk30
    const dev = device(g, 'P1', 'x_gqux_11');          // 冰箱装置 lv3 atk40
    const foeU = put(g, 'P2', 'x_keion_6', 0);         // 秋山澪 atk50
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'allAlliesWithDevices' }],
      onTurnEnd: []
    }, () => withHooks('x_gqux_11', {
      onTurnForcedEnd: [{ op: 'suppressLowerAtk' }]
    }, () => {
      g.forcedEndTurn('P1');
      ok(dev.atk === 70, '装置也在 onTurnForcedEnd 队列里并被 +30（40+30），实际 ' + dev.atk);
      ok(foeU.suppress === 1, '装置排在部署槽单位之后触发：装置以 70 攻击压制敌方 50');
    }));
  }

  // 指令 endTurn（茶 / K-ON 的 { op: 'endTurn', endTurn: true }）走强制入口
  {
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'self' }],
      onTurnEnd: []
    }, () => {
      const a0 = a.atk;
      const h = giveHand(g, 'P1', 'x_keion_ct1');      // 茶：己方全体 +10/+10，结束回合（一次性）
      const r = g.action('P1', { type: 'command', hand: h });
      ok(r.ok, '茶应可施放：' + (r.error || ''));
      ok(a.atk === a0 + 10 + 30, '茶的结束回合走强制入口：茶先 +10，再 onTurnForcedEnd +30，实际 +' + (a.atk - a0));
      ok(g.active === 'P2' && g.turn === 2, '茶结束后换人并推进回合');
    });
  }

  // 唯部署后结束回合（kw.endTurnAfterDeploy）走强制入口
  {
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);            // 紬 atk30
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'self' }],
      onTurnEnd: []
    }, () => {
      const a0 = a.atk;
      const wei = g.makeUnit('x_keion_7', 'P1');
      g.beginDeploy('P1', wei, { slot: 1, device: false, ascend: false, log: '' });
      // 唯的 onAfterDeploy：己方 2 张 ≥Ⅲ（紬 + 唯）→ 全体 +20/+20；随后部署后结束回合走强制入口 → 紬钩子 +30
      ok(a.atk === a0 + 20 + 30, '唯部署后结束回合走强制入口：先部署后 +20，再 onTurnForcedEnd +30，实际 +' + (a.atk - a0));
      ok(g.active === 'P2' && g.turn === 2, '唯的部署后结束回合完成收尾并换人');
    });
  }

  // 手选挂起：不换人、选完/跳过后续跑剩余触发；待选态快照/回放一致
  {
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'suppressPick', reason: '紬：选择要压制的单位' }],  // 真人手选挂起
      onTurnEnd: []
    }, () => withHooks('x_keion_8', {
      onTurnForcedEnd: [{ op: 'buff', atk: 20, hp: 20, target: 'self' }],        // 剩余触发
      onTurnEnd: []
    }, () => {
      const g = fresh({ interactive: true });
      put(g, 'P1', 'x_keion_4', 0);                    // 紬：先手选 → 挂起
      const later = put(g, 'P1', 'x_keion_8', 1);      // 忧：剩余触发
      put(g, 'P2', 'x_keion_6', 0);                    // 秋山澪 atk50（压制候选）
      const later0 = later.atk;
      const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_keion_ct1') });
      ok(r.ok, '茶应可施放：' + (r.error || ''));
      ok(g.active === 'P1' && g.turn === 1, '手选挂起不换人（active 仍 P1、回合未推进）');
      const pend = g.me('P1').pending[0];
      ok(g.me('P1').pending.length === 1 && pend && pend.kind === 'suppress', '紬的 onTurnForcedEnd 手选挂起 suppress 待选');
      ok(g.me('P1').forcedEndResume && g.me('P1').forcedEndResume.queue.join(',') === later.uid, '剩余触发队列只留忧的 uid（紬已触发）');
      ok(later.atk === later0 + 10, '挂起时后续触发尚未执行：忧只有茶的 +10（实际 +' + (later.atk - later0) + '）');
      // 待选态快照 / 恢复
      const snapMid = g.snapshot();
      g.restore(snapMid);
      const laterR = g.me('P1').field.find((u) => u && u.uid === later.uid);   // 恢复后是新对象副本，按 uid 重取
      ok(g.active === 'P1' && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'suppress'
        && g.me('P1').forcedEndResume && g.me('P1').forcedEndResume.queue.join(',') === later.uid
        && laterR && laterR.atk === later0 + 10,
        '待选态快照/恢复后：挂起待选、剩余队列与未换人状态都保留');
      // 跳过待选 → 续跑忧的 +20/+20 → 收尾换人
      const sk = g.action('P1', { type: 'suppressPick', skip: true });
      ok(sk.ok, '跳过待选应成功：' + (sk.error || ''));
      ok(g.me('P1').pending.length === 0 && !g.me('P1').forcedEndResume, '跳过待选后清空待选与挂起队列');
      ok(laterR.atk === later0 + 10 + 20, '跳过待选后继续剩余触发：忧 onTurnForcedEnd +20/+20，实际 +' + (laterR.atk - later0));
      ok(g.active === 'P2' && g.turn === 2 && g.me('P1').ap === 0, '全部触发后常规收尾并换人');
      // 回放：同种子新局恢复到挂起态快照，再重演同一动作，最终状态一致（忽略日志条数）
      const rec = g.record();
      const d = (id) => ({ id, name: id, units: [['u_yan_1', 30]], commands: [], desc: '' });
      const x = new Game({ p1: 'A', p2: 'B', deckP1: d('a'), deckP2: d('b'), seed: rec.seed, config: rec.config });
      x.restore(snapMid);
      const last = rec.actions[rec.actions.length - 1];
      const rp = x.action(last.pid, last.action);
      ok(rp.ok, '挂起态快照回放同一动作应成功：' + (rp.error || ''));
      const strip = (s) => { const o = JSON.parse(s); delete o.logs; return JSON.stringify(o); };
      ok(strip(x.snapshot()) === strip(g.snapshot()), '同种子从待选态快照回放：挂起→跳过→续跑→换人最终状态一致');
    }));
  }

  // 强制链内对局结束守卫：onTurnForcedEnd 触发过程中对局结束 → 停剩余钩子、不换人/不推进回合/不给对手抽牌与恢复 AP/不留挂起
  {
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'damagePlayer', target: 'enemyPlayer', value: 99 }],  // 紬：直接击杀对手致胜
      onTurnEnd: []
    }, () => withHooks('x_keion_8', {
      onTurnForcedEnd: [{ op: 'buff', atk: 20, hp: 20, target: 'self' }],          // 忧：剩余钩子（不应再触发）
      onTurnEnd: []
    }, () => {
      const g = fresh();
      const a = put(g, 'P1', 'x_keion_4', 0);
      const b = put(g, 'P1', 'x_keion_8', 1);
      const a0 = a.atk, b0 = b.atk;
      const p2 = g.me('P2');
      p2.ap = 0;
      const h1 = g.me('P1').hand.length, h2 = p2.hand.length;
      const r = g.forcedEndTurn('P1');
      ok(r === 'done' && g.phase === 'over', '链内对局结束：forcedEndTurn 返回 done 且 phase=over');
      ok(g.active === 'P1' && g.turn === 1, '对局结束不换人、不推进回合');
      ok(g.me('P2').hand.length === h2 && g.me('P2').ap === 0, '对手不抽回合开始牌、未恢复 AP');
      ok(g.me('P1').hand.length === h1 && a.atk === a0, '不收尾：未用 AP 不抽牌，onTurnEnd 不执行');
      ok(!g.me('P1').forcedEndResume && g.me('P1').pending.length === 0, '不留下 forcedEndResume / pending 挂起状态');
      ok(b.atk === b0, '对局结束后剩余 onTurnForcedEnd 钩子不再执行（忧未 +20）');
    }));
  }

  console.log('— keion-02：含装置计数与压制目标 —');

  // scaledBuff：己方 ≥Ⅲ 装置计入 n；allAllies 目标语义不变（装置仍不是 buff 目标）
  {
    const g = fresh();
    const m = put(g, 'P1', 'x_keion_6', 0);         // 秋山澪 lv4（excludeSelf 排除自身）
    const low = put(g, 'P1', 'u_yan_1', 1);         // 焰苗 lv1：等级不足不计
    const dev3 = device(g, 'P1', 'x_gqux_11');      // 冰箱 lv3：计入 1
    device(g, 'P1', 'x_gqux_7');                    // 浮游炮 lv2：等级不足不计
    const a0 = m.atk, h0 = m.hp, lowA0 = low.atk, devA0 = dev3.atk;
    g.applyEffect('P1', m, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m.atk === a0 + 10 && m.hp === h0 + 10, '只有 1 台 ≥Ⅲ 装置满足计数（n=1），己方单位 +10/+10，实际 +' + (m.atk - a0));
    ok(low.atk === lowA0 + 10, 'allAllies 仍覆盖部署槽上的己方单位');
    ok(dev3.atk === devA0, 'allAllies 默认目标不变：装置不成为 buff 目标');
  }

  // scaledBuff：装置离场 / 等级不足后重算
  {
    const g = fresh();
    const m = put(g, 'P1', 'x_keion_6', 0);
    const dev3 = device(g, 'P1', 'x_gqux_11');
    const a0 = m.atk;
    g.applyEffect('P1', m, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m.atk === a0 + 10, '装置在场时 n=1 正常加成');
    dev3.dead = true;
    g.recalcAll();
    const a1 = m.atk;
    g.applyEffect('P1', m, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m.atk === a1, '装置离场后 n=0，加成不再结算');
  }
  {
    const g = fresh();
    const m = put(g, 'P1', 'x_keion_6', 0);
    device(g, 'P1', 'x_gqux_7');                    // 仅 lv2 装置：等级不足
    const a0 = m.atk;
    g.applyEffect('P1', m, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m.atk === a0, '等级不足的装置不计入 n，加成不结算');
  }

  // scaledDraw：己方 ≥Ⅲ 装置计入 n（excludeSelf 仍生效），增减装置后重算
  {
    const g = fresh();
    const m = put(g, 'P1', 'x_keion_5', 0);         // 律 lv4（来源，被 excludeSelf 排除）
    const dev3 = device(g, 'P1', 'x_gqux_11');      // lv3：计入 1
    device(g, 'P1', 'x_gqux_7');                    // lv2：不计
    const opt = { op: 'scaledDraw', minLevel: 3, per: 2, excludeSelf: true };
    const h0 = g.me('P1').hand.length;
    g.applyEffect('P1', m, opt, {});
    ok(g.me('P1').hand.length === h0 + 2, 'n=1（lv3 装置）抽 2 张，实际抽 ' + (g.me('P1').hand.length - h0));
    const dev5 = device(g, 'P1', 'x_gqux_12');      // lv5：再计入 1
    const h1 = g.me('P1').hand.length;
    g.applyEffect('P1', m, opt, {});
    ok(g.me('P1').hand.length === h1 + 4, '两台 ≥Ⅲ 装置 → n=2 抽 4 张，实际抽 ' + (g.me('P1').hand.length - h1));
    dev3.dead = true;
    g.recalcAll();
    const h2 = g.me('P1').hand.length;
    g.applyEffect('P1', m, opt, {});
    ok(g.me('P1').hand.length === h2 + 2, '一台装置离场后重算 n=1 抽 2 张，实际抽 ' + (g.me('P1').hand.length - h2));
    dev5.dead = true;
    g.recalcAll();
    const h3 = g.me('P1').hand.length;
    g.applyEffect('P1', m, opt, {});
    ok(g.me('P1').hand.length === h3, '装置全部离场后 n=0 不抽牌');
  }
  {
    const g = fresh();
    const m = put(g, 'P1', 'x_keion_5', 0);
    device(g, 'P1', 'x_gqux_7');                    // 仅 lv2 装置：等级不足
    const h0 = g.me('P1').hand.length;
    g.applyEffect('P1', m, { op: 'scaledDraw', minLevel: 3, per: 2, excludeSelf: true }, {});
    ok(g.me('P1').hand.length === h0, '等级不足的装置不计入 n，不抽牌');
  }

  // suppressLowerAtk：含敌方装置，跳过不可压制与隐匿不可选者，同攻/更高不压
  {
    const g = fresh();
    const m = put(g, 'P1', 'x_keion_6', 0);         // 秋山澪 atk 50
    const low = put(g, 'P2', 'u_yan_1', 0);         // atk 5 → 压
    const same = put(g, 'P2', 'x_keion_7', 1);      // atk 50 同攻 → 不压
    const higher = put(g, 'P2', 'u_mad_6', 2);      // atk 60 更高 → 不压
    const unsup = put(g, 'P2', 'u_yan_1', 3);       // 不可压制 → 跳过
    unsup.kw.unsuppressible = true;
    const hidden = put(g, 'P2', 'u_yan_1', 4);      // 隐匿且同场有非隐匿单位 → 不可选
    hidden.kw.stealth = true;
    const devLow = device(g, 'P2', 'x_gqux_11');    // 装置 atk 40 → 压
    const devHigh = device(g, 'P2', 'x_gqux_12');   // 装置 atk 60 更高 → 不压
    g.recalcAll();
    ok(m.atk === 50, '来源攻击应为 50，实际 ' + m.atk);
    g.applyEffect('P1', m, { op: 'suppressLowerAtk' }, {});
    ok(low.suppress === 1, '攻击更低的敌方单位被压制 1 层');
    ok(devLow.suppress === 1, '攻击更低的敌方装置被压制 1 层');
    ok(same.suppress === 0, '同攻单位不压制');
    ok(higher.suppress === 0, '更高攻单位不压制');
    ok(unsup.suppress === 0, '不可压制的单位跳过');
    ok(hidden.suppress === 0, '隐匿且不可选的单位跳过');
    ok(devHigh.suppress === 0, '更高攻装置不压制');
  }
  {
    const g = fresh();
    const m = put(g, 'P1', 'x_keion_6', 0);
    const hidden = put(g, 'P2', 'u_yan_1', 0);      // 敌方唯一在场单位，隐匿可选
    hidden.kw.stealth = true;
    g.recalcAll();
    g.applyEffect('P1', m, { op: 'suppressLowerAtk' }, {});
    ok(hidden.suppress === 1, '隐匿单位是敌方唯一在场单位时可选 → 被压制');
  }
};
