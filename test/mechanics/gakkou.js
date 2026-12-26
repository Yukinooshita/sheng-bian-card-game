'use strict';

/** 学院孤岛：三选一加入手牌可跳过（chooseOneOf skip / addOneOfPick canSkip） */
module.exports = function run(t) {
  const { ok, fresh, DB } = t;
  const { Game } = require('../../engine/engine');
  const pickCids = ['x_blackrock_6', 'x_blackrock_7', 'u_yan_1'];
  const cid = 'x_test_gakkou_pick';
  DB.cards[cid] = {
    id: cid, name: '三选一测试', type: 'command', cost: 0, text: '从三张里选 1 张加入手牌，或跳过',
    effects: [{ op: 'chooseOneOf', cids: pickCids, skip: true, reason: '三选一' }]
  };

  console.log('— 学院孤岛：三选一加入手牌可跳过 —');
  {
    // 真人：挂起带 canSkip 的 addOneOfPick；skip 不加牌并继续收尾指令
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid, uses: 0 }]; g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: 0 });
    const pend = g.me('P1').pending[0];
    ok(r.ok && pend && pend.kind === 'addOneOfPick' && pend.canSkip === true, '真人三选一应挂起带 canSkip 的 addOneOfPick，实际 ' + JSON.stringify(pend));
    ok(pend.cids.join(',') === pickCids.join(',') && pend.reason === '三选一', '待选应保留全部候选与原因');
    // 待选可 JSON 快照 / 回放：回滚后 canSkip 与候选不变
    const snap = g.snapshot();
    g.restore(snap);
    const back = g.me('P1').pending[0];
    ok(back && back.canSkip === true && back.cids.join(',') === pickCids.join(','), '快照回滚后待选应保留 canSkip 与候选');
    const handBefore = g.me('P1').hand.length;
    const sk = g.action('P1', { type: 'addOneOfPick', skip: true });
    ok(sk.ok && g.me('P1').hand.length === handBefore && !g.me('P1').hand.some((h) => pickCids.indexOf(h.cid) >= 0), '跳过时不应加入任何候选牌');
    ok(g.me('P1').pending.length === 0 && g.me('P1').discard.indexOf(cid) >= 0, '跳过后应清空待选并把指令收尾进弃牌区');
    ok((g.me('P1').commandUses[cid] || 0) === 1, '跳过后指令应计 1 次使用');
    // 选一张则照常加入手牌并收尾指令
    const g2 = fresh({ interactive: true });
    g2.me('P1').hand = [{ cid, uses: 0 }]; g2.me('P1').ap = 9;
    ok(g2.action('P1', { type: 'command', hand: 0 }).ok, '真人三选一应能正常使用指令');
    const pick = g2.action('P1', { type: 'addOneOfPick', cid: 'x_blackrock_6' });
    ok(pick.ok && g2.me('P1').hand.some((h) => h.cid === 'x_blackrock_6') && g2.me('P1').discard.indexOf(cid) >= 0 && g2.me('P1').pending.length === 0, '选定候选应加入手牌并收尾指令');
  }
  {
    // 非 skip 条目（暴走）拒绝 skip；原二选一行为不变
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: 0 });
    const pend = g.me('P1').pending[0];
    ok(r.ok && pend && pend.kind === 'addOneOfPick' && pend.canSkip === false, '暴走二选一挂起时不带 canSkip');
    const sk = g.action('P1', { type: 'addOneOfPick', skip: true });
    ok(!sk.ok && /不能跳过/.test(sk.error) && g.me('P1').pending.length === 1 && g.me('P1').hand.length === 0, '不可跳过的条目应拒绝 skip 且保留待选');
    const pick = g.action('P1', { type: 'addOneOfPick', cid: 'x_blackrock_7' });
    ok(pick.ok && g.me('P1').hand.some((h) => h.cid === 'x_blackrock_7') && g.me('P1').pending.length === 0, '暴走原二选一仍应加入所选牌并清空待选');
  }
  {
    // 非交互：skip: true 也只随机拿 1 张，不产生 pending；同种子一致
    const mk = (seed) => {
      const d = (id) => ({ id, name: id, units: [['u_yan_1', 30]], commands: [], desc: '' });
      const x = new Game({ p1: 'A', p2: 'B', deckP1: d('a'), deckP2: d('b'), seed, config: {} });
      x.first = 'P1'; x.active = 'P1';
      x.action('P1', { type: 'mulligan', cards: [] }); x.action('P2', { type: 'mulligan', cards: [] });
      x.me('P1').hand = [{ cid, uses: 0 }]; x.me('P1').ap = 9;
      const rr = x.action('P1', { type: 'command', hand: 0 });
      return { ok: rr.ok, got: x.me('P1').hand.map((h) => h.cid), pend: x.me('P1').pending.length };
    };
    const a1 = mk(2468); const a2 = mk(2468);
    ok(a1.ok && a1.got.length === 1 && pickCids.indexOf(a1.got[0]) >= 0 && a1.pend === 0, '非交互应随机加入 1 张候选且不产生 pending，实际 ' + JSON.stringify(a1));
    ok(a1.got.join(',') === a2.got.join(','), '同种子下随机加入的牌应一致');
  }
  delete DB.cards[cid];
};
