'use strict';
/**
 * engine/game/feast.js — 雏见泽症候群（feast）：双方依次弃御灶神并逐张选择己方单位/装置承受伤害
 *
 * 这些方法由 picks.js 合并导出，随 engine.js 装配到 Game.prototype 上。
 */
const { fail, zoneEntry } = require('../shared');

module.exports = {

  // 连续推进：按 order 顺序逐方弃光御灶神再按张数结算；需要真人多选时挂 _pause 返回 'paused'
  feastStep(state) {
    const order = state.order || ['P1', 'P2'];
    const value = state.value == null ? 20 : state.value;
    while (state.oi < order.length) {
      const q = order[state.oi];
      const qp = this.me(q);
      const src = { owner: q, name: '御灶神' };
      if (state.left == null) {
        let n = 0;
        for (let i = qp.hand.length - 1; i >= 0; i--) {
          const card = qp.hand[i];
          if (!card || card.cid !== state.cid) continue;
          qp.hand.splice(i, 1);
          qp.discard.push(zoneEntry(card));
          n += 1;
          this.fireCard(q, card.cid, 'onDiscard');
          this.fireCard(q, card.cid, 'onDiscarded');
          this.notifyDiscard(q);
        }
        this.log(`${qp.name} 弃掉 ${n} 张御灶神，结算 ${n} 次。`);
        state.left = n;
      }
      while (state.left > 0) {
        const list = this.fieldUnits(q).filter((u) => u && !u.dead);
        if (!list.length) {
          this.damagePlayer(q, 1, src);
        } else if (list.length === 1) {
          this.damageUnit(list[0], value, { defer: true, source: src });
          this.sweepDead();
          this.recalcAll();
        } else if (this.isHuman(q)) {
          this._pause = {
            kind: 'feastPick', forPid: q, q, uids: list.map((u) => u.uid),
            left: state.left, order, oi: state.oi, cid: state.cid, value,
            reason: `雏见泽症候群：${qp.name} 选择 1 个己方单位或装置承受 ${value} 伤害`
          };
          return 'paused';
        } else {
          const one = list[this.rng.int(list.length)];
          this.damageUnit(one, value, { defer: true, source: src });
          this.sweepDead();
          this.recalcAll();
        }
        state.left -= 1;
      }
      state.oi += 1;
      state.left = null;
    }
    return 'done';
  },


  /* 雏见泽症候群：被弃御灶神的主人选择己方单位/装置承受伤害（不可跳过）；
   * 选完继续推进其余待选，全部完成后由 resumeCommandFromItem 收尾指令 */
  doFeastPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'feastPick');
    if (!item) fail('现在没有要选择的己方单位');
    if (a.skip === true) fail('这个效果不能跳过');
    const uid = String(a.uid);
    const u = this.fieldUnits(pid).find((x) => x && !x.dead && String(x.uid) === uid);
    if (!u || (Array.isArray(item.uids) && item.uids.indexOf(uid) < 0)) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    const q = item.q || pid;
    const value = item.value == null ? 20 : item.value;
    this.log(`${p.name} 的御灶神对 ${u.name} 造成 ${value} 伤害。`);
    this.damageUnit(u, value, { defer: true, source: { owner: q, name: '御灶神' } });
    this.sweepDead();
    this.recalcAll();
    const res = this.feastStep({
      cid: item.cid, value, order: item.order, oi: item.oi,
      left: Math.max(0, (item.left || 1) - 1)
    });
    const cmdPid = (item.cmd && item.cmd.pid) || pid;
    if (res === 'done') return this.resumeCommandFromItem(cmdPid, item);
    const pauser = this._pause;
    this._pause = null;
    this.pushPending(pauser.forPid || cmdPid, Object.assign({
      reason: pauser.reason || '选择', cmd: item.cmd, rest: item.rest || [],
      chosenUid: item.chosenUid || null, chosenLevel: item.chosenLevel || 0,
      chosenCardId: item.chosenCardId || null, chosenName: item.chosenName || ''
    }, pauser));
    return { ok: true };
  }
};
