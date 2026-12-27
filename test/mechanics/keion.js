'use strict';

/** keion-review / B1：keion-01 强制结束回合与 onTurnForcedEnd 钩子；keion-02 含装置计数与压制目标
 *  keion-review / B2：keion-03 山中佐和子；keion-04 琴吹紬；keion-05 田井中律；keion-06 真锅和 */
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
    const a = put(g, 'P1', 'x_keion_4', 0);            // 紬：抽 1 只在 onTurnForcedEnd（强制结束）触发
    withHooks('x_keion_4', { onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'self' }] }, () => {
      const atk0 = a.atk;
      g.me('P1').ap = 0;                               // 排除未用 AP 抽牌干扰
      const h0 = g.me('P1').hand.length;
      const r = g.action('P1', { type: 'endTurn' });
      ok(r.ok, '自然结束回合应成功：' + (r.error || ''));
      ok(a.atk === atk0, '自然结束不触发 onTurnForcedEnd（攻击不变，实际 +' + (a.atk - atk0) + '）');
      ok(g.me('P1').hand.length === h0, '自然结束不触发紬的“结束回合时抽 1”（仅强制结束触发），实际 +' + (g.me('P1').hand.length - h0));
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

  console.log('— keion-03：山中佐和子 —');
  {
    // 改名；自身部署不触发自身
    const g = fresh(); const s = put(g, 'P1', 'x_keion_1', 0);
    ok(s.name === '山中佐和子' && DB.cards.x_keion_1.name === '山中佐和子', '卡名应为山中佐和子，实际 ' + s.name);
    const g0 = fresh(); g0.me('P1').ap = 9;
    const h0 = giveHand(g0, 'P1', 'x_keion_1');
    ok(g0.action('P1', { type: 'deploy', hand: h0, slot: 0 }).ok, '山中佐和子应可部署');
    const self0 = g0.me('P1').field[0];
    ok(self0 && self0.atk === 20 && self0.atkMod === 0 && self0.hpMod === 0, '自身部署不触发自身 +10/+10，实际 atkMod ' + (self0 && self0.atkMod));
    // 己方部署装置（升变入场）→ 该装置 +10/+10；佐和子离场后仍保留到装置离场
    const g1 = fresh(); const s1 = put(g1, 'P1', 'x_keion_1', 0);
    const m1 = put(g1, 'P1', 'u_yan_1', 1), m2 = put(g1, 'P1', 'u_yan_1', 2);
    g1.me('P1').ap = 9;
    const up = g1.action('P1', { type: 'upgrade', hand: giveHand(g1, 'P1', 'x_gqux_11'), materials: [m1.uid, m2.uid], slot: 1 });
    ok(up.ok, '装置应可升变入场：' + (up.error || ''));
    const dev = g1.me('P1').devices[0];
    ok(dev && dev.cardId === 'x_gqux_11' && dev.atkMod === 10 && dev.hpMod === 10 && dev.atk === 50 && dev.hpMax === 50,
      '己方部署装置后山中佐和子使其 +10/+10（40/40→50/50），实际 ' + (dev && (dev.atk + '/' + dev.hpMax)));
    g1.killUnit(s1, true);
    ok(dev.atk === 50 && dev.hpMax === 50 && dev.atkMod === 10, '山中佐和子离场后装置仍保留 +10/+10（持续到装置离场），实际 ' + dev.atk + '/' + dev.hpMax);
    // 召回的忧 / 效果部署的忧同样触发
    const g2 = fresh(); const s2 = put(g2, 'P1', 'x_keion_1', 0);
    g2.me('P1').grave.push('x_keion_8');
    g2.applyEffect('P1', s2, { op: 'recall', value: 1, from: 'grave' }, {});
    const hi = g2.me('P1').hand.findIndex((h) => h.cid === 'x_keion_8'); ok(hi >= 0, '忧应被召回手牌');
    g2.me('P1').ap = 9;
    const dr = g2.action('P1', { type: 'deploy', hand: hi, slot: 1 });
    ok(dr.ok, '召回的忧应可部署：' + (dr.error || ''));
    const yu = g2.me('P1').field.find((u) => u && u.cardId === 'x_keion_8'); ok(yu && yu.atk === 60 && yu.hpMax === 60 && yu.atkMod === 10 && yu.hpMod === 10, '召回的忧部署后也 +10/+10（50/50→60/60），实际 ' + (yu && (yu.atk + '/' + yu.hpMax)));
    g2.applyEffect('P1', s2, { op: 'deployToken', cid: 'x_keion_8' }, {});
    const yus = g2.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8'); ok(yus.length === 2 && yus.every((u) => u.atkMod === 10 && u.hpMod === 10), '效果部署的单位部署后也 +10/+10，实际 ' + yus.map((u) => u.atkMod).join(','));
    // 敌方部署不触发
    const g3 = fresh(); const s3 = put(g3, 'P1', 'x_keion_1', 0);
    g3.me('P2').ap = 9;
    const dr3 = g3.doDeploy('P2', { hand: giveHand(g3, 'P2', 'u_yan_1'), slot: 0 });
    ok(dr3 && dr3.ok, '敌方应可部署单位：' + ((dr3 && dr3.error) || ''));
    const foeU = g3.me('P2').field[0]; ok(foeU && foeU.atkMod === 0 && foeU.hpMod === 0 && s3.atkMod === 0, '敌方部署不触发山中佐和子，实际 atkMod ' + (foeU && foeU.atkMod));
  }

  console.log('— keion-04：琴吹紬 —');
  {
    // 改名；自然结束不抽牌
    const g = fresh(); const u = put(g, 'P1', 'x_keion_4', 0);
    ok(u.name === '琴吹紬' && DB.cards.x_keion_4.name === '琴吹紬', '卡名应为琴吹紬，实际 ' + u.name);
    g.me('P1').ap = 0; const h0 = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'endTurn' });
    ok(r.ok && g.me('P1').hand.length === h0, '自然结束回合时琴吹紬不抽牌（仅强制结束触发），实际 +' + (g.me('P1').hand.length - h0));
  }
  {
    // 茶 / K-ON / 唯 强制结束：每张琴吹紬各抽 1
    const g = fresh(); put(g, 'P1', 'x_keion_4', 0); put(g, 'P1', 'x_keion_4', 1);
    g.me('P1').ap = 0; const h0 = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_keion_ct1') });
    ok(r.ok, '茶应可施放：' + (r.error || ''));
    ok(g.me('P1').hand.length === h0 + 2, '茶强制结束：2 张琴吹紬各抽 1（茶本身打出 -1），实际 +' + (g.me('P1').hand.length - h0));

    const g2 = fresh(); put(g2, 'P1', 'x_keion_4', 0);
    g2.me('P1').ap = 2; const h2 = g2.me('P1').hand.length;
    const r2 = g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_keion_c2') });
    ok(r2.ok, 'K-ON 应可施放：' + (r2.error || ''));
    ok(g2.me('P1').hand.length === h2 + 3, 'K-ON 强制结束：K-ON 抽 2 + 琴吹紬抽 1（AP 用尽不抽），实际 +' + (g2.me('P1').hand.length - h2));

    const g3 = fresh(); put(g3, 'P1', 'x_keion_4', 0);
    g3.me('P1').ap = 0; const h3 = g3.me('P1').hand.length;
    g3.beginDeploy('P1', g3.makeUnit('x_keion_7', 'P1'), { slot: 1, device: false, ascend: false, log: '' }); // 唯部署后强制结束
    ok(g3.me('P1').hand.length === h3 + 1 && g3.active === 'P2', '唯部署后强制结束：琴吹紬抽 1 并换人，实际 +' + (g3.me('P1').hand.length - h3));
  }
  {
    // 部署时拿 1 张茶；手里已有茶则不再增加（其它效果照常）
    const g = fresh(); put(g, 'P1', 'u_yan_1', 0); put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').ap = 9; const mats = [g.me('P1').field[0].uid, g.me('P1').field[1].uid];
    const up = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_keion_4'), materials: mats, slot: 0 });
    ok(up.ok, '琴吹紬应可升变入场：' + (up.error || ''));
    ok(g.me('P1').hand.filter((h) => h.cid === 'x_keion_ct1').length === 1, '部署时拿 1 张茶，实际 ' + g.me('P1').hand.filter((h) => h.cid === 'x_keion_ct1').length);

    const g2 = fresh(); put(g2, 'P1', 'u_yan_1', 0); put(g2, 'P1', 'u_yan_1', 1);
    g2.me('P1').ap = 9; giveHand(g2, 'P1', 'x_keion_ct1');                   // 手里已有茶
    const mats2 = [g2.me('P1').field[0].uid, g2.me('P1').field[1].uid];
    const up2 = g2.action('P1', { type: 'upgrade', hand: giveHand(g2, 'P1', 'x_keion_4'), materials: mats2, slot: 0 });
    ok(up2.ok, '琴吹紬应可升变入场：' + (up2.error || ''));
    const teaN2 = g2.me('P1').hand.filter((h) => h.cid === 'x_keion_ct1').length; ok(teaN2 === 1, '手里已有茶时不再增加（仍为 1 张），实际 ' + teaN2);
  }

  console.log('— keion-05：田井中律 —');
  {
    // n=2（Ⅲ 单位 + Ⅲ 装置）：不获得迅速，抽 4 张
    const g = fresh(); put(g, 'P1', 'x_keion_4', 0);
    const mat = put(g, 'P1', 'x_keion_3', 1);            // 梓 Ⅲ（升变材料，离场后不计）
    device(g, 'P1', 'x_gqux_11');                        // 冰箱 Ⅲ 装置
    g.me('P1').ap = 9; const h0 = g.me('P1').hand.length + 1;               // 含即将给出的律
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_keion_5'), materials: [mat.uid], slot: 1 });
    ok(r.ok, '田井中律应可升变入场：' + (r.error || ''));
    const ritsu = g.me('P1').field[1]; ok(ritsu && ritsu.cardId === 'x_keion_5' && ritsu.name === '田井中律', '卡名应为田井中律，实际 ' + (ritsu && ritsu.name));
    ok(DB.cards.x_keion_5.kw.swift !== true && !(ritsu.kw && ritsu.kw.swift), '田井中律不再带常驻迅速，n≥1 时本次也不获得');
    ok(g.me('P1').hand.length === h0 - 1 + 4, 'n=2（Ⅲ 单位 + Ⅲ 装置）应抽 4 张，实际抽 ' + (g.me('P1').hand.length - h0 + 1));
  }
  {
    // n=0（仅Ⅰ，自己不计入）：不抽牌，本次部署获得迅速：可攻击敌方单位、不可攻击玩家
    const g = fresh(); const foeU = put(g, 'P2', 'u_yan_1', 0);
    const a1 = put(g, 'P1', 'u_yan_1', 0), a2 = put(g, 'P1', 'u_yan_1', 1), a3 = put(g, 'P1', 'u_yan_1', 2);
    g.me('P1').ap = 9; const h0 = g.me('P1').hand.length + 1;
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_keion_5'), materials: [a1.uid, a2.uid, a3.uid], slot: 0 });
    ok(r.ok, '田井中律应可升变入场：' + (r.error || ''));
    const ritsu = g.me('P1').field[0]; ok(ritsu && ritsu.kw.swift === true && ritsu.sick === true, 'n=0 时本次部署获得迅速');
    ok(g.me('P1').hand.length === h0 - 1, 'n=0 时不抽牌，实际抽 ' + (g.me('P1').hand.length - h0 + 1));
    const atk = g.action('P1', { type: 'attack', uid: ritsu.uid, target: { kind: 'unit', uid: foeU.uid } });
    ok(atk.ok, '迅速：部署当回合可攻击敌方单位：' + (atk.error || ''));

    const gp = fresh();
    const b1 = put(gp, 'P1', 'u_yan_1', 0), b2 = put(gp, 'P1', 'u_yan_1', 1), b3 = put(gp, 'P1', 'u_yan_1', 2);
    gp.me('P1').ap = 9;
    ok(gp.action('P1', { type: 'upgrade', hand: giveHand(gp, 'P1', 'x_keion_5'), materials: [b1.uid, b2.uid, b3.uid], slot: 0 }).ok, '田井中律应可升变入场（P2 空场）');
    const atkP = gp.action('P1', { type: 'attack', uid: gp.me('P1').field[0].uid, target: { kind: 'player' } });
    ok(!atkP.ok && /迅速/.test(atkP.error || ''), '迅速：部署当回合不能攻击玩家，实际：' + (atkP.error || ''));
  }

  console.log('— keion-06：真锅和 —');
  {
    // 改名与 20/20；空场唯一最高 → 40/40；空场 / 仅Ⅰ 不能直出且不扣 AP
    ok(DB.cards.x_keion_2.name === '真锅和', '卡名应为真锅和，实际 ' + DB.cards.x_keion_2.name);
    const g = fresh(); const wa0 = put(g, 'P1', 'x_keion_2', 0);
    ok(wa0.baseAtk === 20 && wa0.baseHp === 20 && wa0.atk === 40 && wa0.hpMax === 40,
      '真锅和 20/20，空场唯一最高 +20/+20 → 40/40，实际 ' + wa0.atk + '/' + wa0.hpMax);
    const ge = fresh(); ge.me('P1').ap = 3;
    const he0 = ge.me('P1').hand.length + 1;
    const re = ge.action('P1', { type: 'deploy', hand: giveHand(ge, 'P1', 'x_keion_2'), slot: 0 });
    ok(!re.ok && ge.me('P1').ap === 3 && ge.me('P1').hand.length === he0 && !ge.me('P1').field[0], '空场时不能直出真锅和，且不扣 AP');
    const gl = fresh(); put(gl, 'P1', 'u_yan_1', 0); gl.me('P1').ap = 3;
    const rl = gl.action('P1', { type: 'deploy', hand: giveHand(gl, 'P1', 'x_keion_2'), slot: 1 });
    ok(!rl.ok && gl.me('P1').ap === 3 && !gl.me('P1').field[1], '仅Ⅰ级在场时也不能直出真锅和，且不扣 AP');
  }
  {
    // 升变入场：空场 / 仅Ⅰ 都是唯一最高 → 40/40，且不抽牌
    const g = fresh(); const m = put(g, 'P1', 'u_yan_1', 0); g.me('P1').ap = 3;
    const h0 = g.me('P1').hand.length + 1;
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_keion_2'), materials: [m.uid], slot: 0 });
    ok(r.ok, '真锅和应可升变入场：' + (r.error || ''));
    const wa = g.me('P1').field[0];
    ok(wa && wa.cardId === 'x_keion_2' && wa.atk === 40 && wa.hpMax === 40, '空场升变入场唯一最高：40/40，实际 ' + (wa && (wa.atk + '/' + wa.hpMax)));
    ok(g.me('P1').hand.length === h0 - 1 && g.me('P1').ap === 3, '升变入场不抽牌且不耗行动点，实际手牌 +' + (g.me('P1').hand.length - h0) + '、AP ' + g.me('P1').ap);
    const g2 = fresh(); put(g2, 'P1', 'u_yan_1', 0);
    const m2 = put(g2, 'P1', 'u_yan_1', 1); g2.me('P1').ap = 3;
    const h2 = g2.me('P1').hand.length + 1;
    const r2 = g2.action('P1', { type: 'upgrade', hand: giveHand(g2, 'P1', 'x_keion_2'), materials: [m2.uid], slot: 1 });
    ok(r2.ok, '仅Ⅰ级在场时真锅和可升变入场：' + (r2.error || ''));
    const wa2 = g2.me('P1').field[1];
    ok(wa2 && wa2.atk === 40 && wa2.hpMax === 40 && g2.me('P1').hand.length === h2 - 1,
      '仅Ⅰ在场仍唯一最高 40/40 且升变不抽牌，实际 ' + (wa2 && (wa2.atk + '/' + wa2.hpMax)));
  }
  {
    // 场上有 ≥2 单位/装置：可直出（耗 1 AP、抽 1 张），非唯一最高无 +20/+20；同场景升变不抽
    const g = fresh(); put(g, 'P1', 'x_keion_5', 0); put(g, 'P1', 'x_keion_4', 1);
    g.me('P1').ap = 3;
    const h0 = g.me('P1').hand.length + 1;
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'x_keion_2'), slot: 2 });
    ok(r.ok, '己方有 ≥2 单位时真锅和可直接部署：' + (r.error || ''));
    const wa = g.me('P1').field[2];
    ok(wa && wa.cardId === 'x_keion_2' && g.me('P1').ap === 2 && g.me('P1').hand.length === h0 && wa.atk === 20 && wa.hpMax === 20,
      '直出：耗 1 AP、抽 1 张（手牌 -1+1）；非唯一最高无 +20/+20（20/20），实际 ' + (wa && (wa.atk + '/' + wa.hpMax)) + ' AP' + g.me('P1').ap + ' 手牌 ' + g.me('P1').hand.length + '/' + h0);

    const g2 = fresh(); put(g2, 'P1', 'x_keion_5', 0);
    const mm = put(g2, 'P1', 'u_yan_1', 1); g2.me('P1').ap = 3;
    const h2 = g2.me('P1').hand.length + 1;
    const r2 = g2.action('P1', { type: 'upgrade', hand: giveHand(g2, 'P1', 'x_keion_2'), materials: [mm.uid], slot: 1 });
    ok(r2.ok, '非唯一最高时真锅和也可升变：' + (r2.error || ''));
    const wa2 = g2.me('P1').field[1];
    ok(wa2 && wa2.atk === 20 && wa2.hpMax === 20 && g2.me('P1').hand.length === h2 - 1,
      '同场景升变：不抽牌、无 +20/+20，实际 ' + (wa2 && (wa2.atk + '/' + wa2.hpMax)));

    // 装置计入：与Ⅱ级装置并列不算唯一最高；有 ≥2 装置即可直出
    const g3 = fresh(); const wd = put(g3, 'P1', 'x_keion_2', 0);
    device(g3, 'P1', 'x_gqux_7');                        // 浮游炮 Ⅱ 装置
    ok(wd.atk === 20 && wd.hpMax === 20, '与同等级装置并列不算唯一最高：无 +20/+20，实际 ' + wd.atk + '/' + wd.hpMax);
    const g4 = fresh(); device(g4, 'P1', 'x_gqux_7'); g4.me('P1').ap = 3;
    const h4 = g4.me('P1').hand.length + 1;
    const r4 = g4.action('P1', { type: 'deploy', hand: giveHand(g4, 'P1', 'x_keion_2'), slot: 0 });
    const wa4 = g4.me('P1').field[0];
    ok(r4.ok && wa4 && wa4.atk === 20 && wa4.hpMax === 20 && g4.me('P1').ap === 2 && g4.me('P1').hand.length === h4,
      '己方仅 Ⅱ 装置时也可直出：耗 1 AP、抽 1 张；并列无 +20/+20，实际 ' + (wa4 && (wa4.atk + '/' + wa4.hpMax)) + ' AP' + g4.me('P1').ap);

    // 动态光环：随场上变化实时增减
    const g5 = fresh(); const w5 = put(g5, 'P1', 'x_keion_2', 0);
    ok(w5.atk === 40 && w5.hpMax === 40, '唯一最高：40/40');
    const ally5 = put(g5, 'P1', 'x_keion_4', 1);
    ok(w5.atk === 20 && w5.hpMax === 20, '其它 ≥2 单位在场后失去 +20/+20，实际 ' + w5.atk + '/' + w5.hpMax);
    g5.me('P1').field[1] = null; ally5.dead = true; g5.recalcAll();
    ok(w5.atk === 40 && w5.hpMax === 40, '其它单位离场后恢复 +20/+20，实际 ' + w5.atk + '/' + w5.hpMax);
  }
};
