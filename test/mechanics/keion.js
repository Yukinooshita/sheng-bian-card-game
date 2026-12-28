'use strict';
/** keion-review / B1：keion-01 强制结束回合与 onTurnForcedEnd 钩子；keion-02 含装置计数与压制目标
 *  keion-review / B2：keion-03 山中佐和子；keion-04 琴吹紬；keion-05 田井中律；keion-06 真锅和
 *  keion-review / B4：keion-13 滑滑蛋；keion-11 放学后茶会、keion-12 K-ON、keion-14 茶 在 test/mechanics/batch2.js */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const { Game } = require('../../engine/engine');
  const device = (g, pid, cid) => { // 装置：直接放入装置区并重算（与测试夹具摆场一致）
    const d = g.makeUnit(cid, pid); g.me(pid).devices.push(d); g.recalcAll(); return d;
  };
  const withHooks = (cid, extra, fn) => { // 临时给某张卡挂测试钩子（合成 effects），块结束恢复卡面，不依赖 wiring/keion.js
    const def = DB.cards[cid], old = def.effects;
    def.effects = Object.assign({}, old || {}, extra);
    try { return fn(); } finally { if (old === undefined) delete def.effects; else def.effects = old; }
  };
  console.log('— keion-01：强制结束回合与 onTurnForcedEnd 钩子 —');
  { // 自然结束不触发 onTurnForcedEnd，onTurnEnd 语义不变
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);            // 紬：抽 1 只在 onTurnForcedEnd（强制结束）触发
    withHooks('x_keion_4', { onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'self' }] }, () => {
      const atk0 = a.atk;
      g.me('P1').ap = 0;                               // 排除未用 AP 抽牌干扰
      const h0 = g.me('P1').hand.length;
      const r = g.action('P1', { type: 'endTurn' });
      ok(r.ok, '自然结束回合应成功：' + (r.error || '')); ok(a.atk === atk0, '自然结束不触发 onTurnForcedEnd（攻击不变，实际 +' + (a.atk - atk0) + '）');
      ok(g.me('P1').hand.length === h0, '自然结束不触发紬的“结束回合时抽 1”（仅强制结束触发），实际 +' + (g.me('P1').hand.length - h0)); ok(g.active === 'P2' && g.turn === 2, '自然结束正常换人并推进回合');
    });
  }
  { // 强制结束：全部 onTurnForcedEnd 先于 onTurnEnd / 未用AP抽牌 / 临时加成倒数 / 换人
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);            // 紬 atk30：强制时给己方全体 +30
    const b = put(g, 'P1', 'x_keion_8', 1);            // 忧 atk50：强制时自身 +20/+20（后续触发）
    const foeU = put(g, 'P2', 'x_keion_6', 0);         // 秋山澪 atk50：检验压制先后
    const foe2 = put(g, 'P2', 'x_keion_1', 1);         // 小佐和 atk20：对方钩子不应触发
    const aBase = a.atk, bBase = b.atk;
    g.buffTempOn(b, 10, 10, 1);                        // 忧的 1 回合临时 +10/+10
    withHooks('x_keion_4', { onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'allAllies' }], onTurnEnd: [{ op: 'suppressLowerAtk' }] }, () => withHooks('x_keion_8', { onTurnForcedEnd: [{ op: 'buff', atk: 20, hp: 20, target: 'self' }], onTurnEnd: [] }, () => withHooks('x_keion_1', { onTurnForcedEnd: [{ op: 'buff', atk: 100, hp: 0, target: 'self' }] }, () => {
      g.me('P1').ap = 2;
      const h0 = g.me('P1').hand.length;
      const r = g.forcedEndTurn('P1');
      ok(r === 'done', '强制结束入口应完成本次强制结束，实际 ' + r); ok(a.atk === aBase + 30 && b.atk === bBase + 30 + 20, 'onTurnForcedEnd 按己方单位顺序全部触发（紬 allAllies +30、忧再 self +20）');
      ok(foeU.suppress === 1, 'onTurnEnd 在 onTurnForcedEnd 之后：紬先 +30（atk60）才压到同攻 50 的敌单位');
      ok(b.atk === bBase + 50 && !(b.tempBuffs || []).length, '临时 +10 在收尾倒数到期（否则忧会是 +60：50+临时10+allAllies30+self20），实际 ' + b.atk);
      ok(foe2.atk === 20, '对方单位的 onTurnForcedEnd 不触发（小佐和仍 atk20）'); ok(g.me('P1').hand.length === h0 + 2, '未用 AP 2 点在收尾每点抽 1');
      ok(g.active === 'P2' && g.turn === 2 && g.me('P1').ap === 0, '强制结束算回合结束：换人、推进回合并清空行动点');
    })));
  }
  { // 装置按 fieldUnits 顺序排在部署槽单位之后触发 onTurnForcedEnd
    const g = fresh();
    put(g, 'P1', 'x_keion_4', 0);                      // 紬 atk30
    const dev = device(g, 'P1', 'x_gqux_11');          // 冰箱装置 lv3 atk40
    const foeU = put(g, 'P2', 'x_keion_6', 0);         // 秋山澪 atk50
    withHooks('x_keion_4', { onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'allAlliesWithDevices' }], onTurnEnd: [] }, () => withHooks('x_gqux_11', { onTurnForcedEnd: [{ op: 'suppressLowerAtk' }] }, () => {
      g.forcedEndTurn('P1');
      ok(dev.atk === 70, '装置也在 onTurnForcedEnd 队列里并被 +30（40+30），实际 ' + dev.atk); ok(foeU.suppress === 1, '装置排在部署槽单位之后触发：装置以 70 攻击压制敌方 50');
    }));
  }
  { // 指令 endTurn（茶 / K-ON 的 { op: 'endTurn', endTurn: true }）走强制入口
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'self' }],
      onTurnEnd: []
    }, () => {
      const a0 = a.atk;
      const h = giveHand(g, 'P1', 'x_keion_ct1');      // 茶：己方全体 +10/+10，结束回合（一次性）
      const r = g.action('P1', { type: 'command', hand: h });
      ok(r.ok, '茶应可施放：' + (r.error || '')); ok(a.atk === a0 + 10 + 30, '茶的结束回合走强制入口：茶先 +10，再 onTurnForcedEnd +30，实际 +' + (a.atk - a0));
      ok(g.active === 'P2' && g.turn === 2, '茶结束后换人并推进回合');
    });
  }
  { // 唯部署后结束回合（kw.endTurnAfterDeploy）走强制入口
    const g = fresh();
    const a = put(g, 'P1', 'x_keion_4', 0);            // 紬 atk30
    withHooks('x_keion_4', {
      onTurnForcedEnd: [{ op: 'buff', atk: 30, hp: 0, target: 'self' }],
      onTurnEnd: []
    }, () => {
      const a0 = a.atk;
      const wei = g.makeUnit('x_keion_7', 'P1');
      g.beginDeploy('P1', wei, { slot: 1, device: false, ascend: false, log: '' });
      ok(a.atk === a0 + 20 + 30, '唯部署后结束回合走强制入口：先部署后 +20，再 onTurnForcedEnd +30，实际 +' + (a.atk - a0)); // 唯的 onAfterDeploy：己方 2 张 ≥Ⅲ（紬 + 唯）→ 全体 +20/+20；随后部署后结束回合走强制入口 → 紬钩子 +30
      ok(g.active === 'P2' && g.turn === 2, '唯的部署后结束回合完成收尾并换人');
    });
  }
  { // 手选挂起：不换人、选完/跳过后续跑剩余触发；待选态快照/回放一致
    withHooks('x_keion_4', { onTurnForcedEnd: [{ op: 'suppressPick', reason: '紬：选择要压制的单位' }], onTurnEnd: [] }, () => withHooks('x_keion_8', { onTurnForcedEnd: [{ op: 'buff', atk: 20, hp: 20, target: 'self' }], onTurnEnd: [] }, () => {
      const g = fresh({ interactive: true });
      put(g, 'P1', 'x_keion_4', 0);                    // 紬：先手选 → 挂起
      const later = put(g, 'P1', 'x_keion_8', 1);      // 忧：剩余触发
      put(g, 'P2', 'x_keion_6', 0);                    // 秋山澪 atk50（压制候选）
      const later0 = later.atk;
      const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_keion_ct1') });
      ok(r.ok, '茶应可施放：' + (r.error || '')); ok(g.active === 'P1' && g.turn === 1, '手选挂起不换人（active 仍 P1、回合未推进）');
      const pend = g.me('P1').pending[0];
      ok(g.me('P1').pending.length === 1 && pend && pend.kind === 'suppress', '紬的 onTurnForcedEnd 手选挂起 suppress 待选');
      ok(g.me('P1').forcedEndResume && g.me('P1').forcedEndResume.queue.join(',') === later.uid, '剩余触发队列只留忧的 uid（紬已触发）');
      ok(later.atk === later0 + 10, '挂起时后续触发尚未执行：忧只有茶的 +10（实际 +' + (later.atk - later0) + '）');
      const snapMid = g.snapshot(); // 待选态快照 / 恢复
      g.restore(snapMid);
      const laterR = g.me('P1').field.find((u) => u && u.uid === later.uid);   // 恢复后是新对象副本，按 uid 重取
      ok(g.active === 'P1' && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'suppress'
        && g.me('P1').forcedEndResume && g.me('P1').forcedEndResume.queue.join(',') === later.uid
        && laterR && laterR.atk === later0 + 10,
        '待选态快照/恢复后：挂起待选、剩余队列与未换人状态都保留');
      const sk = g.action('P1', { type: 'suppressPick', skip: true }); // 跳过待选 → 续跑忧的 +20/+20 → 收尾换人
      ok(sk.ok, '跳过待选应成功：' + (sk.error || '')); ok(g.me('P1').pending.length === 0 && !g.me('P1').forcedEndResume, '跳过待选后清空待选与挂起队列');
      ok(laterR.atk === later0 + 10 + 20, '跳过待选后继续剩余触发：忧 onTurnForcedEnd +20/+20，实际 +' + (laterR.atk - later0));
      ok(g.active === 'P2' && g.turn === 2 && g.me('P1').ap === 0, '全部触发后常规收尾并换人');
      const rec = g.record(); // 回放：同种子新局恢复到挂起态快照，再重演同一动作，最终状态一致（忽略日志条数）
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
  { // 强制链内对局结束守卫：onTurnForcedEnd 触发过程中对局结束 → 停剩余钩子、不换人/不推进回合/不给对手抽牌与恢复 AP/不留挂起
    withHooks('x_keion_4', { onTurnForcedEnd: [{ op: 'damagePlayer', target: 'enemyPlayer', value: 99 }], onTurnEnd: [] }, () => withHooks('x_keion_8', { onTurnForcedEnd: [{ op: 'buff', atk: 20, hp: 20, target: 'self' }], onTurnEnd: [] }, () => {
      const g = fresh();
      const a = put(g, 'P1', 'x_keion_4', 0);
      const b = put(g, 'P1', 'x_keion_8', 1);
      const a0 = a.atk, b0 = b.atk;
      const p2 = g.me('P2');
      p2.ap = 0;
      const h1 = g.me('P1').hand.length, h2 = p2.hand.length;
      const r = g.forcedEndTurn('P1');
      ok(r === 'done' && g.phase === 'over', '链内对局结束：forcedEndTurn 返回 done 且 phase=over');
      ok(g.active === 'P1' && g.turn === 1, '对局结束不换人、不推进回合'); ok(g.me('P2').hand.length === h2 && g.me('P2').ap === 0, '对手不抽回合开始牌、未恢复 AP');
      ok(g.me('P1').hand.length === h1 && a.atk === a0, '不收尾：未用 AP 不抽牌，onTurnEnd 不执行');
      ok(!g.me('P1').forcedEndResume && g.me('P1').pending.length === 0, '不留下 forcedEndResume / pending 挂起状态');
      ok(b.atk === b0, '对局结束后剩余 onTurnForcedEnd 钩子不再执行（忧未 +20）');
    }));
  }
  console.log('— keion-02：含装置计数与压制目标 —');
  { // scaledBuff：己方 ≥Ⅲ 装置计入 n；allAllies 目标语义不变（装置仍不是 buff 目标）
    const g = fresh(); const m = put(g, 'P1', 'x_keion_6', 0), low = put(g, 'P1', 'u_yan_1', 1); // 澪 lv4（excludeSelf）；焰苗 lv1 不计
    const dev3 = device(g, 'P1', 'x_gqux_11'); device(g, 'P1', 'x_gqux_7'); // 冰箱 lv3 计入 1；浮游炮 lv2 不计
    const a0 = m.atk, h0 = m.hp, lowA0 = low.atk, devA0 = dev3.atk;
    g.applyEffect('P1', m, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m.atk === a0 + 10 && m.hp === h0 + 10, '只有 1 台 ≥Ⅲ 装置满足计数（n=1），己方单位 +10/+10，实际 +' + (m.atk - a0));
    ok(low.atk === lowA0 + 10, 'allAllies 仍覆盖部署槽上的己方单位'); ok(dev3.atk === devA0, 'allAllies 默认目标不变：装置不成为 buff 目标');
  }
  { // scaledBuff：装置离场 / 等级不足后重算
    const g = fresh(); const m = put(g, 'P1', 'x_keion_6', 0), dev3 = device(g, 'P1', 'x_gqux_11'); const a0 = m.atk;
    g.applyEffect('P1', m, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m.atk === a0 + 10, '装置在场时 n=1 正常加成');
    dev3.dead = true; g.recalcAll(); const a1 = m.atk;
    g.applyEffect('P1', m, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m.atk === a1, '装置离场后 n=0，加成不再结算');
    const g2 = fresh(); const m2 = put(g2, 'P1', 'x_keion_6', 0); device(g2, 'P1', 'x_gqux_7'); const b0 = m2.atk; // 仅 lv2 装置：等级不足
    g2.applyEffect('P1', m2, { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: true, target: 'allAllies' }, {});
    ok(m2.atk === b0, '等级不足的装置不计入 n，加成不结算');
  }
  { // scaledDraw：己方 ≥Ⅲ 装置计入 n（excludeSelf 仍生效），增减装置后重算
    const g = fresh(); const m = put(g, 'P1', 'x_keion_5', 0); // 律 lv4（来源，被 excludeSelf 排除）
    const dev3 = device(g, 'P1', 'x_gqux_11'); device(g, 'P1', 'x_gqux_7'); // lv3 计入 1；lv2 不计
    const opt = { op: 'scaledDraw', minLevel: 3, per: 2, excludeSelf: true };
    const draw = (n, msg) => { const h = g.me('P1').hand.length; g.applyEffect('P1', m, opt, {}); ok(g.me('P1').hand.length === h + n, msg + '，实际抽 ' + (g.me('P1').hand.length - h)); };
    draw(2, 'n=1（lv3 装置）抽 2 张');
    const dev5 = device(g, 'P1', 'x_gqux_12'); draw(4, '两台 ≥Ⅲ 装置 → n=2 抽 4 张'); // lv5：再计入 1
    dev3.dead = true; g.recalcAll(); draw(2, '一台装置离场后重算 n=1 抽 2 张');
    dev5.dead = true; g.recalcAll(); draw(0, '装置全部离场后 n=0 不抽牌');
    const g2 = fresh(); const m2 = put(g2, 'P1', 'x_keion_5', 0); device(g2, 'P1', 'x_gqux_7'); const h2 = g2.me('P1').hand.length; // 仅 lv2 装置：等级不足
    g2.applyEffect('P1', m2, { op: 'scaledDraw', minLevel: 3, per: 2, excludeSelf: true }, {});
    ok(g2.me('P1').hand.length === h2, '等级不足的装置不计入 n，不抽牌');
  }
  { // suppressLowerAtk：含敌方装置，跳过不可压制与隐匿不可选者，同攻/更高不压
    const g = fresh(); const m = put(g, 'P1', 'x_keion_6', 0); // 秋山澪 atk 50
    const low = put(g, 'P2', 'u_yan_1', 0), same = put(g, 'P2', 'x_keion_6', 1), higher = put(g, 'P2', 'u_mad_6', 2);
    const unsup = put(g, 'P2', 'u_yan_1', 3); unsup.kw.unsuppressible = true;
    const hidden = put(g, 'P2', 'u_yan_1', 4); hidden.kw.stealth = true;
    const devLow = device(g, 'P2', 'x_gqux_11'), devHigh = device(g, 'P2', 'x_gqux_12'); g.recalcAll();
    ok(m.atk === 50, '来源攻击应为 50，实际 ' + m.atk);
    g.applyEffect('P1', m, { op: 'suppressLowerAtk' }, {});
    [[low, 1, '攻击更低的敌方单位被压制 1 层'], [devLow, 1, '攻击更低的敌方装置被压制 1 层'], [same, 0, '同攻单位不压制'],
      [higher, 0, '更高攻单位不压制'], [unsup, 0, '不可压制的单位跳过'], [hidden, 0, '隐匿且不可选的单位跳过'], [devHigh, 0, '更高攻装置不压制']]
      .forEach(([u, n, msg]) => ok(u.suppress === n, msg));
  }
  {
    const g = fresh(); const m = put(g, 'P1', 'x_keion_6', 0);
    const hidden = put(g, 'P2', 'u_yan_1', 0); hidden.kw.stealth = true; g.recalcAll(); // 敌方唯一在场单位，隐匿可选
    g.applyEffect('P1', m, { op: 'suppressLowerAtk' }, {});
    ok(hidden.suppress === 1, '隐匿单位是敌方唯一在场单位时可选 → 被压制');
  }
  console.log('— keion-03：山中佐和子 —');
  {
    const g = fresh(); const s = put(g, 'P1', 'x_keion_1', 0); // 改名；自身部署不触发自身；己方部署装置/召回的忧（升变入场）/效果部署同样触发；敌方部署不触发
    ok(s.name === '山中佐和子' && DB.cards.x_keion_1.name === '山中佐和子', '卡名应为山中佐和子，实际 ' + s.name);
    const g0 = fresh(); g0.me('P1').ap = 9; const h0 = giveHand(g0, 'P1', 'x_keion_1');
    ok(g0.action('P1', { type: 'deploy', hand: h0, slot: 0 }).ok, '山中佐和子应可部署');
    const self0 = g0.me('P1').field[0];
    ok(self0 && self0.atk === 20 && self0.atkMod === 0 && self0.hpMod === 0, '自身部署不触发自身 +10/+10，实际 atkMod ' + (self0 && self0.atkMod));
    const g1 = fresh(); const s1 = put(g1, 'P1', 'x_keion_1', 0);
    const m1 = put(g1, 'P1', 'u_yan_1', 1), m2 = put(g1, 'P1', 'u_yan_1', 2); g1.me('P1').ap = 9;
    const up = g1.action('P1', { type: 'upgrade', hand: giveHand(g1, 'P1', 'x_gqux_11'), materials: [m1.uid, m2.uid], slot: 1 });
    ok(up.ok, '装置应可升变入场：' + (up.error || ''));
    const dev = g1.me('P1').devices[0];
    ok(dev && dev.cardId === 'x_gqux_11' && dev.atkMod === 10 && dev.hpMod === 10 && dev.atk === 50 && dev.hpMax === 50,
      '己方部署装置后山中佐和子使其 +10/+10（40/40→50/50），实际 ' + (dev && (dev.atk + '/' + dev.hpMax)));
    g1.killUnit(s1, true);
    ok(dev.atk === 50 && dev.hpMax === 50 && dev.atkMod === 10, '山中佐和子离场后装置仍保留 +10/+10（持续到装置离场），实际 ' + dev.atk + '/' + dev.hpMax);
    const g2 = fresh(); const s2 = put(g2, 'P1', 'x_keion_1', 0);
    const ma = put(g2, 'P1', 'u_yan_1', 1), mb = put(g2, 'P1', 'u_yan_1', 2);
    g2.me('P1').grave.push('x_keion_8'); g2.applyEffect('P1', s2, { op: 'recall', value: 1, from: 'grave' }, {});
    const hi = g2.me('P1').hand.findIndex((h) => h.cid === 'x_keion_8'); ok(hi >= 0, '忧应被召回手牌');
    g2.me('P1').ap = 9;
    const dr = g2.action('P1', { type: 'upgrade', hand: hi, materials: [ma.uid, mb.uid], slot: 1 });
    ok(dr.ok, '召回的忧应可升变入场：' + (dr.error || ''));
    const yu = g2.me('P1').field.find((u) => u && u.cardId === 'x_keion_8');
    ok(yu && yu.atk === 60 && yu.hpMax === 60 && yu.atkMod === 10 && yu.hpMod === 10, '召回的忧部署后也 +10/+10（50/50→60/60），实际 ' + (yu && (yu.atk + '/' + yu.hpMax)));
    g2.applyEffect('P1', s2, { op: 'deployToken', cid: 'x_keion_8' }, {});
    const yus = g2.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8');
    ok(yus.length === 2 && yus.every((u) => u.atkMod === 10 && u.hpMod === 10), '效果部署的单位部署后也 +10/+10，实际 ' + yus.map((u) => u.atkMod).join(','));
    const g3 = fresh(); const s3 = put(g3, 'P1', 'x_keion_1', 0); g3.me('P2').ap = 9;
    const dr3 = g3.doDeploy('P2', { hand: giveHand(g3, 'P2', 'u_yan_1'), slot: 0 });
    ok(dr3 && dr3.ok, '敌方应可部署单位：' + ((dr3 && dr3.error) || ''));
    const foeU = g3.me('P2').field[0];
    ok(foeU && foeU.atkMod === 0 && foeU.hpMod === 0 && s3.atkMod === 0, '敌方部署不触发山中佐和子，实际 atkMod ' + (foeU && foeU.atkMod));
  }
  console.log('— keion-04：琴吹紬 —');
  {
    const g = fresh(); const u = put(g, 'P1', 'x_keion_4', 0); // 改名；自然结束不抽牌；茶/K-ON/唯 强制结束每张琴吹紬各抽 1；部署时拿 1 张茶（手里已有茶不再增加）
    ok(u.name === '琴吹紬' && DB.cards.x_keion_4.name === '琴吹紬', '卡名应为琴吹紬，实际 ' + u.name);
    g.me('P1').ap = 0; const h0 = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'endTurn' });
    ok(r.ok && g.me('P1').hand.length === h0, '自然结束回合时琴吹紬不抽牌（仅强制结束触发），实际 +' + (g.me('P1').hand.length - h0));
    const g2 = fresh(); put(g2, 'P1', 'x_keion_4', 0); put(g2, 'P1', 'x_keion_4', 1); g2.me('P1').ap = 0; const h2 = g2.me('P1').hand.length;
    const r2 = g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_keion_ct1') });
    ok(r2.ok, '茶应可施放：' + (r2.error || '')); ok(g2.me('P1').hand.length === h2 + 2, '茶强制结束：2 张琴吹紬各抽 1（茶本身打出 -1），实际 +' + (g2.me('P1').hand.length - h2));
    const g3 = fresh(); put(g3, 'P1', 'x_keion_4', 0); g3.me('P1').ap = 2; const h3 = g3.me('P1').hand.length;
    const r3 = g3.action('P1', { type: 'command', hand: giveHand(g3, 'P1', 'x_keion_c2') });
    ok(r3.ok, 'K-ON 应可施放：' + (r3.error || ''));
    ok(g3.me('P1').hand.length === h3 + 3, 'K-ON 强制结束：K-ON 抽 2 + 琴吹紬抽 1（AP 用尽不抽），实际 +' + (g3.me('P1').hand.length - h3));
    const g4 = fresh(); put(g4, 'P1', 'x_keion_4', 0); g4.me('P1').ap = 0; const h4 = g4.me('P1').hand.length;
    g4.beginDeploy('P1', g4.makeUnit('x_keion_7', 'P1'), { slot: 1, device: false, ascend: false, log: '' }); // 唯部署后强制结束
    ok(g4.me('P1').hand.length === h4 + 1 && g4.active === 'P2', '唯部署后强制结束：琴吹紬抽 1 并换人，实际 +' + (g4.me('P1').hand.length - h4));
    const g5 = fresh(); put(g5, 'P1', 'u_yan_1', 0); put(g5, 'P1', 'u_yan_1', 1); g5.me('P1').ap = 9;
    const mats5 = [g5.me('P1').field[0].uid, g5.me('P1').field[1].uid];
    const up5 = g5.action('P1', { type: 'upgrade', hand: giveHand(g5, 'P1', 'x_keion_4'), materials: mats5, slot: 0 });
    ok(up5.ok, '琴吹紬应可升变入场：' + (up5.error || ''));
    ok(g5.me('P1').hand.filter((h) => h.cid === 'x_keion_ct1').length === 1, '部署时拿 1 张茶，实际 ' + g5.me('P1').hand.filter((h) => h.cid === 'x_keion_ct1').length);
    const g6 = fresh(); put(g6, 'P1', 'u_yan_1', 0); put(g6, 'P1', 'u_yan_1', 1); g6.me('P1').ap = 9; giveHand(g6, 'P1', 'x_keion_ct1'); // 手里已有茶
    const mats6 = [g6.me('P1').field[0].uid, g6.me('P1').field[1].uid];
    const up6 = g6.action('P1', { type: 'upgrade', hand: giveHand(g6, 'P1', 'x_keion_4'), materials: mats6, slot: 0 });
    ok(up6.ok, '琴吹紬应可升变入场：' + (up6.error || ''));
    const teaN6 = g6.me('P1').hand.filter((h) => h.cid === 'x_keion_ct1').length;
    ok(teaN6 === 1, '手里已有茶时不再增加（仍为 1 张），实际 ' + teaN6);
  }
  console.log('— keion-05：田井中律 —');
  {
    // n=2（Ⅲ 单位 + Ⅲ 装置）：不获得迅速，抽 4 张
    const g = fresh(); put(g, 'P1', 'x_keion_4', 0); const mat = put(g, 'P1', 'x_keion_3', 1); // 梓 Ⅲ（升变材料，离场后不计）
    device(g, 'P1', 'x_gqux_11'); g.me('P1').ap = 9; const h0 = g.me('P1').hand.length + 1; // 冰箱 Ⅲ 装置；h0 含即将给出的律
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_keion_5'), materials: [mat.uid], slot: 1 });
    ok(r.ok, '田井中律应可升变入场：' + (r.error || ''));
    const ritsu = g.me('P1').field[1];
    ok(ritsu && ritsu.cardId === 'x_keion_5' && ritsu.name === '田井中律', '卡名应为田井中律，实际 ' + (ritsu && ritsu.name));
    ok(DB.cards.x_keion_5.kw.swift !== true && !(ritsu.kw && ritsu.kw.swift), '田井中律不再带常驻迅速，n≥1 时本次也不获得');
    ok(g.me('P1').hand.length === h0 - 1 + 4, 'n=2（Ⅲ 单位 + Ⅲ 装置）应抽 4 张，实际抽 ' + (g.me('P1').hand.length - h0 + 1));
    const g2 = fresh(); const foeU = put(g2, 'P2', 'u_yan_1', 0); // n=0（仅Ⅰ，自己不计入）：不抽牌，本次部署获得迅速：可攻击敌方单位、不可攻击玩家
    const a1 = put(g2, 'P1', 'u_yan_1', 0), a2 = put(g2, 'P1', 'u_yan_1', 1), a3 = put(g2, 'P1', 'u_yan_1', 2);
    g2.me('P1').ap = 9; const h2 = g2.me('P1').hand.length + 1;
    const r2 = g2.action('P1', { type: 'upgrade', hand: giveHand(g2, 'P1', 'x_keion_5'), materials: [a1.uid, a2.uid, a3.uid], slot: 0 });
    ok(r2.ok, '田井中律应可升变入场：' + (r2.error || ''));
    const ritsu2 = g2.me('P1').field[0];
    ok(ritsu2 && ritsu2.kw.swift === true && ritsu2.sick === true, 'n=0 时本次部署获得迅速');
    ok(g2.me('P1').hand.length === h2 - 1, 'n=0 时不抽牌，实际抽 ' + (g2.me('P1').hand.length - h2 + 1));
    const atk = g2.action('P1', { type: 'attack', uid: ritsu2.uid, target: { kind: 'unit', uid: foeU.uid } });
    ok(atk.ok, '迅速：部署当回合可攻击敌方单位：' + (atk.error || ''));
    const gp = fresh(); const b1 = put(gp, 'P1', 'u_yan_1', 0), b2 = put(gp, 'P1', 'u_yan_1', 1), b3 = put(gp, 'P1', 'u_yan_1', 2);
    gp.me('P1').ap = 9;
    ok(gp.action('P1', { type: 'upgrade', hand: giveHand(gp, 'P1', 'x_keion_5'), materials: [b1.uid, b2.uid, b3.uid], slot: 0 }).ok, '田井中律应可升变入场（P2 空场）');
    const atkP = gp.action('P1', { type: 'attack', uid: gp.me('P1').field[0].uid, target: { kind: 'player' } });
    ok(!atkP.ok && /迅速/.test(atkP.error || ''), '迅速：部署当回合不能攻击玩家，实际：' + (atkP.error || ''));
  }
  console.log('— keion-06：真锅和 —');
  {
    ok(DB.cards.x_keion_2.name === '真锅和', '卡名应为真锅和，实际 ' + DB.cards.x_keion_2.name); // 改名与 20/20；空场唯一最高 → 40/40；空场 / 仅Ⅰ 不能直出且不扣 AP
    const g = fresh(); const wa0 = put(g, 'P1', 'x_keion_2', 0);
    ok(wa0.baseAtk === 20 && wa0.baseHp === 20 && wa0.atk === 40 && wa0.hpMax === 40, '真锅和 20/20，空场唯一最高 +20/+20 → 40/40，实际 ' + wa0.atk + '/' + wa0.hpMax);
    const ge = fresh(); ge.me('P1').ap = 3; const he0 = ge.me('P1').hand.length + 1;
    const re = ge.action('P1', { type: 'deploy', hand: giveHand(ge, 'P1', 'x_keion_2'), slot: 0 });
    ok(!re.ok && ge.me('P1').ap === 3 && ge.me('P1').hand.length === he0 && !ge.me('P1').field[0], '空场时不能直出真锅和，且不扣 AP');
    const gl = fresh(); put(gl, 'P1', 'u_yan_1', 0); gl.me('P1').ap = 3;
    const rl = gl.action('P1', { type: 'deploy', hand: giveHand(gl, 'P1', 'x_keion_2'), slot: 1 });
    ok(!rl.ok && gl.me('P1').ap === 3 && !gl.me('P1').field[1], '仅Ⅰ级在场时也不能直出真锅和，且不扣 AP');
    const g2 = fresh(); const m2 = put(g2, 'P1', 'u_yan_1', 0); g2.me('P1').ap = 3; const h2 = g2.me('P1').hand.length + 1; // 升变入场：空场 / 仅Ⅰ 都是唯一最高 → 40/40，且不抽牌
    const r2 = g2.action('P1', { type: 'upgrade', hand: giveHand(g2, 'P1', 'x_keion_2'), materials: [m2.uid], slot: 0 });
    ok(r2.ok, '真锅和应可升变入场：' + (r2.error || ''));
    const wa2 = g2.me('P1').field[0];
    ok(wa2 && wa2.cardId === 'x_keion_2' && wa2.atk === 40 && wa2.hpMax === 40, '空场升变入场唯一最高：40/40，实际 ' + (wa2 && (wa2.atk + '/' + wa2.hpMax)));
    ok(g2.me('P1').hand.length === h2 - 1 && g2.me('P1').ap === 3, '升变入场不抽牌且不耗行动点，实际手牌 +' + (g2.me('P1').hand.length - h2) + '、AP ' + g2.me('P1').ap);
    const g3 = fresh(); put(g3, 'P1', 'u_yan_1', 0); const m3 = put(g3, 'P1', 'u_yan_1', 1); g3.me('P1').ap = 3; const h3 = g3.me('P1').hand.length + 1;
    const r3 = g3.action('P1', { type: 'upgrade', hand: giveHand(g3, 'P1', 'x_keion_2'), materials: [m3.uid], slot: 1 });
    ok(r3.ok, '仅Ⅰ级在场时真锅和可升变入场：' + (r3.error || ''));
    const wa3 = g3.me('P1').field[1];
    ok(wa3 && wa3.atk === 40 && wa3.hpMax === 40 && g3.me('P1').hand.length === h3 - 1, '仅Ⅰ在场仍唯一最高 40/40 且升变不抽牌，实际 ' + (wa3 && (wa3.atk + '/' + wa3.hpMax)));
    const g4 = fresh(); put(g4, 'P1', 'x_keion_5', 0); put(g4, 'P1', 'x_keion_4', 1); g4.me('P1').ap = 3; const h4 = g4.me('P1').hand.length + 1; // 场上有 ≥2 单位/装置：可直出（耗 1 AP、抽 1 张），非唯一最高无 +20/+20；同场景升变不抽
    const r4 = g4.action('P1', { type: 'deploy', hand: giveHand(g4, 'P1', 'x_keion_2'), slot: 2 });
    ok(r4.ok, '己方有 ≥2 单位时真锅和可直接部署：' + (r4.error || ''));
    const wa4 = g4.me('P1').field[2];
    ok(wa4 && wa4.cardId === 'x_keion_2' && g4.me('P1').ap === 2 && g4.me('P1').hand.length === h4 && wa4.atk === 20 && wa4.hpMax === 20,
      '直出：耗 1 AP、抽 1 张（手牌 -1+1）；非唯一最高无 +20/+20（20/20），实际 ' + (wa4 && (wa4.atk + '/' + wa4.hpMax)) + ' AP' + g4.me('P1').ap + ' 手牌 ' + g4.me('P1').hand.length + '/' + h4);
    const g5 = fresh(); put(g5, 'P1', 'x_keion_5', 0); const mm5 = put(g5, 'P1', 'u_yan_1', 1); g5.me('P1').ap = 3; const h5 = g5.me('P1').hand.length + 1;
    const r5 = g5.action('P1', { type: 'upgrade', hand: giveHand(g5, 'P1', 'x_keion_2'), materials: [mm5.uid], slot: 1 });
    ok(r5.ok, '非唯一最高时真锅和也可升变：' + (r5.error || ''));
    const wa5 = g5.me('P1').field[1];
    ok(wa5 && wa5.atk === 20 && wa5.hpMax === 20 && g5.me('P1').hand.length === h5 - 1, '同场景升变：不抽牌、无 +20/+20，实际 ' + (wa5 && (wa5.atk + '/' + wa5.hpMax)));
    // 装置计入：与Ⅱ级装置并列不算唯一最高；有 ≥2 装置即可直出
    const g6 = fresh(); const wd6 = put(g6, 'P1', 'x_keion_2', 0); device(g6, 'P1', 'x_gqux_7'); // 浮游炮 Ⅱ 装置
    ok(wd6.atk === 20 && wd6.hpMax === 20, '与同等级装置并列不算唯一最高：无 +20/+20，实际 ' + wd6.atk + '/' + wd6.hpMax);
    const g7 = fresh(); device(g7, 'P1', 'x_gqux_7'); g7.me('P1').ap = 3; const h7 = g7.me('P1').hand.length + 1;
    const r7 = g7.action('P1', { type: 'deploy', hand: giveHand(g7, 'P1', 'x_keion_2'), slot: 0 });
    const wa7 = g7.me('P1').field[0];
    ok(r7.ok && wa7 && wa7.atk === 20 && wa7.hpMax === 20 && g7.me('P1').ap === 2 && g7.me('P1').hand.length === h7,
      '己方仅 Ⅱ 装置时也可直出：耗 1 AP、抽 1 张；并列无 +20/+20，实际 ' + (wa7 && (wa7.atk + '/' + wa7.hpMax)) + ' AP' + g7.me('P1').ap);
    const g8 = fresh(); const w8 = put(g8, 'P1', 'x_keion_2', 0); ok(w8.atk === 40 && w8.hpMax === 40, '唯一最高：40/40'); // 动态光环：随场上变化实时增减
    const ally8 = put(g8, 'P1', 'x_keion_4', 1); ok(w8.atk === 20 && w8.hpMax === 20, '其它 ≥2 单位在场后失去 +20/+20，实际 ' + w8.atk + '/' + w8.hpMax);
    g8.me('P1').field[1] = null; ally8.dead = true; g8.recalcAll(); ok(w8.atk === 40 && w8.hpMax === 40, '其它单位离场后恢复 +20/+20，实际 ' + w8.atk + '/' + w8.hpMax);
  }
  console.log('— keion-07：中野梓 —');
  {
    const dep = (setup) => { const g = fresh(); if (setup) setup(g); const u = g.makeUnit('x_keion_3', 'P1'); g.beginDeploy('P1', u, { slot: g.me('P1').field.length, device: false, ascend: false, log: '' }); return { g, az: u }; }; // 唯一最高（含装置）→ 部署时迅速且无光环；同级/≥Ⅲ装置同场 → 不迅速、+20/+20；之后光环动态、迅速不补不撤
    const a1 = dep(); ok(a1.az.kw.swift === true && a1.az.atk === 30 && a1.az.hpMax === 30, '空场部署中野梓：唯一最高获迅速、无 +20/+20（30/30），实际 ' + a1.az.atk + '/' + a1.az.hpMax);
    const a2 = dep((g) => put(g, 'P1', 'x_keion_4', 0));
    ok(!a2.az.kw.swift && a2.az.atk === 50 && a2.az.hpMax === 50, '同级同场部署：不迅速、有 +20/+20（50/50），实际 ' + a2.az.atk + '/' + a2.az.hpMax);
    const a3 = dep((g) => device(g, 'P1', 'x_gqux_11'));
    ok(!a3.az.kw.swift && a3.az.atk === 50 && a3.az.hpMax === 50, '≥Ⅲ 装置同场部署：装置计入唯一最高 → 不迅速、有 +20/+20，实际 ' + a3.az.atk + '/' + a3.az.hpMax);
    const a4 = dep((g) => device(g, 'P1', 'x_gqux_7'));
    ok(a4.az.kw.swift === true && a4.az.atk === 30, 'Ⅱ 装置不阻断唯一最高：获迅速、无 +20/+20，实际 ' + a4.az.atk);
    const gd = fresh(); gd.beginDeploy('P1', gd.makeUnit('x_keion_3', 'P1'), { slot: 0, device: false, ascend: false, log: '' }); const az = gd.me('P1').field[0], ally = put(gd, 'P1', 'x_keion_4', 1);
    ok(az.kw.swift === true && az.atk === 50 && az.hpMax === 50, '之后同级单位入场：光环 +20/+20，迅速保留，实际 ' + az.atk + '/' + az.hpMax);
    gd.me('P1').field[1] = null; ally.dead = true; gd.recalcAll(); ok(az.atk === 30 && az.hpMax === 30 && az.kw.swift === true, '同级离场：光环撤销回 30/30，迅速仍保留');
    const gn = fresh(); const dn = device(gn, 'P1', 'x_gqux_11'); gn.beginDeploy('P1', gn.makeUnit('x_keion_3', 'P1'), { slot: 0, device: false, ascend: false, log: '' }); const azn = gn.me('P1').field[0];
    dn.dead = true; gn.recalcAll(); ok(azn.kw.swift !== true && azn.atk === 30 && azn.hpMax === 30, '非唯一最高部署后装置离场：不补迅速、光环撤销（30/30）');
    const lower = [['己方单位', (g) => put(g, 'P1', 'u_yan_1', 1)], ['己方装置', (g) => device(g, 'P1', 'x_gqux_7')], ['敌方单位', (g) => put(g, 'P2', 'u_yan_1', 0)], ['敌方装置', (g) => device(g, 'P2', 'x_gqux_7')]]; // 强制结束手选：仅双方攻击更低者（含己方/装置）入池，可跳过，待选不换人；选后压 1 层并换人
    lower.forEach(([label, setup]) => {
      const g = fresh({ interactive: true }); const azl = put(g, 'P1', 'x_keion_3', 0); const tgt = setup(g);
      ok(g.forcedEndTurn('P1') === 'suspended' && g.me('P1').pending[0] && g.me('P1').pending[0].maxAtk === azl.atk && g.active === 'P1' && g.turn === 1,
        '中野梓强制结束手选挂起（' + label + '候选/上限 ' + azl.atk + '），待选不换人');
      const pk = g.action('P1', { type: 'suppressPick', uid: tgt.uid });
      ok(pk.ok && tgt.suppress === 1 && g.me('P1').pending.length === 0 && g.active === 'P2' && g.turn === 2, label + '攻击低于梓可被手选压 1 层并换人' + (pk.ok ? '' : '：' + pk.error));
    });
    const gi = fresh({ interactive: true }); const azi = put(gi, 'P1', 'x_keion_3', 0), val = put(gi, 'P1', 'u_yan_1', 1);
    const same = put(gi, 'P2', 'x_keion_4', 0), higher = put(gi, 'P2', 'u_mad_6', 1), uns = put(gi, 'P2', 'u_yan_1', 2), hid = put(gi, 'P2', 'u_ying_1', 3);
    uns.kw.unsuppressible = true; gi.forcedEndTurn('P1');
    [same, higher, uns, hid, azi].forEach((u) => ok(!gi.action('P1', { type: 'suppressPick', uid: u.uid }).ok && gi.me('P1').pending.length === 1, '不入池/不可选：' + u.name + ' 应被拒绝且保留待选'));
    const sk = gi.action('P1', { type: 'suppressPick', skip: true });
    ok(sk.ok && gi.me('P1').pending.length === 0 && gi.active === 'P2' && gi.turn === 2 && same.suppress === 0, '可跳过手选并正常换人，无单位被压');
    const gx = fresh(); put(gx, 'P1', 'x_keion_3', 0); put(gx, 'P2', 'x_keion_6', 0); const hx = put(gx, 'P2', 'u_ying_1', 1); const ux = put(gx, 'P2', 'u_yan_1', 2);
    ux.kw.unsuppressible = true;
    ok(gx.forcedEndTurn('P1') === 'done' && gx.me('P1').pending.length === 0 && hx.suppress === 0 && ux.suppress === 0 && gx.active === 'P2' && gx.turn === 2, '不可压制/隐匿不入池：无候选时自动跳过并换人');
    const gy = fresh(); put(gy, 'P1', 'x_keion_3', 0); const ly = put(gy, 'P2', 'u_yan_1', 0); const ry = gy.action('P1', { type: 'endTurn' });
    ok(ry.ok && ly.suppress === 0 && gy.me('P1').pending.length === 0 && gy.active === 'P2' && gy.turn === 2, '自然结束回合不触发中野梓强制结束压制');
  }
  console.log('— keion-09：平泽唯 —');
  {
    const g = fresh(); const wei = put(g, 'P1', 'x_keion_7', 0); // 装置计入 n、装置吃光环/免疫；跌破阈值撤销后恢复
    const d3 = device(g, 'P1', 'x_gqux_11'), d2 = device(g, 'P1', 'x_gqux_7');
    ok(wei.atk === 70 && wei.hpMax === 70, '装置计入 n（唯+Ⅲ装置=2）：唯 50→70/+20，实际 ' + wei.atk + '/' + wei.hpMax);
    ok(d3.atk === 60 && d3.hpMax === 60 && d2.atk === 30 && d2.hpMax === 40, '装置获得光环：Ⅲ装置 40→60、Ⅱ装置 10→30（不计 n 仍吃 +20），实际 ' + d3.atk + '/' + d2.atk);
    const g2 = fresh(); const w2 = put(g2, 'P1', 'x_keion_7', 0); const e1 = device(g2, 'P1', 'x_gqux_11');
    ok(w2.atk === 70 && !w2.kw.immuneCmd && !e1.kw.immuneCmd, 'n=2：+20/+20，未达阈值无免疫，实际 ' + w2.atk);
    const e2 = device(g2, 'P1', 'x_gqux_12');
    ok(w2.atk === 80 && w2.hpMax === 80 && e1.atk === 70 && e2.atk === 90, '增至 n=3：全体含装置 +30/+30（唯80、Ⅲ装置70、Ⅴ装置90），实际 ' + w2.atk + '/' + e1.atk + '/' + e2.atk);
    ok(w2.kw.immuneCmd && e1.kw.immuneCmd && e2.kw.immuneCmd, 'n=3：唯与装置全体获得指令免疫');
    e2.dead = true; g2.recalcAll();
    ok(!w2.kw.immuneCmd && !e1.kw.immuneCmd, '跌破阈值（n=2）：唯与装置免疫撤销'); ok(w2.atk === 70 && e1.atk === 60, '跌破阈值后光环回到 +20/+20（唯70、装置60），实际 ' + w2.atk + '/' + e1.atk);
    e2.dead = false; g2.recalcAll();
    ok(w2.kw.immuneCmd && e1.kw.immuneCmd && e2.kw.immuneCmd && w2.atk === 80, '回到 n=3：免疫与 +30/+30 恢复');
    const g3 = fresh(); put(g3, 'P1', 'x_keion_4', 0); put(g3, 'P1', 'x_keion_5', 1); const w3 = put(g3, 'P1', 'x_keion_7', 2); const dv3 = device(g3, 'P1', 'x_gqux_11'); const al3 = g3.me('P1').field[0]; // 修复目标含装置：强制结束且 n≥3 才回满己方全体含装置
    w3.dmg = 30; al3.dmg = 10; dv3.dmg = 15; ok(g3.forcedEndTurn('P1') === 'done' && w3.hp === w3.hpMax && al3.hp === al3.hpMax && dv3.hp === dv3.hpMax, '强制结束且 n≥3：修复己方全体含装置（唯/单位/装置回满）');
    const g4 = fresh(); const w4 = put(g4, 'P1', 'x_keion_7', 0); const dv4 = device(g4, 'P1', 'x_gqux_11'); w4.dmg = 20; dv4.dmg = 10; g4.forcedEndTurn('P1');
    ok(w4.hp !== w4.hpMax && dv4.hp !== dv4.hpMax, '强制结束但 n<3：不修复（唯/装置仍带伤害）');
  }
  console.log('— keion-10：平泽忧 —');
  {
    const g = fresh(); const yu = put(g, 'P1', 'x_keion_8', 0); const foe = put(g, 'P2', 'u_yan_1', 0, 100); g.me('P1').ap = 5; // 攻击后：含忧自己、含同归于尽阵亡的攻击者（只要忧在场）；每张忧各 +1 AP；忧阵亡不触发
    const r = g.action('P1', { type: 'attack', uid: yu.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok && g.me('P1').ap === 5, '忧自己攻击：耗 1 AP 后忧自己 +1 AP 抵消，实际 ' + g.me('P1').ap);
    const g2 = fresh(); const ay = put(g2, 'P1', 'u_yan_1', 0); put(g2, 'P1', 'x_keion_8', 1); put(g2, 'P1', 'x_keion_8', 2); const f2 = put(g2, 'P2', 'u_yan_1', 0, 100); g2.me('P1').ap = 5;
    g2.action('P1', { type: 'attack', uid: ay.uid, target: { kind: 'unit', uid: f2.uid } });
    ok(g2.me('P1').ap === 6, '两张忧各 +1 AP：攻击耗 1 后净 +1（5→6），实际 ' + g2.me('P1').ap);
    const g3 = fresh(); const a3 = put(g3, 'P1', 'u_yan_1', 0); put(g3, 'P1', 'x_keion_8', 1); const d3 = put(g3, 'P2', 'u_sen_4', 0, 100); g3.me('P1').ap = 5;
    g3.action('P1', { type: 'attack', uid: a3.uid, target: { kind: 'unit', uid: d3.uid } });
    ok(a3.dead && g3.me('P1').ap === 5, '攻击者同归于尽阵亡仍触发忧 +1 AP（耗 1 净 0），实际 AP ' + g3.me('P1').ap);
    const g4 = fresh(); const y4 = put(g4, 'P1', 'x_keion_8', 0); const d4 = put(g4, 'P2', 'u_sen_4', 0, 100); y4.dmg = 45; g4.recalcAll(); g4.me('P1').ap = 5;
    const r4 = g4.action('P1', { type: 'attack', uid: y4.uid, target: { kind: 'unit', uid: d4.uid } });
    ok(r4.ok && y4.dead && g4.me('P1').ap === 4, '忧阵亡不触发自身 +1 AP（耗 1 无回复），实际 AP ' + g4.me('P1').ap);
    const g5 = fresh(); const al5 = put(g5, 'P1', 'x_keion_4', 0); const dv5 = device(g5, 'P1', 'x_gqux_11'); // 强制结束：每张忧各给己方全体含装置 +10/+10 可叠加；自然结束不触发
    g5.applyEffect('P1', null, { op: 'deployToken', cid: 'x_keion_8' }, {}); g5.applyEffect('P1', null, { op: 'deployToken', cid: 'x_keion_8' }, {});
    g5.forcedEndTurn('P1');
    ok(al5.atk === 50 && al5.hpMax === 50 && dv5.atk === 60 && dv5.hpMax === 60, '强制结束两张忧各给己方全体含装置 +10/+10 可叠加（+20）：单位50、装置60，实际 ' + al5.atk + '/' + dv5.atk);
    const yus = g5.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8');
    ok(yus.length === 2 && yus.every((u) => u.atk === 70 && u.hpMax === 70), '两张忧自身也各叠加 +20/+20（50→70），实际 ' + yus.map((u) => u.atk).join(','));
    const g6 = fresh(); const al6 = put(g6, 'P1', 'x_keion_4', 0); const dv6 = device(g6, 'P1', 'x_gqux_11'); put(g6, 'P1', 'x_keion_8', 1);
    g6.action('P1', { type: 'endTurn' });
    ok(al6.atk === 30 && dv6.atk === 40 && g6.me('P1').field[1].atk === 50, '自然结束回合不触发忧（单位/装置/忧均无 +10/+10）');
  }
  console.log('— keion-13：滑滑蛋 —');
  {
    const g = fresh(); const foeDev = device(g, 'P2', 'x_gqux_7');
    put(g, 'P1', 'x_keion_1', 0);                       // 小佐和：己方单位部署后 +10/+10
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: foeDev.uid } });
    ok(r.ok, '滑滑蛋应能选装置为目标：' + (r.error || '')); ok(foeDev.stunned === true && g.me('P1').ap === 6, '目标装置被眩晕 1 回合；费用 3（AP 9→6），实际 AP ' + g.me('P1').ap);
    const m1 = put(g, 'P1', 'u_yan_1', 1), m2 = put(g, 'P1', 'u_yan_1', 2); g.me('P1').ap = 9;
    const up = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_gqux_11'), materials: [m1.uid, m2.uid], slot: 1 });
    ok(up.ok, '之后应能升变出装置：' + (up.error || ''));
    const dev = g.me('P1').devices.find((d) => d.cardId === 'x_gqux_11');
    ok(dev && dev.atkMod === 30, '之后部署的装置 +20/+20（临时部署加成）+ 小佐和 +10/+10，实际 atkMod ' + (dev && dev.atkMod));
    g.me('P1').ap = 9;
    const dep = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_yan_1'), slot: 1 }); const unit = g.me('P1').field[1];
    ok(dep.ok, '之后应能部署单位：' + (dep.error || '')); ok(unit.atkMod === 30, '之后部署的单位 +20/+20（临时部署加成）+ 小佐和 +10/+10，实际 atkMod ' + unit.atkMod);
    g.me('P1').ap = 0; g.endTurn('P1');
    ok(unit.atkMod === 30 && dev.atkMod === 30, '第一个己方回合结束时加成仍在（持续到下个己方回合结束）');
    g.endTurn('P1');
    ok(unit.atkMod === 10 && dev.atkMod === 10, '下个己方回合结束时临时加成失效（只剩小佐和 +10/+10），实际 ' + unit.atkMod + '/' + dev.atkMod);
    const g2 = fresh(); const foe2 = put(g2, 'P2', 'u_yan_1', 0, 100); g2.me('P1').ap = 9; // 强制结束也算一次己方回合结束：连续两次强制结束后失效
    g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: foe2.uid } });
    g2.me('P1').ap = 9; g2.action('P1', { type: 'deploy', hand: giveHand(g2, 'P1', 'u_yan_1'), slot: 0 });
    const unit2 = g2.me('P1').field[0];
    ok(unit2.atkMod === 20, '滑滑蛋之后部署的单位 +20/+20，实际 atkMod ' + unit2.atkMod);
    g2.me('P1').ap = 0; g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_keion_ct1') });
    ok(unit2.atkMod === 30 && g2.me('P1').deployBuff.left === 1, '第一次强制结束只走 1 个己方回合：加成仍在，实际 atkMod ' + unit2.atkMod);
    g2.action('P2', { type: 'endTurn' }); g2.me('P1').ap = 0;
    const before2 = unit2.atkMod;
    g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_keion_ct1') });
    ok(unit2.atkMod === before2 - 20 + 10 && !g2.me('P1').deployBuff, '第二次强制结束时临时加成失效（-20，只剩茶2 的 +10），实际 atkMod ' + unit2.atkMod);
    const g3 = fresh(); put(g3, 'P1', 'x_keion_1', 0); device(g3, 'P1', 'x_gqux_12'); // Ⅴ 在场：立即召回 1 张忧并入场（不耗 AP、不看配方、不占槽）
    const foe3 = put(g3, 'P2', 'u_yan_1', 0, 100); g3.me('P1').ap = 9;
    const i3 = giveHand(g3, 'P1', 'x_keion_c3'); const h3 = g3.me('P1').hand.length, d3 = g3.me('P1').deck.length;
    const r3 = g3.action('P1', { type: 'command', hand: i3, target: { side: 'foe', uid: foe3.uid } });
    ok(r3.ok && g3.me('P1').ap === 6, '滑滑蛋只扣 3 AP（召回忧不耗 AP），实际 ' + g3.me('P1').ap);
    ok(g3.me('P1').hand.length === h3 - 1 && g3.me('P1').deck.length === d3, '忧是生成的：不消耗手牌与牌库，实际手牌 +' + (g3.me('P1').hand.length - h3) + '、牌库 +' + (g3.me('P1').deck.length - d3));
    const yu3 = g3.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8');
    ok(yu3.length === 1, 'Ⅴ 在场：立即召回 1 张忧并入场，实际 ' + yu3.length);
    ok(yu3[0].atkMod === 30 && yu3[0].hpMod === 30, '忧入场即带 +20/+20（临时部署加成）与小佐和 +10/+10，实际 ' + yu3[0].atkMod + '/' + yu3[0].hpMod);
    const g4 = fresh(); put(g4, 'P1', 'x_keion_1', 0); put(g4, 'P1', 'u_yan_1', 1); put(g4, 'P1', 'u_yan_1', 2); // 三个部署槽都满时忧仍然入场（不占槽）；Ⅴ 不在场不生成；Ⅴ 为单位同样触发
    device(g4, 'P1', 'x_gqux_12'); const foe4 = put(g4, 'P2', 'u_yan_1', 0, 100); g4.me('P1').ap = 9;
    g4.action('P1', { type: 'command', hand: giveHand(g4, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: foe4.uid } });
    ok(g4.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8').length === 1, '三个部署槽都满时忧仍入场（不占槽）');
    const g5 = fresh(); const foe5 = put(g5, 'P2', 'u_yan_1', 0, 100); g5.me('P1').ap = 9;
    g5.action('P1', { type: 'command', hand: giveHand(g5, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: foe5.uid } });
    ok(g5.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8').length === 0, 'Ⅴ 不在场时不生成忧');
    const g6 = fresh(); put(g6, 'P1', 'x_keion_7', 0); const foe6 = put(g6, 'P2', 'u_yan_1', 0, 100); g6.me('P1').ap = 9;
    g6.action('P1', { type: 'command', hand: giveHand(g6, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: foe6.uid } });
    const yu6 = g6.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8');
    ok(yu6.length === 1 && yu6[0].atkMod === 20, 'Ⅴ 为单位（唯）时同样召回忧（带 +20/+20），实际 ' + yu6.length);
    const g7 = fresh(); g7.applyEffect('P1', null, { op: 'recallDeploy', cid: 'x_keion_8', count: 3 }, {});
    ok(g7.me('P1').field.filter((u) => u && u.cardId === 'x_keion_8').length === 3, 'recallDeploy 一次可召回多张忧');
    // 眩晕默认 1 回合：到敌方回合结束时解除（装置与单位同一套到期清算）
    const gs = fresh(); const sd = device(gs, 'P2', 'x_gqux_7'); gs.me('P1').ap = 9;
    gs.action('P1', { type: 'command', hand: giveHand(gs, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: sd.uid } });
    gs.action('P1', { type: 'endTurn' });
    ok(sd.stunned === true, '眩晕在敌方回合期间仍生效');
    gs.action('P2', { type: 'endTurn' });
    ok(sd.stunned === false, '眩晕默认 1 回合：敌方回合结束后解除');
    // 新同种子实例 restore(快照) 后：临时部署加成（纯数据）仍按己方回合倒数，装置上的也要撤且 atk 同步
    const g8 = fresh(); put(g8, 'P1', 'x_keion_1', 0); device(g8, 'P1', 'x_gqux_12'); const foe8 = put(g8, 'P2', 'u_yan_1', 0, 100);
    g8.me('P1').ap = 9;
    g8.action('P1', { type: 'command', hand: giveHand(g8, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: foe8.uid } });
    const ma8 = put(g8, 'P1', 'u_yan_1', 1), mb8 = put(g8, 'P1', 'u_yan_1', 2); g8.me('P1').ap = 9;
    g8.action('P1', { type: 'upgrade', hand: giveHand(g8, 'P1', 'x_gqux_11'), materials: [ma8.uid, mb8.uid], slot: 1 });
    const dev8 = g8.me('P1').devices.find((d) => d.cardId === 'x_gqux_11');
    ok(dev8 && dev8.atkMod === 30, '快照前：装置带临时 +20 与小佐和 +10，实际 atkMod ' + (dev8 && dev8.atkMod));
    const snap8 = g8.snapshot(), rec8 = g8.record();
    const d8 = (id) => ({ id, name: id, units: [['u_yan_1', 30]], commands: [], desc: '' });
    const x8 = new Game({ p1: 'A', p2: 'B', deckP1: d8('a'), deckP2: d8('b'), seed: rec8.seed, config: rec8.config });
    x8.restore(snap8); // 全新实例从快照恢复（此时没有任何包装 / 访问器）
    const dev8r = x8.me('P1').devices.find((d) => d.cardId === 'x_gqux_11');
    ok(x8.me('P1').deployBuff && x8.me('P1').deployBuff.left === 2 && dev8r && dev8r.atkMod === 30,
      '新同种子实例恢复后：部署加成 left=2、装置仍带临时 +20 与小佐和 +10，实际 ' + (dev8r && dev8r.atkMod));
    x8.me('P1').ap = 0; x8.endTurn('P1'); x8.endTurn('P1');
    ok(dev8r.atkMod === 10 && dev8r.atk === dev8r.baseAtk + 10, '新实例恢复后两次己方回合结束：装置临时加成撤销且 atk 同步重算（只剩小佐和 +10），实际 atkMod ' + dev8r.atkMod + '、atk ' + dev8r.atk);
  }
};
