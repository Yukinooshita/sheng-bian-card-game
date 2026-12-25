'use strict';
/**
 * 规则断言（四）：小圆指令 / 通用触发与回合顺序
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;

  console.log('— 奇迹与魔法：多步选择 / 永久 +10+10 / 装备同步 —');
  {
    // 非交互自动：手牌是指令卡（进墓地不触发单位效果），墓地唯一单位鹿目圆回手
    const g = fresh();
    put(g, 'P1', 'u_mad_6', 0); // 鹿目圆 60/60
    g.me('P1').hand = [{ cid: 'c_mad_2', uses: 0 }, { cid: 'c_yan_1', uses: 0 }];
    g.me('P1').grave = ['u_mad_6'];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '奇迹与魔法应可用：' + (r.error || ''));
    ok(g.me('P1').field[0].atk === 70 && g.me('P1').field[0].hpMax === 70, '场上鹿目圆应永久 +10/+10 → 70/70，实际 ' + g.me('P1').field[0].atk);
    ok(g.me('P1').hand.some((c) => c.cid === 'u_mad_6'), '墓地选中的鹿目圆应加入手牌');
    ok(g.me('P1').grave.indexOf('c_yan_1') >= 0, '放入墓地的手牌应在阵亡区');
  }
  {
    // 手牌为空也能发动；墓地无单位时后半跳过
    const g = fresh();
    g.me('P1').hand = [{ cid: 'c_mad_2', uses: 0 }];
    g.me('P1').grave = [];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '手牌为空且墓地无单位也能发动：' + (r.error || ''));
    ok(g.me('P1').discard.indexOf('c_mad_2') >= 0, '指令仍正常进弃牌区');
  }
  {
    // 交互两步：不可取消；从墓地选单位可按原索引（指令不能选）；刚放入的牌可选
    const g = fresh({ interactive: true });
    put(g, 'P1', 'u_mad_6', 0);
    g.me('P1').hand = [{ cid: 'c_mad_2', uses: 0 }, { cid: 'u_mad_1', uses: 0 }];
    g.me('P1').grave = ['c_yan_1', 'u_mad_6'];
    g.me('P1').deck = [];
    g.me('P1').discard = [];
    g.me('P1').life = 5;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok && g.me('P1').pending[0] && g.me('P1').pending[0].kind === 'handToGravePick', '应挂起手牌选择');
    const blocked = g.action('P1', { type: 'endTurn' });
    ok(!blocked.ok, '选择未完成前其它操作应被拦住');
    // 手牌此时只有丘比（index 0），放入墓地会触发丘比：抽1生命+1（牌库空不抽）
    const p1 = g.action('P1', { type: 'handToGravePick', hand: 0 });
    ok(p1.ok && g.me('P1').life === 6, '丘比进墓地应触发回血：' + (p1.error || ''));
    ok(g.me('P1').pending[0] && g.me('P1').pending[0].kind === 'graveUnitPick', '应进入墓地选单位步骤');
    const bad = g.action('P1', { type: 'graveUnitPick', index: 0 }); // c_yan_1 是指令
    ok(!bad.ok, '墓地指令卡不能被选');
    const p2 = g.action('P1', { type: 'graveUnitPick', index: 1 }); // u_mad_6
    ok(p2.ok, '应能选择墓地单位鹿目圆：' + (p2.error || ''));
    ok(g.me('P1').pending.length === 0, '两步完成后无待选');
    ok(g.me('P1').hand.some((c) => c.cid === 'u_mad_6'), '鹿目圆应加入手牌');
    ok(g.me('P1').field[0].atk === 70, '场上鹿目圆 60→70（同印刷等级 Ⅴ）');
    ok(g.me('P1').discard.indexOf('c_mad_2') >= 0, '指令应进弃牌区');
  }
  {
    // 手牌为空但墓地有单位：直接挂起墓地选择
    const g = fresh({ interactive: true });
    put(g, 'P1', 'u_mad_6', 0);
    g.me('P1').hand = [{ cid: 'c_mad_2', uses: 0 }];
    g.me('P1').grave = ['u_mad_6'];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok && g.me('P1').pending[0] && g.me('P1').pending[0].kind === 'graveUnitPick', '手牌为空应直接进入墓地选择');
    ok(g.action('P1', { type: 'graveUnitPick', index: 0 }).ok, '选择墓地鹿目圆成功');
    ok(g.me('P1').field[0].atk === 70, '仍应触发同等级 +10/+10');
  }
  {
    // 选刚放入墓地的单位：丘比进墓地 → 立即被选回手 → Ⅰ级牌永久 +10/+10
    const g = fresh();
    g.me('P1').hand = [{ cid: 'c_mad_2', uses: 0 }, { cid: 'u_mad_1', uses: 0 }];
    g.me('P1').grave = [];
    g.me('P1').deck = [];
    g.me('P1').discard = [];
    g.me('P1').life = 5;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '应可用');
    ok(g.me('P1').hand.some((c) => c.cid === 'u_mad_1'), '刚放入墓地的丘比应被选回手牌');
    ok(g.permBonus('P1', 'u_mad_1').atk === 10 && g.permBonus('P1', 'u_mad_1').hp === 10, 'Ⅰ 级牌应永久 +10/+10');
    ok(g.makeUnit('u_mad_1', 'P1').atk === 10, '之后上场的Ⅰ级丘比也带 +10/+10');
    ok(g.me('P1').life === 6, '丘比进墓地触发回血 +1');
  }
  {
    // 按印刷基础等级：被改等级的 Ⅲ 级卡仍按印刷等级命中，改成 Ⅲ 的 Ⅱ 级不命中
    const g = fresh();
    const b = put(g, 'P1', 'u_mad_4', 0); // 巴麻美 印刷 Ⅲ
    const s = put(g, 'P1', 'u_mad_2', 1); // 沙耶香 印刷 Ⅱ
    b.level = 2; // 被改等级效果改成Ⅱ
    s.level = 3; // 被改等级效果改成Ⅲ
    g.recalcAll();
    g.applyEffect('P1', null, { op: 'permBuff', mode: 'levelEq', level: 3, atk: 10, hp: 10 }, {});
    ok(b.atk === 60, '印刷 Ⅲ 的巴麻美即使当前等级变成Ⅱ也应 +10（50→60），实际 ' + b.atk);
    ok(s.atk === 20, '印刷 Ⅱ 的沙耶香即使当前等级变成Ⅲ也不应 +10，实际 ' + s.atk);
  }
  {
    // 装备中的牌获得永久加成，宿主数值同步提高
    const g = fresh();
    const host = put(g, 'P1', 'u_mad_6', 0);
    const equipUnit = put(g, 'P1', 'u_op_1', 1); // 新人 Ⅰ 可装备
    g.me('P1').ap = 3;
    const eq = g.action('P1', { type: 'equip', uid: equipUnit.uid, host: host.uid });
    ok(eq.ok, '新人应能装备到鹿目圆：' + (eq.error || ''));
    ok(host.atk === 75 && host.hpMax === 75, '装备后 60+15=75，实际 ' + host.atk + '/' + host.hpMax);
    g.applyEffect('P1', null, { op: 'permBuff', mode: 'levelEq', level: 1, atk: 10, hp: 10 }, {});
    ok(host.atk === 85 && host.hpMax === 85, '装备牌（Ⅰ）获得 +10/+10 后宿主 75→85，实际 ' + host.atk + '/' + host.hpMax);
  }
  {
    // 第 3 次使用后除外（每次只留一张指令在手里，避免自动选到别的手牌）
    const g = fresh();
    g.me('P1').grave = [];
    g.me('P1').ap = 20;
    for (let k = 1; k <= 3; k++) {
      g.me('P1').hand = [{ cid: 'c_mad_2', uses: 0 }];
      const r = g.action('P1', { type: 'command', hand: 0 });
      ok(r.ok, '第 ' + k + ' 次奇迹与魔法应可用：' + (r.error || ''));
      if (k < 3) ok(g.me('P1').discard.indexOf('c_mad_2') >= 0, '第 ' + k + ' 次进弃牌区');
    }
    ok(g.me('P1').exile.indexOf('c_mad_2') >= 0, '第 3 次使用后应除外');
  }

  console.log('— 魔女之夜：装置 / 装备 / 总数 / 后发先至 / 不触发阵亡 —');
  {
    const g = fresh();
    const host = put(g, 'P1', 'u_mad_4', 0);
    host.equip = [{ cid: 'u_mad_5', atk: 40, hp: 40, perm: true }]; // 装备里放一张晓美焰（触发 onDiscard）
    g.recalcAll();
    const devCid = Object.keys(CARDS).find((cid) => CARDS[cid].type === 'unit' && CARDS[cid].kw && CARDS[cid].kw.device);
    ok(!!devCid, '测试需要一张装置卡');
    const dev = g.makeUnit(devCid, 'P1');
    g.me('P1').devices.push(dev);
    put(g, 'P2', 'u_mad_1', 0); // 丘比（进入阵亡区时，不应触发）
    g.me('P1').hand = [{ cid: 'c_mad_1', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P2').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P2').hand = [];
    g.me('P1').life = 5;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '魔女之夜应可用：' + (r.error || ''));
    ok(g.me('P1').field.filter(Boolean).length === 0 && g.me('P1').devices.length === 0 && g.me('P2').field.filter(Boolean).length === 0, '双方场上单位与装置应清空');
    ok(g.me('P1').hand.length === 3, '全场被清 3 个单位（含装置；装备不计）：P1 应抽 3，实际 ' + g.me('P1').hand.length);
    ok(g.me('P2').hand.length === 3, 'P2 应抽 3，实际 ' + g.me('P2').hand.length);
    ok(g.me('P1').life === 5, '丘比未被阵亡触发（不进入阵亡区），生命不变');
    ok(g.permBonus('P1', 'u_mad_6').atk === 5, '装备中的晓美焰进弃牌区应触发 onDiscard（+5账本）');
  }
  {
    // 后发先至：两个带「进入弃牌区时」的牌按槽序收集，后收集的先触发
    const g = fresh();
    put(g, 'P1', 'u_mad_5', 0); // 晓美焰：进入弃牌区时（onDiscard）
    put(g, 'P1', 'u_yuyu_4', 1); // 东乡美森：进入弃牌区时（onDiscard）
    g.me('P1').hand = [{ cid: 'c_mad_1', uses: 0 }];
    g.me('P2').hand = [];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P2').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P1').ap = 3;
    const calls = [];
    const orig = g.fireCard;
    g.fireCard = function (pid, cid, hook, ctx) {
      if (hook === 'onDiscard') calls.push(cid);
      return orig.call(this, pid, cid, hook, ctx);
    };
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '魔女之夜应可用');
    const iA = calls.indexOf('u_mad_5');
    const iB = calls.indexOf('u_yuyu_4');
    ok(iA >= 0 && iB >= 0 && iB < iA, '后收集的槽2 触发应先结算（B 先于 A），实际次序 ' + calls.join(','));
    ok(g.permBonus('P1', 'u_mad_6').atk === -5 && g.permBonus('P1', 'u_mad_6').hp === -5,
      '晓美焰从场上进弃牌区仍触发进入弃牌区时（≥Ⅳ +5/+5），与东乡的 ≥Ⅳ -10/-10 叠加为 -5/-5，实际 ' +
      g.permBonus('P1', 'u_mad_6').atk + '/' + g.permBonus('P1', 'u_mad_6').hp);
  }
  {
    // 清场不触发 onDie / onGrave；空场可发动
    const g = fresh();
    put(g, 'P1', 'x_blacksouls2_5', 0); // 小红帽 onDie：部署红之惨剧
    put(g, 'P1', 'u_mad_1', 1);         // 丘比 onGrave：抽1生命+1
    g.me('P1').life = 5;
    g.me('P1').hand = [{ cid: 'c_mad_1', uses: 0 }];
    g.me('P1').deck = [];
    g.me('P2').hand = [];
    g.me('P2').deck = [];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '魔女之夜应可用');
    ok(g.me('P1').field.filter(Boolean).length === 0 && g.me('P1').devices.length === 0, '清场不应触发 onDie 部署衍生物');
    ok(g.me('P1').life === 5, '清场不应触发丘比 onGrave');
    // 空场
    const g2 = fresh();
    g2.me('P1').hand = [{ cid: 'c_mad_1', uses: 0 }];
    g2.me('P1').deck = [];
    g2.me('P2').hand = [];
    g2.me('P2').deck = [];
    g2.me('P1').ap = 3;
    const r2 = g2.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok, '空场也能发动魔女之夜：' + (r2.error || ''));
    ok(g2.me('P1').hand.length === 0, '空场清 0 张不抽牌');
  }

  console.log('— 通用：触发栈（移除防递归） / 阵亡时与进入阵亡区时 —');
  {
    // 嵌套 onDiscarded：P1 手牌弃掉战轮妖精 → 触发 P2 从手牌弃掉死亡主宰 → 死亡主宰触发抽 2（后发先至）
    const g = fresh();
    g.me('P1').hand = [{ cid: 'x_blackrock_1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'x_blackrock_3', uses: 0 }];
    g.me('P2').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.discardNow('P1', 1, [0]);
    ok(g.me('P2').discard.indexOf('x_blackrock_3') >= 0, '敌方应弃掉死亡主宰');
    ok(g.me('P2').hand.length === 2, '被弃掉的死亡主宰应触发弃掉时抽 2，实际 ' + g.me('P2').hand.length);
    // 非手牌进弃牌区不触发这两张的弃掉时
    const g2 = fresh();
    g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g2.toDiscard('P1', 'x_blackrock_1');
    ok(g2.me('P2').hand.length === 1, '战轮妖精从非手牌进弃牌区不应触发弃掉时（敌方不弃牌）');
    const g3 = fresh();
    g3.me('P1').hand = [];
    g3.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g3.toDiscard('P1', 'x_blackrock_3');
    ok(g3.me('P1').hand.length === 0, '死亡主宰从非手牌进弃牌区不应触发弃掉时（不抽牌）');
  }
  {
    // 阵亡时只认阵亡；直接送进阵亡区（非血量耗尽）不触发阵亡时
    const g = fresh();
    const a = put(g, 'P1', 'x_blackrock_1', 0);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.killUnit(a, true, { die: false });
    ok(g.me('P1').grave.indexOf('x_blackrock_1') >= 0, '应直接进入阵亡区');
    ok(g.me('P2').hand.length === 1, '非阵亡直接送进阵亡区不触发阵亡时（P2 不弃牌）');
    const g2 = fresh();
    const b = put(g2, 'P1', 'x_blackrock_1', 0);
    g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g2.killUnit(b, true);
    ok(g2.me('P2').hand.length === 0, '阵亡进阵亡区应触发阵亡时（P2 弃 1）');
  }

  console.log('— 弃掉时钩子：手牌弃牌路径触发 onDiscard → onDiscarded，非手牌路径不触发 —');
  {
    // 断言 1：discardRandom / discardNow / discardFiltered 对弃掉的手牌依次产生 onDiscard 与 onDiscarded；toDiscard 不产生 onDiscarded
    const g = fresh();
    const hooks = [];
    const orig = g.fireCard;
    g.fireCard = function (pid, cid, hook, ctx) {
      hooks.push(pid + ':' + cid + ':' + hook);
      return orig.call(this, pid, cid, hook, ctx);
    };
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_4', uses: 0 }, { cid: 'u_yan_5', uses: 0 }];
    g.discardNow('P1', 1, [0]);
    const i1 = hooks.indexOf('P1:u_yan_1:onDiscard');
    const d1 = hooks.indexOf('P1:u_yan_1:onDiscarded');
    ok(i1 >= 0 && d1 > i1, 'discardNow 应依次触发 onDiscard 与 onDiscarded，实际 ' + hooks.join('|'));
    hooks.length = 0;
    g.discardRandom('P1', 1);
    ok(hooks.some((h) => h.endsWith(':onDiscard')) && hooks.some((h) => h.endsWith(':onDiscarded')), 'discardRandom 应触发 onDiscard 与 onDiscarded');
    hooks.length = 0;
    g.discardFiltered('P1', 1, '测试', null);
    ok(hooks.some((h) => h.endsWith(':onDiscarded')), 'discardFiltered 应触发 onDiscarded');
    hooks.length = 0;
    g.toDiscard('P1', 'u_yan_1', '测试');
    ok(hooks.length === 1 && hooks[0] === 'P1:u_yan_1:onDiscard', 'toDiscard 不应产生 onDiscarded，实际 ' + hooks.join('|'));
  }
  {
    // 断言 2：purgeNamed / feast / discardCommands 对手牌被弃的牌都产生 onDiscarded
    const g = fresh();
    const hooks = [];
    const orig = g.fireCard;
    g.fireCard = function (pid, cid, hook, ctx) {
      hooks.push(pid + ':' + cid + ':' + hook);
      return orig.call(this, pid, cid, hook, ctx);
    };
    g.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.applyEffect('P1', null, { op: 'purgeNamed', cid: 'x_higurashi_ct1', side: 'self' }, {});
    ok(g.me('P1').hand.length === 1 && g.me('P1').hand[0].cid === 'u_yan_1', 'purgeNamed 应弃掉 2 张御灶神');
    ok(hooks.filter((h) => h === 'P1:x_higurashi_ct1:onDiscarded').length === 2, 'purgeNamed 每张弃牌都应触发 onDiscarded，实际 ' + hooks.join('|'));
    ok(hooks.filter((h) => h === 'P1:x_higurashi_ct1:onDiscard').length === 2, 'purgeNamed 每张弃牌都应触发 onDiscard');

    hooks.length = 0;
    const g2 = fresh();
    const orig2 = g2.fireCard;
    g2.fireCard = function (pid, cid, hook, ctx) {
      hooks.push(pid + ':' + cid + ':' + hook);
      return orig2.call(this, pid, cid, hook, ctx);
    };
    g2.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g2.me('P2').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    g2.applyEffect('P1', null, { op: 'feast', cid: 'x_higurashi_ct1', value: 20 }, {});
    ok(hooks.filter((h) => h === 'P1:x_higurashi_ct1:onDiscarded').length === 1 && hooks.filter((h) => h === 'P2:x_higurashi_ct1:onDiscarded').length === 1, 'feast 双方被弃御灶神都应触发 onDiscarded，实际 ' + hooks.join('|'));

    hooks.length = 0;
    const g3 = fresh();
    const orig3 = g3.fireCard;
    g3.fireCard = function (pid, cid, hook, ctx) {
      hooks.push(pid + ':' + cid + ':' + hook);
      return orig3.call(this, pid, cid, hook, ctx);
    };
    g3.me('P1').hand = [{ cid: 'c_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'c_yan_2', uses: 0 }];
    g3.me('P2').hand = [{ cid: 'x_blackrock_3', uses: 0 }];
    g3.applyEffect('P1', null, { op: 'discardCommands' }, {});
    ok(g3.me('P1').hand.length === 1 && g3.me('P1').hand[0].cid === 'u_yan_1', 'discardCommands 应只弃掉 2 张指令');
    ok(hooks.filter((h) => h.endsWith(':onDiscard')).length === 2 && hooks.filter((h) => h.endsWith(':onDiscarded')).length === 2, 'discardCommands 每张指令都应触发 onDiscard 与 onDiscarded，实际 ' + hooks.join('|'));
    ok(g3.me('P2').hand[0].hAtk === 40 && g3.me('P2').hand[0].hHp === 40, 'discardCommands 每弃 1 张应触发对方手牌死亡主宰 +20/+20（2 张 +40/+40），实际 ' + g3.me('P2').hand[0].hAtk);
  }
  {
    // 断言 3：开局换牌、指令打出自身进弃牌区都不产生 onDiscarded
    const g = fresh();
    const hooks = [];
    const orig = g.fireCard;
    g.fireCard = function (pid, cid, hook, ctx) {
      hooks.push(pid + ':' + cid + ':' + hook);
      return orig.call(this, pid, cid, hook, ctx);
    };
    g.phase = 'mulligan';
    g.me('P1').mullDone = false;
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    const mr = g.action('P1', { type: 'mulligan', cards: [0] });
    ok(mr.ok, '换牌应成功：' + (mr.error || ''));
    ok(g.me('P1').discard.indexOf('u_yan_1') >= 0, '换掉的牌应进弃牌区');
    ok(!hooks.some((h) => h.endsWith(':onDiscarded')), '开局换牌不应触发 onDiscarded，实际 ' + hooks.join('|'));

    hooks.length = 0;
    g.me('P1').ap = 9;
    g.me('P1').hand = [{ cid: 'x_keion_c1', uses: 0 }];
    const cr = g.action('P1', { type: 'command', hand: 0 });
    ok(cr.ok, '放学后茶会应可用：' + (cr.error || ''));
    ok(g.me('P1').discard.indexOf('x_keion_c1') >= 0, '指令打出后自身应进弃牌区');
    ok(!hooks.some((h) => h.endsWith(':onDiscarded')), '指令打出后自身进弃牌区不应触发 onDiscarded，实际 ' + hooks.join('|'));
  }
};
