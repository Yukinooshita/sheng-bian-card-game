'use strict';
/**
 * 寒蝉鸣泣之时批次 B4 断言：
 *   08 雏见泽症候群：施放者先/对方后、御灶神主人选择、来源、收尾结束回合、快照
 *   09 永久加成随牌实体跨区域（carry）
 *   10 前原圭一：洗牌/失命 carry 成长与弃掉时回血
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const SH = require('../../engine/shared');
  const cardOf = (x) => (x && typeof x === 'object' ? (x.cid != null ? x.cid : x.cardId) : x);
  const countIn = (list, cid) => list.filter((x) => cardOf(x) === cid).length;
  const buffCarry = (g, pid, u, atk, hp) => g.applyEffect(pid, u, { op: 'buff', atk, hp, target: 'self', carry: true }, {});

  /* ================= 08 雏见泽症候群 ================= */
  console.log('— 寒蝉 B4：雏见泽症候群顺序 / 来源 / 结束回合 —');
  {
    const g = fresh(); g.active = 'P2';
    g.me('P2').ap = 9;
    g.me('P2').hand = [{ cid: 'x_higurashi_c3', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }];
    g.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    const p1u = put(g, 'P1', 'u_yan_1', 0, 100);
    const p2u1 = put(g, 'P2', 'u_yan_1', 0, 100);
    const p2u2 = put(g, 'P2', 'u_yan_1', 1, 100);
    const seq = [];
    const origFire = g.fireCard;
    g.fireCard = function (pid, cid, hook) { if (cid === 'x_higurashi_ct1' && hook === 'onDiscarded') seq.push('discard:' + pid); return origFire.apply(this, arguments); };
    const origDmg = g.damageUnit;
    g.damageUnit = function (u, amt) { if (u && amt === 20) seq.push('hit:' + u.owner); return origDmg.apply(this, arguments); };
    const r = g.action('P2', { type: 'command', hand: 0 });
    ok(r.ok, 'P2 应能施放雏见泽症候群：' + (r.error || ''));
    ok(seq.join(',') === 'discard:P2,discard:P2,hit:P2,hit:P2,discard:P1,hit:P1',
      '应 P2 先弃/结算再 P1，实际 ' + seq.join(','));
    ok(p1u.dmg === 20, 'P1 唯一单位应受 20 伤害，实际 ' + p1u.dmg);
    ok(p2u1.dmg + p2u2.dmg === 40, 'P2 两张御灶神共应结算 40 伤害，实际 ' + (p2u1.dmg + p2u2.dmg));
    ok(g.me('P2').commandUses['x_higurashi_c3'] === 1 && countIn(g.me('P2').discard, 'x_higurashi_c3') === 1, '指令应计次并进弃牌区');
    ok(g.active === 'P1' && g.turn === 2, '正常结束回合应切到 P1 并进入下一回合，实际 ' + g.active + '/' + g.turn);
    ok(g.me('P2').hand.length === 6, '未用行动点 6 应抽 6 张，实际 ' + g.me('P2').hand.length);
  }
  {
    const g = fresh(); g.active = 'P2';
    const rena = put(g, 'P1', 'x_higurashi_5', 0, 200);
    put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P2').ap = 9;
    g.me('P2').hand = [{ cid: 'x_higurashi_c3', uses: 0 }];
    g.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    const hpMod0 = rena.hpMod;
    const r = g.action('P2', { type: 'command', hand: 0 });
    ok(r.ok, '敌方施放应成功：' + (r.error || ''));
    ok(rena.dmg === 20 && rena.hp === 320 && rena.hp === rena.hpMax - 20, '我方礼奈应受我方御灶神 20 伤害，实际 dmg=' + rena.dmg + ' hp=' + rena.hp + ' hpMax=' + rena.hpMax);
    ok(rena.atkMod === 20 && rena.hpMod === hpMod0 + 20, '己方来源伤害应让礼奈 +20/+20，实际 ' + rena.atkMod + '/' + (rena.hpMod - hpMod0));
  }

  console.log('— 寒蝉 B4：雏见泽症候群待选归属 / 不可跳过 / 快照恢复 / 单候选自动 —');
  {
    const g = fresh({ interactive: true }); g.active = 'P2';
    const a = put(g, 'P1', 'u_yan_1', 0, 100);
    const b = put(g, 'P1', 'x_higurashi_1', 1, 100);
    put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P2').ap = 9;
    g.me('P2').hand = [{ cid: 'x_higurashi_c3', uses: 0 }];
    g.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    const life1 = g.me('P1').life;
    const r = g.action('P2', { type: 'command', hand: 0 });
    ok(r.ok, '应可施放：' + (r.error || ''));
    ok(g.me('P2').pending.length === 0 && g.me('P1').pending.length === 1, '待选应挂在御灶神主人 P1 名下，实际 P1=' + g.me('P1').pending.length + ' P2=' + g.me('P2').pending.length);
    const pend = g.me('P1').pending[0];
    ok(pend.kind === 'feastPick' && pend.q === 'P1' && pend.order.join(',') === 'P2,P1' && pend.oi === 1 && pend.left === 1,
      'feastPick 字段应正确：' + JSON.stringify({ kind: pend.kind, q: pend.q, order: pend.order, oi: pend.oi, left: pend.left }));
    ok(pend.uids.length === 2 && pend.uids.indexOf(a.uid) >= 0 && pend.uids.indexOf(b.uid) >= 0 && pend.cmd && pend.cmd.pid === 'P2',
      '候选应为 P1 己方两单位且 cmd.pid=P2，实际 ' + JSON.stringify(pend.uids));
    ok(a.dmg === 0 && b.dmg === 0 && g.me('P1').life === life1, '选择完成前不应结算伤害或失命');
    ok(!g.action('P2', { type: 'endTurn' }).ok, '待选未完成时施放者不能进行其它动作');
    ok(!g.action('P1', { type: 'feastPick', skip: true }).ok && g.me('P1').pending.length === 1, 'feastPick 不可跳过');
    ok(!g.action('P1', { type: 'feastPick', uid: 'u999' }).ok && g.me('P1').pending.length === 1, '非法 uid 应被拒绝且待选保留');
    const snap = g.snapshot();
    g.restore(snap);
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'feastPick', '快照/恢复后待选应保留');
    const r2 = g.action('P1', { type: 'feastPick', uid: a.uid });
    ok(r2.ok, '快照恢复后选择应成功：' + (r2.error || ''));
    const fa = g.me('P1').field.find((x) => x && x.uid === a.uid);
    const fb = g.me('P1').field.find((x) => x && x.uid === b.uid);
    ok(fa && fb && fa.dmg === 20 && fb.dmg === 0, '选中的 a 应受 20 伤害、未选 b 不受伤，实际 ' + (fa && fa.dmg) + '/' + (fb && fb.dmg));
    ok(fa.hp === fa.hpMax - 20, '选完应重算血量，实际 hp=' + fa.hp + ' hpMax=' + fa.hpMax);
    ok(g.me('P1').pending.length === 0 && g.me('P2').commandUses['x_higurashi_c3'] === 1 && countIn(g.me('P2').discard, 'x_higurashi_c3') === 1,
      '选完应清空待选并收尾指令（计次+进弃牌区）');
    ok(g.active === 'P1', '收尾应正常结束施放者 P2 的回合，active=' + g.active);
  }
  {
    const g = fresh({ interactive: true });
    g.me('P1').ap = 9;
    g.me('P1').hand = [{ cid: 'x_higurashi_c3', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    const own = put(g, 'P1', 'u_yan_1', 0, 100);
    const life2 = g.me('P2').life;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok && g.me('P1').pending.length === 0 && g.me('P2').pending.length === 0, '单候选/无候选应自动结算不挂待选：' + (r.error || ''));
    ok(own.dmg === 20, '施放者唯一候选应自动受 20 伤害，实际 ' + own.dmg);
    ok(g.me('P2').life === life2 - 1, '对方无候选应失去 1 生命，实际 ' + g.me('P2').life);
  }
  {
    const g = fresh(); g.active = 'P2';
    g.me('P2').ap = 9;
    g.me('P2').hand = [{ cid: 'x_higurashi_c3', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }];
    g.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    const l1 = g.me('P1').life, l2 = g.me('P2').life;
    const r = g.action('P2', { type: 'command', hand: 0 });
    ok(r.ok && g.me('P2').life === l2 - 1 && g.me('P1').life === l1 - 1,
      '非交互无候选双方各失 1 命，实际 P2=' + g.me('P2').life + ' P1=' + g.me('P1').life);
  }

  console.log('— 寒蝉 B4：雏见泽症候群结束不换 / 计次与第 3 次除外 —');
  {
    const g = fresh(); g.active = 'P2';
    g.me('P2').ap = 9; g.me('P2').life = 1;
    g.me('P2').hand = [{ cid: 'x_higurashi_c3', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }];
    g.me('P1').hand = [];
    const r = g.action('P2', { type: 'command', hand: 0 });
    ok(r.ok && g.phase === 'over' && g.winner === 'P1', '失命归零应结束对局：' + (r.error || ''));
    ok(g.active === 'P2' && g.turn === 1, '对局已结束不换回合，实际 ' + g.active + '/' + g.turn);
    ok(g.me('P2').commandUses['x_higurashi_c3'] === 1 && countIn(g.me('P2').discard, 'x_higurashi_c3') === 1, '对局结束仍应完成指令收尾');
  }
  {
    const g = fresh(); g.active = 'P2';
    for (let k = 1; k <= 3; k++) {
      g.phase = 'play'; g.active = 'P2';
      g.me('P2').ap = 3;
      g.me('P2').hand = [{ cid: 'x_higurashi_c3', uses: 0 }];
      g.me('P1').hand = [];
      const r = g.action('P2', { type: 'command', hand: 0 });
      ok(r.ok, '第 ' + k + ' 次雏见泽症候群应可用：' + (r.error || ''));
      ok(g.me('P2').commandUses['x_higurashi_c3'] === k, '第 ' + k + ' 次应计次，实际 ' + g.me('P2').commandUses['x_higurashi_c3']);
      if (k < 3) ok(countIn(g.me('P2').discard, 'x_higurashi_c3') === k && countIn(g.me('P2').exile, 'x_higurashi_c3') === 0, '前两次应进弃牌区');
    }
    ok(countIn(g.me('P2').discard, 'x_higurashi_c3') === 2 && countIn(g.me('P2').exile, 'x_higurashi_c3') === 1,
      '第 3 次后应除外（弃牌区 2、除外 1）');
  }

  /* ================= 09 永久加成随牌跨区域 ================= */
  console.log('— 寒蝉 B4：carry 面板 / 非 carry 清零 / 无携带条目不变 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0);
    const baseAtk = u.atk, baseHp = u.hpMax;
    buffCarry(g, 'P1', u, 5, 5);
    ok(u.permAtk === 5 && u.permHp === 5 && u.atkMod === 0 && u.atk === baseAtk + 5 && u.hpMax === baseHp + 5,
      'carry buff 应进 permAtk/permHp 且面板 +5，实际 ' + [u.permAtk, u.permHp, u.atk, u.hpMax].join('/'));
    g.applyEffect('P1', u, { op: 'buff', atk: 10, hp: 10, target: 'self' }, {});
    ok(u.atkMod === 10 && u.hpMod === 10 && u.atk === baseAtk + 15, '非 carry 仍走 atkMod/hpMod 且面板累加');
    g.bounceUnit(u, false);
    const he = g.me('P1').hand[g.me('P1').hand.length - 1];
    ok(he && he.permAtk === 5 && he.permHp === 5, '回手条目应带 5/5，实际 ' + JSON.stringify(he));
    const u2 = g.placeUnit('P1', he, he.cid); g.me('P1').field[0] = u2; g.recalcAll();
    ok(u2.permAtk === 5 && u2.permHp === 5 && u2.atkMod === 0 && u2.atk === baseAtk + 5 && u2.hpMax === baseHp + 5,
      '再部署应保留 carry 且非 carry 离场清零');
  }
  {
    ok(SH.cidOf({ cid: 'a' }) === 'a' && SH.cidOf({ cardId: 'b' }) === 'b', 'cidOf 应兼容 cid/cardId');
    ok(SH.zoneEntry('u_yan_1') === 'u_yan_1', 'zoneEntry 无携带值时保持字符串');
    ok(JSON.stringify(SH.handEntry('u_yan_1')) === '{"cid":"u_yan_1","uses":0}', 'handEntry 无携带值保持原对象');
    const g = fresh();
    g.me('P1').discard = [];
    g.toDiscard('P1', 'u_yan_1');
    ok(g.me('P1').discard[0] === 'u_yan_1', '弃牌区无携带条目仍为字符串');
    g.me('P1').grave = [];
    g.toGrave('P1', 'x_higurashi_ct1');
    ok(g.me('P1').grave[0] === 'x_higurashi_ct1', '阵亡区无携带条目仍为字符串');
    g.me('P1').hand = [];
    g.me('P1').deck = [{ cid: 'u_yan_1', block: true, permAtk: 10, permHp: 10 }, 'u_yan_1'];
    g.draw('P1', 2, '测试');
    ok(JSON.stringify(g.me('P1').hand[0]) === '{"cid":"u_yan_1","uses":0}', '抽到无携带牌保持原手牌条目');
    ok(g.me('P1').hand[1].permAtk === 10 && g.me('P1').hand[1].permHp === 10 && g.me('P1').hand[1].block === true, '抽到带携带牌应保留加成与格挡');
  }

  console.log('— 寒蝉 B4：10/10 牌经阵亡/牌库/除外/放逐/装备/升变后再部署 —');
  const make10 = (g, pid, slot, cardId) => {
    const u = put(g, pid, cardId || 'u_yan_1', slot);
    buffCarry(g, pid, u, 10, 10);
    return u;
  };
  {
    const g = fresh();
    const u = make10(g, 'P1', 0);
    g.killUnit(u, true);
    const ge = g.me('P1').grave[g.me('P1').grave.length - 1];
    ok(ge && ge.permAtk === 10 && ge.permHp === 10, '阵亡条目应携带 10/10');
    g.applyEffect('P1', null, { op: 'recall', value: 1 }, {});
    const hi = g.me('P1').hand.findIndex((h) => h && h.permAtk === 10 && h.permHp === 10);
    ok(hi >= 0, '从阵亡区召回手牌应保留 10/10');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'deploy', hand: hi, slot: 0 });
    const u2 = g.me('P1').field[0];
    ok(r.ok && u2 && u2.permAtk === 10 && u2.permHp === 10 && u2.atk === DB.cards.u_yan_1.atk + 10 && u2.hpMax === DB.cards.u_yan_1.hp + 10,
      '阵亡召回再部署应保留 10/10 并面板 +10，实际 ' + (u2 && [u2.permAtk, u2.permHp, u2.atk].join('/')));
  }
  {
    const g = fresh();
    const u = make10(g, 'P1', 0);
    g.bounceUnit(u, true);
    const de = g.me('P1').deck[g.me('P1').deck.length - 1];
    ok(de && de.permAtk === 10 && de.permHp === 10, '返回牌库顶条目应携带 10/10');
    g.draw('P1', 1, '效果');
    const he = g.me('P1').hand[g.me('P1').hand.length - 1];
    ok(he && he.permAtk === 10 && he.permHp === 10, '从牌库抽到应保留 10/10');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'deploy', hand: g.me('P1').hand.length - 1, slot: 0 });
    ok(r.ok && g.me('P1').field[0].permAtk === 10 && g.me('P1').field[0].atk === DB.cards.u_yan_1.atk + 10, '牌库→手牌→再部署保留 10/10');
  }
  {
    const g = fresh();
    const u = make10(g, 'P1', 0);
    g.exileUnit(u, { returnTurn: g.turn + 1 });
    ok(g.me('P1').exile[0].permAtk === 10 && g.returns[0].permAtk === 10, '除外区与返回队列应携带 10/10');
    g.turn += 1;
    const due = g.returns.filter((r) => r.turn <= g.turn);
    g.returns = g.returns.filter((r) => r.turn > g.turn);
    g._advanceReturnDeploys('P1', due, 0);
    const u2 = g.me('P1').field[0];
    ok(u2 && u2.permAtk === 10 && u2.permHp === 10 && u2.atk === DB.cards.u_yan_1.atk + 10, '除外返回再部署应保留 10/10');
  }
  {
    const g = fresh();
    const u = make10(g, 'P1', 0);
    g.banishUnit(u);
    ok(g.me('P1').pendingRecall[0].permAtk === 10 && g.me('P1').pendingRecall[0].permHp === 10, '放逐召回队列应携带 10/10');
    g.turn += 1;
    const due = g._takeDueRecalls();
    g._advanceRecalls('P1', due, [], 0);
    const u2 = g.me('P1').field[0];
    ok(u2 && u2.permAtk === 10 && u2.permHp === 10 && u2.atk === DB.cards.u_yan_1.atk + 10, '放逐召回再部署应保留 10/10');
  }
  {
    const g = fresh();
    const host = put(g, 'P1', 'u_yan_4', 0);
    const src = make10(g, 'P1', 1, 'u_op_1');
    g.me('P1').ap = 9;
    const eq = g.action('P1', { type: 'equip', uid: src.uid, host: host.uid });
    ok(eq.ok && host.equip[0] && host.equip[0].permAtk === 10 && host.equip[0].permHp === 10, '装备条目应携带 10/10：' + (eq.error || ''));
    g.killUnit(host, true);
    const de = g.me('P1').discard[g.me('P1').discard.length - 1];
    ok(de && de.cid === 'u_op_1' && de.permAtk === 10 && de.permHp === 10, '装备随宿主进弃牌区应携带 10/10');
  }
  {
    const g = fresh();
    const mat = make10(g, 'P1', 0, 'u_yan_1');
    g.me('P1').hand.push({ cid: 'u_yan_4', uses: 0, permAtk: 10, permHp: 10 });
    const hi = g.me('P1').hand.length - 1;
    g.me('P1').ap = 9;
    const up = g.action('P1', { type: 'upgrade', hand: hi, slot: 0, materials: [mat.uid] });
    const u2 = g.me('P1').field[0];
    ok(up.ok && u2 && u2.cardId === 'u_yan_4' && u2.permAtk === 10 && u2.permHp === 10, '升变目标牌应带入 10/10：' + (up.error || ''));
    ok(countIn(g.me('P1').discard, 'u_yan_1') >= 1 && g.me('P1').discard.some((x) => cardOf(x) === 'u_yan_1' && x.permAtk === 10),
      '升变材料进弃牌区应携带 10/10');
  }
  {
    const g = fresh();
    const u = make10(g, 'P1', 0);
    buffCarry(g, 'P1', u, 2000, 2000);
    ok(u.permAtk === 995 && u.permHp === 995 && u.atk === 995 && u.hpMax === 995, 'carry 封顶 995，实际 ' + [u.permAtk, u.atk, u.hpMax].join('/'));
    g.bounceUnit(u, false);
    const he = g.me('P1').hand[g.me('P1').hand.length - 1];
    ok(he.permAtk === 995 && he.permHp === 995, '封顶值随牌离开仍为 995');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'deploy', hand: g.me('P1').hand.length - 1, slot: 0 });
    ok(r.ok && g.me('P1').field[0].atk === 995 && g.me('P1').field[0].hpMax === 995, '再部署面板仍封顶 995');
  }

  /* ================= 10 前原圭一 ================= */
  console.log('— 寒蝉 B4：前原圭一洗牌/失命 carry 成长与弃掉回血 —');
  {
    const g = fresh();
    const kei = put(g, 'P1', 'x_higurashi_4', 0);
    g.me('P1').deck = []; g.me('P1').discard = ['u_yan_1'];
    g.draw('P1', 1, '效果');
    ok(kei.permAtk === 5 && kei.permHp === 5 && kei.atk === 55 && kei.hpMax === 35,
      '牌库空洗回应 +5/+5 且面板 +5，实际 ' + [kei.permAtk, kei.permHp, kei.atk, kei.hpMax].join('/'));
    g.applyEffect('P1', null, { op: 'shuffleCardIn', cid: 'u_yan_1' }, {});
    ok(kei.permAtk === 10 && kei.permHp === 10 && kei.atk === 60, 'shuffleCardIn 应再 +5/+5');
    g.damagePlayer('P1', 2, null);
    ok(kei.permAtk === 15 && kei.permHp === 15, '一次失 2 命只触发 1 次，实际 ' + kei.permAtk);
    g.me('P1').discard = ['u_yan_1'];
    g.applyEffect('P1', null, { op: 'shuffleDiscardDraw', value: 1 }, {});
    ok(kei.permAtk === 20 && kei.permHp === 20, '弃牌区洗回牌库也应触发 onShuffle，实际 ' + kei.permAtk);
  }
  {
    const g = fresh();
    const a = put(g, 'P1', 'x_higurashi_4', 0);
    const b = put(g, 'P1', 'x_higurashi_4', 1);
    g.me('P1').deck = []; g.me('P1').discard = ['u_yan_1'];
    g.draw('P1', 1, '效果');
    ok(a.permAtk === 5 && b.permAtk === 5 && a.permHp === 5 && b.permHp === 5, '两张在场一次洗牌各自 +5/+5');
    g.bounceUnit(b, false);
    const hb = g.me('P1').hand[g.me('P1').hand.length - 1];
    ok(hb && hb.permAtk === 5 && hb.permHp === 5, '离场的那张应把 5/5 带回手牌');
    g.me('P1').deck = []; g.me('P1').discard = ['u_yan_1'];
    g.draw('P1', 1, '效果');
    ok(a.permAtk === 10 && hb.permAtk === 5, '离场的那张不再触发，在场那张继续 +5，实际 ' + a.permAtk + '/' + hb.permAtk);
    const hi = g.me('P1').hand.findIndex((h) => h && h.permAtk === 5 && h.permHp === 5);
    const b2 = g.placeUnit('P1', g.me('P1').hand.splice(hi, 1)[0], 'x_higurashi_4');
    g.me('P1').field[1] = b2; g.recalcAll();
    ok(b2 && b2.permAtk === 5 && b2.permHp === 5 && b2.atk === 55, '再入场的圭一应保留 5/5 并显示面板');
    g.me('P1').deck = []; g.me('P1').discard = ['u_yan_1'];
    g.draw('P1', 1, '效果');
    ok(a.permAtk === 15 && b2.permAtk === 10, '同名独立各自叠加 15/10，实际 ' + a.permAtk + '/' + b2.permAtk);
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_higurashi_4', 0);
    for (let k = 0; k < 2; k++) { g.me('P1').deck = []; g.me('P1').discard = ['u_yan_1']; g.draw('P1', 1, '效果'); }
    ok(u.permAtk === 10 && u.permHp === 10, '两次洗牌后圭一应为 10/10');
    g.bounceUnit(u, false);
    const hi = g.me('P1').hand.findIndex((h) => h && h.permAtk === 10 && h.permHp === 10);
    const u2 = g.placeUnit('P1', g.me('P1').hand.splice(hi, 1)[0], 'x_higurashi_4');
    g.me('P1').field[0] = u2; g.recalcAll();
    ok(u2 && u2.permAtk === 10 && u2.permHp === 10 && u2.atk === 60 && u2.hpMax === 40, '圭一 10/10 再部署仍 10/10 面板 60/40');
    g.me('P1').deck = []; g.me('P1').discard = ['u_yan_1']; g.draw('P1', 1, '效果');
    ok(u2.permAtk === 15 && u2.atk === 65, '再入场后可继续叠加到 15/15');
  }
  {
    const g = fresh();
    put(g, 'P1', 'x_higurashi_4', 0);
    g.me('P1').life = 5;
    g.me('P1').hand = [{ cid: 'x_higurashi_4', uses: 0 }];
    g.discardNow('P1', 1, [0]);
    ok(g.me('P1').life === 6, '手牌弃掉圭一应生命 +1，实际 ' + g.me('P1').life);
    g.toDiscard('P1', 'x_higurashi_4');
    ok(g.me('P1').life === 6, '非手牌进弃牌区不触发弃掉时');
    const g2 = fresh();
    const f = put(g2, 'P1', 'x_higurashi_4', 0);
    g2.me('P1').life = 5;
    g2.killUnit(f, true);
    ok(g2.me('P1').life === 5, '场上阵亡不应触发弃掉时回血');
  }
};
