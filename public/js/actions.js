'use strict';
/** 选择与行动 */
(function (SB) {
  const { S, ROMAN } = SB;

  // core 已先加载，可直接解构基础函数
  const { toast, def } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const openUnitInfo = function () { return SB.openUnitInfo.apply(this, arguments); };
  const send = function () { return SB.send.apply(this, arguments); };
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };
  const canSkipCommandTarget = function () { return SB.canSkipCommandTarget.apply(this, arguments); };
  const commandAnyTarget = function () { return SB.commandAnyTarget.apply(this, arguments); };
  const soleOnField = function () { return SB.soleOnField.apply(this, arguments); };
  const allyLevelOnField = function () { return SB.allyLevelOnField.apply(this, arguments); };
  const renderHand = function () { return SB.renderHand.apply(this, arguments); };
  const pendingList = function () { return SB.pendingList.apply(this, arguments); };

  /* ---------------- 选择与行动 ---------------- */

  function clearSel() {
    S.sel = null;
    S.mats = [];
    S.cmd = null;
    S.handView = null;
    S.handPeek = null;
    S.handFocus = null;
  }

  function selectedMats() {
    if (!S.view) return [];
    const byUid = {};
    S.view.me.field.filter(Boolean).forEach((u) => { byUid[u.uid] = u; });
    return S.mats.map((uid) => byUid[uid]).filter(Boolean);
  }

  function matchRecipe(level, mats) {
    const recipes = (S.cfg.upgradeRecipes || {})[level] || [];
    const got = mats.map((u) => u.level).sort();
    if (!got.length) return null;
    return recipes.find((rec) => {
      const need = [];
      Object.keys(rec).forEach((lv) => {
        for (let k = 0; k < rec[lv]; k++) need.push(Number(lv));
      });
      need.sort();
      return need.length === got.length && need.every((v, i) => v === got[i]);
    }) || null;
  }

  function deployCost(cd) {
    if (cd.kw && cd.kw.immediate) return 0;
    // 贝斯笑话：施放方当前等级为 Ⅱ 的单位直接部署不消耗行动点（只是预览，真正判定在服务器）
    if (S.view && S.view.freeLevel2 && cd.type === 'unit' && (cd.level || 1) === 2) return 0;
    return (S.cfg.deployCost == null ? 1 : S.cfg.deployCost);
  }

  function canAttackNow(u) {
    if (!S.view || !S.view.yourTurn || S.view.phase !== 'play') return false;
    if (u.attacksLeft <= 0 || u.stunned) return false;
    if (u.suppress >= 2) return false;
    const kw = u.kw || {};
    if (u.sick && !kw.swift && !kw.flash) return false;
    // 迅速单位部署当回合只能打敌方单位；敌方空场时没有可攻击目标
    if (u.sick && !kw.flash && !S.view.foe.field.some(Boolean)) return false;
    let cost = kw.immediate ? 0 : (S.cfg.attackCost + (u.suppress || 0));
    if (S.view.freeLevel2 && u.level === 2) cost = 0;
    return S.view.me.ap >= cost;
  }

  function canAttackPlayer(u) {
    if (!S.view) return false;
    const atk = u || (S.sel && S.sel.type === 'attack' ? S.view.me.field.find((x) => x && x.uid === S.sel.uid) : null);
    if (atk && atk.sick && !(atk.kw && atk.kw.flash)) return false;
    if (S.view.foe.field.some(Boolean) && S.cfg.playerAttackRequiresEmptyField !== false) return false;
    return true;
  }

  /* 指令当前实际费用（costIf / costMinusIf：只看己方场上单位与装置，含被眩晕，不叠加） */
  function commandCost(cd) {
    let cost = cd.cost || 0;
    const v = S.view;
    if (!v) return cost;
    if (cd.costIf && cd.costIf.level && v.me.field.some((u) => u && u.level >= cd.costIf.level)) {
      cost = cd.costIf.cost;
    }
    if (cd.costMinusIf && cd.costMinusIf.level) {
      const need = cd.costMinusIf.level;
      const has = v.me.field.some((u) => u && u.level >= need) || (v.me.devices || []).some((d) => d && d.level >= need);
      if (has) cost = Math.max(0, cost - (cd.costMinusIf.minus == null ? 1 : cd.costMinusIf.minus));
    }
    return cost;
  }

  /* 这张手牌现在为什么不能选中（能选就返回空串） */
  function handSelectBlock(cd) {
    const v = S.view;
    const ap = v.me.ap;
    if (cd.type === 'command') {
      const cost = commandCost(cd);
      if (ap < cost) return '行动点不够（需要 ' + cost + '）';
      if (cd.require && cd.require.ownHasLevelAtLeast &&
          !v.me.field.some((u) => u && u.level >= cd.require.ownHasLevelAtLeast)) {
        return '需要场上有 ' + cd.require.ownHasLevelAtLeast + ' 级及以上的单位';
      }
      if (cd.require && cd.require.graveUnitsAtLeast) {
        const have = (v.me.grave || []).filter((cid) => {
          const d = def(cid);
          return d && d.type === 'unit';
        }).length;
        if (have < cd.require.graveUnitsAtLeast) {
          return '己方阵亡区至少需要 ' + cd.require.graveUnitsAtLeast + ' 张单位牌';
        }
      }
      if (cd.require && cd.require.banishTarget) {
        const pool = (v.me.field || []).concat(v.foe.field || [], v.me.devices || [], v.foe.devices || [])
          .filter(Boolean);
        if (!pool.length) return '场上没有可以被放逐的单位或装置';
      }
      // optionalTargetIfNone（毁坏）：敌方场上没有单位与装置时可以不选目标直接打出
      if (cd.target && !commandAnyTarget(cd) && !canSkipCommandTarget(cd) && !cd.optionalTargetIfNone) {
        return cd.targetMinLevel
          ? '场上没有当前等级 ≥ ' + (ROMAN[cd.targetMinLevel] || cd.targetMinLevel) + ' 的合法目标'
          : '场上没有可选的指令目标';
      }
      return '';
    }
    const lv = cd.level || 1;
    const cost = deployCost(cd);
    const deployPath = lv === 1 || (cd.kw && cd.kw.directDeploy) ||
      (cd.kw && ((cd.kw.directDeployIfSole && soleOnField()) || (cd.kw.directDeployIfNotSoleHighest && allyLevelOnField(lv))));
    if (deployPath && ap < cost) return '行动点不够（部署需要 ' + cost + '）';
    return '';
  }

  /* 效果要求弃牌 / 手选任意张入墓时：手牌本身支持多选，最多 n 张（任意张模式没有 n，用 max） */
  function togglePickCard(i, item) {
    if (item && item.filter) {
      const hc = S.view && S.view.me && S.view.me.hand && S.view.me.hand[i];
      const cd = hc ? def(hc.cid) : null;
      if (!cd || (SB.matchPickFilter && !SB.matchPickFilter(cd, item.filter))) {
        toast('这张牌不符合条件', true);
        return;
      }
    }
    S.detailOff = false;
    const cap = item.n != null ? item.n : (item.max != null ? item.max : 0);
    if (S.pickSel.has(i)) {
      S.pickSel.delete(i);
      S.pickOrder = S.pickOrder.filter((x) => x !== i);
    } else if (S.pickSel.size >= cap) {
      S.handView = null;
      S.handPeek = i;
      S.handFocus = i;
      renderTable();
      toast(item.n != null
        ? '选择已满：这次要选 ' + item.n + ' 张，先取消一张再点'
        : '选择已满：最多只能选 ' + cap + ' 张，先取消一张再点', true);
      return;
    } else {
      S.pickSel.add(i);
      S.pickOrder.push(i);
    }
    S.handView = null;
    S.handPeek = null;
    S.handFocus = i;
    renderTable();
  }

  function onHandClick(i) {
    const v = S.view;
    if (!v) return;
    if (v.phase === 'mulligan') {
      if (v.me.mullDone) return;
      if (S.mulliganSel.has(i)) S.mulliganSel.delete(i); else S.mulliganSel.add(i);
      renderHand();
      return;
    }
    if (v.phase !== 'play') return;

    // 效果让玩家自己弃牌 / 手选任意张入墓：这时才允许同时选中多张；单张放入墓地则是点一张直接发
    const pend = pendingList()[0];
    if (pend) {
      if (pend.kind === 'discard' || (pend.kind === 'handToGravePick' && pend.any) || pend.kind === 'handToDeckPick') {
        togglePickCard(i, pend);
        return;
      }
      if (pend.kind === 'handToGravePick') {
        S.detailOff = false;
        send({ t: 'action', action: { type: 'handToGravePick', hand: i } });
        return;
      }
      toast('先完成上面的选择', true);
      return;
    }

    // 超新星特殊升变：点手牌中的目标等级单位牌直接发动作
    if (S.sel && S.sel.type === 'specialUpgrade') {
      const src = v.me.field.find((x) => x && x.uid === S.sel.uid);
      const su = src ? def(src.cardId).specialUpgrade : null;
      const hc = v.me.hand[i];
      const cd = hc ? def(hc.cid) : null;
      if (!su || !cd || cd.type !== 'unit' || cd.level !== su.level) {
        toast('请选择一张手牌中的 ' + (su ? (ROMAN[su.level] || su.level) : '目标') + ' 级单位牌', true);
        return;
      }
      const uid = S.sel.uid;
      // 材料（原单位）先离场：原单位所在槽与空槽都可作为升变后的落点，下一步点槽完成
      S.sel = { type: 'specialUpgradeSlot', uid, hand: i };
      renderTable();
      toast('点一个空部署槽（原单位所在的槽也可选）完成升变');
      return;
    }

    const hc = v.me.hand[i];
    if (!hc) return;
    const cd = def(hc.cid);
    const onCard = !!(S.sel && (S.sel.type === 'hand' || S.sel.type === 'cmd') && S.sel.i === i);

    S.detailOff = false;

    // 再点一次同一张 = 取消选中，手牌回到堆叠
    if (onCard) {
      S.sel = null; S.mats = []; S.cmd = null;
      S.handView = null; S.handPeek = null;
      renderTable();
      return;
    }

    // 基础操作一次只能选一张：已经有选中时，只把这张推开看清，不改选择
    if (S.sel && (S.sel.type === 'hand' || S.sel.type === 'cmd')) {
      S.handView = null;
      S.handPeek = i;
      S.handFocus = i;
      renderTable();
      toast('选择已满（一次只能选一张）：先取消已选的那张', true);
      return;
    }

    // 对手回合：只推开看清牌面，不产生任何操作（再点一次收起）
    if (!v.yourTurn) {
      if (S.handView === i) { S.handView = null; S.handPeek = null; renderTable(); return; }
      S.sel = null; S.mats = []; S.cmd = null;
      S.handView = i;
      S.handPeek = null;
      S.handFocus = i;
      renderTable();
      return;
    }

    const why = handSelectBlock(cd);
    if (why) {
      S.handView = null;
      S.handPeek = i;
      S.handFocus = i;
      renderTable();
      toast('【' + cd.name + '】' + why, true);
      return;
    }

    S.handView = null;
    S.handPeek = null;
    S.handFocus = i;
    S.mats = [];
    if (cd.type === 'command') {
      // 指令牌：先选中，再按中栏「打出」；要选目标的，按下后才进入选目标
      S.cmd = null;
      S.sel = { type: 'cmd', i };
      renderTable();
      toast('已选中【' + cd.name + '】：点中栏「打出」打出，Esc 取消');
      return;
    }
    // 单位牌：选中后按提示部署 / 升变
    S.cmd = null;
    S.sel = { type: 'hand', i };
    renderTable();
  }

  function castCommand(i) {
    S.cmd = null;
    clearSel();
    send({ t: 'action', action: { type: 'command', hand: i } });
  }

  /* 中栏「打出」：无目标的直接打出；要选目标的，按下后才进入选目标 */
  function playCommand(i) {
    const v = S.view;
    const hc = v && v.me.hand ? v.me.hand[i] : null;
    if (!hc) return;
    const cd = def(hc.cid);
    if (cd.target && cd.optionalTargetIfNone && !commandAnyTarget(cd)) {
      // 敌方场上没有单位与装置：直接打出，走“没有目标”分支（毁坏）
      castCommand(i);
      return;
    }
    if (cd.target) {
      // 带 allowSkipTarget 的指令场上没有合法目标时也进入选目标：中栏会显示「跳过此效果」继续结算
      S.cmd = { i, kind: cd.target };
      renderTable();
      if (!commandAnyTarget(cd) && canSkipCommandTarget(cd)) {
        toast('【' + cd.name + '】场上没有可选的合法目标：点中栏「跳过此效果」继续结算');
        return;
      }
      toast('【' + cd.name + '】请点一个' +
        (cd.target === 'enemyUnit' ? '敌方单位' : (cd.target === 'unit' ? '场上单位或装置' : '己方单位')) + '作为目标');
      return;
    }
    castCommand(i);
  }

  function tryDeploy(slot) {
    if (!S.sel || S.sel.type !== 'hand') return;
    const i = S.sel.i;
    clearSel();
    send({ t: 'action', action: { type: 'deploy', hand: i, slot } });
  }

  function toggleMat(uid) {
    const idx = S.mats.indexOf(uid);
    if (idx >= 0) S.mats.splice(idx, 1); else S.mats.push(uid);
    renderTable();
  }

  /* 升变可选落点：现有空槽 + 已选材料腾出的槽（只做提示，真正判定在服务器） */
  function upgradeDestSlots() {
    if (!S.sel || S.sel.type !== 'hand' || !S.view) return [];
    const hc = S.view.me.hand[S.sel.i];
    if (!hc) return [];
    const cd = def(hc.cid);
    if (!cd || cd.type !== 'unit' || (cd.level || 1) < 2) return [];
    if (!matchRecipe(cd.level || 1, selectedMats())) return [];
    const field = S.view.me.field || [];
    const out = [];
    for (let i = 0; i < field.length; i++) {
      const u = field[i];
      if (!u || S.mats.indexOf(u.uid) >= 0) out.push(i);
    }
    return out;
  }

  function doUpgrade(slot) {
    if (!S.sel || S.sel.type !== 'hand' || !S.mats.length) return;
    if (slot == null) return;
    const i = S.sel.i;
    const mats = S.mats.slice();
    clearSel();
    send({ t: 'action', action: { type: 'upgrade', hand: i, materials: mats, slot } });
  }

  function trySpecialUpgradeSlot(slot) {
    if (!S.sel || S.sel.type !== 'specialUpgradeSlot') return;
    const uid = S.sel.uid;
    const hand = S.sel.hand;
    clearSel();
    send({ t: 'action', action: { type: 'specialUpgrade', uid, hand, slot } });
  }

  function sendSlotPick(slot) {
    send({ t: 'action', action: { type: 'slotPick', slot } });
  }

  /* 场上直选发动作：待选种类 → 动作类型（immediateAttackPick 带 target 包装） */
  function fieldPickSend(item, uid) {
    if (!item) return;
    let action = null;
    if (item.kind === 'allyDamage') action = { type: 'allyDamagePick', uid };
    else if (item.kind === 'suppress') action = { type: 'suppressPick', uid };
    else if (item.kind === 'immediateAttackPick') action = { type: 'immediateAttackPick', target: { kind: 'unit', uid } };
    else if (item.kind === 'repairPick' || item.kind === 'exilePick' || item.kind === 'destroyLowPick' ||
             item.kind === 'ritualAllyPick' || item.kind === 'feastPick' || item.kind === 'harmOrLifePick' ||
             item.kind === 'fieldPick') {
      action = { type: item.kind, uid };
    }
    if (!action) return;
    send({ t: 'action', action });
  }

  function doEquip(hostUid, canHost, isSelf) {
    if (!S.sel || S.sel.type !== 'equipUnit') return;
    const srcUid = S.sel.uid;
    const src = S.view && S.view.me.field.find((x) => x && x.uid === srcUid);
    if (!src) { clearSel(); renderTable(); return; }
    const min = (def(src.cardId).kw || {}).equipMinLevel || 2;
    if (!canHost) {
      toast(isSelf ? '不能把单位装备到自己身上' : ('这个单位等级不够，装备需要 ' + min + ' 级及以上'), true);
      return;
    }
    clearSel();
    send({ t: 'action', action: { type: 'equip', uid: srcUid, host: hostUid } });
  }

  function fieldOrDevice(v, side, uid) {
    const pl = side === 'me' ? v.me : v.foe;
    return (pl.field || []).find((x) => x && x.uid === uid) ||
      (pl.devices || []).find((x) => x && x.uid === uid) || null;
  }

  function onMyUnit(uid) {
    if (pendingList().length) { toast('先完成上面的选择', true); return; }
    if (S.sel && S.sel.type === 'equipUnit') {
      const src = S.view.me.field.find((x) => x && x.uid === S.sel.uid);
      const min = src ? ((def(src.cardId).kw || {}).equipMinLevel || 2) : 2;
      const host = fieldOrDevice(S.view, 'me', uid);
      const isSelf = !!(src && uid === src.uid);
      const canHost = !!(src && host && !isSelf && host.level >= min);
      doEquip(uid, canHost, isSelf);
      return;
    }
    if (S.sel && S.sel.type === 'attachDev') {
      const devUid = S.sel.uid;
      clearSel();
      send({ t: 'action', action: { type: 'attach', uid: devUid, host: uid } });
      return;
    }
    if (S.cmd) {
      if (S.cmd.kind === 'allyUnit' || S.cmd.kind === 'unit') {
        const i = S.cmd.i;
        clearSel();
        send({ t: 'action', action: { type: 'command', hand: i, target: { kind: 'unit', uid, side: 'ally' } } });
        return;
      }
      toast('这个指令需要选择敌方单位', true);
      return;
    }
    const v = S.view;
    if (!v) return;
    const u = v.me.field.find((x) => x && x.uid === uid);
    if (!u) return;
    if (!v.yourTurn || v.phase !== 'play' || !canAttackNow(u)) {
      // 不能攻击 / 非己方回合：只弹悬浮详情窗
      openUnitInfo(u);
      return;
    }
    // 能攻击：直接进入攻击选择，同时弹出悬浮详情窗
    S.cmd = null; S.mats = [];
    S.handView = null; S.handPeek = null;
    S.sel = { type: 'attack', uid };
    renderTable();
    openUnitInfo(u);
  }

  function onFoeUnit(uid) {
    if (pendingList().length) { toast('先完成上面的选择', true); return; }
    if (S.sel && S.sel.type === 'equipUnit') {
      const src = S.view.me.field.find((x) => x && x.uid === S.sel.uid);
      const kw = src ? (def(src.cardId).kw || {}) : {};
      if (!src || !kw.equipAnySide) { toast('这个单位只能装备给己方单位', true); return; }
      const min = kw.equipMinLevel || 2;
      const host = fieldOrDevice(S.view, 'foe', uid);
      const canHost = !!(host && host.level >= min);
      doEquip(uid, canHost, false);
      return;
    }
    if (S.cmd) {
      const i = S.cmd.i;
      const kind = S.cmd.kind;
      if (kind !== 'enemyUnit' && kind !== 'unit') { toast('这个指令需要选择己方单位', true); return; }
      clearSel();
      send({ t: 'action', action: { type: 'command', hand: i, target: { kind: 'unit', uid } } });
      return;
    }
    if (!S.sel || S.sel.type !== 'attack') { toast('先选择一个自己的单位', true); return; }
    const atkUid = S.sel.uid;
    clearSel();
    send({ t: 'action', action: { type: 'attack', uid: atkUid, target: { kind: 'unit', uid } } });
  }

  function attackPlayer() {
    if (!S.sel || S.sel.type !== 'attack') return;
    const uid = S.sel.uid;
    clearSel();
    send({ t: 'action', action: { type: 'attack', uid, target: { kind: 'player' } } });
  }


  Object.assign(SB, { clearSel, selectedMats, matchRecipe, deployCost, commandCost, canAttackNow, canAttackPlayer, handSelectBlock, togglePickCard, onHandClick, castCommand, playCommand, tryDeploy, toggleMat, upgradeDestSlots, doUpgrade, trySpecialUpgradeSlot, sendSlotPick, fieldPickSend, doEquip, onMyUnit, onFoeUnit, attackPlayer });
})(window.SB = window.SB || {});
