'use strict';
/** 牌桌渲染（场地 / 手牌 / 装置） */
(function (SB) {
  const { $, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, toast, def, buildCard, buildBack } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const unitInfo = function () { return SB.unitInfo.apply(this, arguments); };
  const renderInfoRail = function () { return SB.renderInfoRail.apply(this, arguments); };
  const isFieldPick = function () { return SB.isFieldPick.apply(this, arguments); };
  const fieldPickCand = function () { return SB.fieldPickCand.apply(this, arguments); };
  const fieldPickSend = function () { return SB.fieldPickSend.apply(this, arguments); };
  const pendingList = function () { return SB.pendingList.apply(this, arguments); };
  const renderPick = function () { return SB.renderPick.apply(this, arguments); };
  const renderMid = function () { return SB.renderMid.apply(this, arguments); };
  const renderHintAndBar = function () { return SB.renderHintAndBar.apply(this, arguments); };
  const renderLog = function () { return SB.renderLog.apply(this, arguments); };
  const clearSel = function () { return SB.clearSel.apply(this, arguments); };
  const deployCost = function () { return SB.deployCost.apply(this, arguments); };
  const canAttackPlayer = function () { return SB.canAttackPlayer.apply(this, arguments); };
  const onHandClick = function () { return SB.onHandClick.apply(this, arguments); };
  const tryDeploy = function () { return SB.tryDeploy.apply(this, arguments); };
  const toggleMat = function () { return SB.toggleMat.apply(this, arguments); };
  const doEquip = function () { return SB.doEquip.apply(this, arguments); };
  const onMyUnit = function () { return SB.onMyUnit.apply(this, arguments); };
  const onFoeUnit = function () { return SB.onFoeUnit.apply(this, arguments); };
  const attackPlayer = function () { return SB.attackPlayer.apply(this, arguments); };
  const renderOverlay = function () { return SB.renderOverlay.apply(this, arguments); };
  const renderDevices = function () { return SB.renderDevices.apply(this, arguments); };
  const commandCost = function () { return SB.commandCost.apply(this, arguments); };
  const upgradeDestSlots = function () { return SB.upgradeDestSlots.apply(this, arguments); };
  const doUpgrade = function () { return SB.doUpgrade.apply(this, arguments); };
  const trySpecialUpgradeSlot = function () { return SB.trySpecialUpgradeSlot.apply(this, arguments); };
  const sendSlotPick = function () { return SB.sendSlotPick.apply(this, arguments); };

  /* ---------------- 牌桌渲染 ---------------- */

  function apPips(el, ap, total) {
    el.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const p = E('span', 'ap-pip' + (i < ap ? '' : ' void'));
      el.appendChild(p);
    }
    el.appendChild(E('span', 'ap-num', ap + '/' + total));
  }

  function renderTable() {
    const v = S.view;
    if (!v) return;
    if (v.spectator) S.watch = true;
    if (!v.yourTurn && v.phase === 'play') { if (S.sel || S.cmd) clearSel(); }
    if (S.sel && ['equipUnit', 'specialUpgrade', 'specialUpgradeSlot'].indexOf(S.sel.type) >= 0 && !v.me.field.some((x) => x && x.uid === S.sel.uid)) clearSel();
    const prev = S.prev;

    $('myName').textContent = v.me.name;
    $('foeName').textContent = v.foe.name;
    $('myLife').textContent = v.me.life;
    $('foeLife').textContent = v.foe.life;
    apPips($('myAp'), v.me.ap, S.cfg.actionPointsPerTurn || 3);
    apPips($('foeAp'), v.foe.ap, S.cfg.actionPointsPerTurn || 3);

    $('myDeck').textContent = v.me.deckCount;
    $('myDiscard').textContent = v.me.discard.length;
    $('myGrave').textContent = v.me.grave.length;
    $('myExile').textContent = v.me.exile.length;
    $('foeDeck').textContent = v.foe.deckCount;
    $('foeDiscard').textContent = v.foe.discard.length;
    $('foeGrave').textContent = v.foe.grave.length;
    $('foeExile').textContent = (v.foe.exile || []).length;

    renderField('foe');
    renderField('me');
    renderDevices('foe');
    renderDevices('me');
    renderHand();
    renderPick();
    renderInfoRail();
    renderMid();
    renderHintAndBar();
    renderLog();
    renderOverlay();
    $('deckInfoBtn').classList.toggle('hidden', !!v.spectator);
    popFeedback(prev, v);
  }

  /* 数字飘字 / 回合横幅：靠比较前后两帧的 view 得到 */
  function snapshot(v) {
    const units = {};
    const len = (a) => (a || []).length;
    [].concat(v.me.field || [], v.foe.field || []).forEach((u) => {
      if (u && u.uid) units[u.uid] = { hp: u.hp, dmg: u.dmg, dur: u.dur };
    });
    return {
      units,
      life: { me: v.me.life, foe: v.foe.life },
      zones: { meDiscard: len(v.me.discard), meGrave: len(v.me.grave), foeDiscard: len(v.foe.discard), foeGrave: len(v.foe.grave) },
      turn: v.turn, active: v.active, phase: v.phase
    };
  }

  function floatAt(el, text, cls) {
    if (!el) return;
    const f = E('span', 'float-num ' + (cls || ''), text);
    el.appendChild(f);
    setTimeout(() => f.remove(), 950);
  }

  function popFeedback(prev, v) {
    if (prev && prev.phase === 'play') {
      [].concat(v.me.field || [], v.foe.field || []).forEach((u) => {
        const old = u && u.uid ? prev.units[u.uid] : null;
        const card = old ? document.querySelector('.field .card[data-uid="' + u.uid + '"]') : null;
        if (!card) return;
        const dHp = (old.hp || 0) - (u.hp || 0);
        if (dHp > 0) floatAt(card.parentElement || card, '-' + dHp, 'dmg');
        else if (dHp < 0) floatAt(card.parentElement || card, '+' + (-dHp), 'heal');
      });
      const lives = [['myLife', (prev.life.me || 0) - (v.me.life || 0)], ['foeLife', (prev.life.foe || 0) - (v.foe.life || 0)]];
      lives.forEach(([id, d]) => { if (d) floatAt($(id).parentElement, (d > 0 ? '-' : '+') + Math.abs(d), d > 0 ? 'dmg' : 'heal'); });
      // 弃牌 / 阵亡：让“弃”“墓”的数字亮一下，告诉玩家牌去哪了
      const z = prev.zones || {};
      const pulse = (id, d, label) => {
        const n = d ? $(id) : null;
        if (!n) return;
        const chip = n.closest('.zone-box') || n.parentElement;
        chip.classList.remove('pulse');
        void chip.offsetWidth;
        chip.classList.add('pulse');
        floatAt(chip, (d > 0 ? '+' : '') + d + ' ' + label, d > 0 ? 'dmg' : 'heal');
      };
      if (z.meDiscard != null) pulse('myDiscard', (v.me.discard || []).length - z.meDiscard, '弃');
      if (z.meGrave != null) pulse('myGrave', (v.me.grave || []).length - z.meGrave, '墓');
      if (z.foeDiscard != null) pulse('foeDiscard', (v.foe.discard || []).length - z.foeDiscard, '弃');
      if (z.foeGrave != null) pulse('foeGrave', (v.foe.grave || []).length - z.foeGrave, '墓');
    }
    // 回合切换：只让现有的回合标签亮一下，不额外遮住牌桌
    if (v.phase === 'play' && (!prev || prev.turn !== v.turn || prev.active !== v.active)) {
      const chip = $('turnChip');
      if (chip) {
        chip.classList.remove('flash');
        void chip.offsetWidth;
        chip.classList.add('flash');
        clearTimeout(popFeedback._t);
        popFeedback._t = setTimeout(() => chip.classList.remove('flash'), 1300);
      }
    }
    S.prev = snapshot(v);
  }

  function unitDef(u) { return def(u.cardId); }

  /* 指令选目标时的限制：不可压制 / 目标最低等级（真正判定在服务器） */
  function cmdTargetBlock(cd, u, isOwn) {
    if (!cd || !u) return '';
    const chosen = (Array.isArray(cd.effects) ? cd.effects : []).filter((e) => e.target === 'chosen');
    const suppressOnly = chosen.length > 0 && chosen.every((e) => String(e.op).indexOf('suppress') === 0);
    if (suppressOnly && u.kw && u.kw.unsuppressible) return '该单位不可被压制';
    if (cd.targetMinLevel && u.level < cd.targetMinLevel) return '该单位当前等级不足（需要 ' + cd.targetMinLevel + ' 级及以上）';
    return '';
  }

  /* 跳过选目标后还有独立效果可结算，或卡面显式标了 allowSkipTarget，才显示「跳过此效果」（与服务器同一条规则） */
  function canSkipCommandTarget(cd) {
    if (cd && cd.allowSkipTarget === true) return true;
    const effs = cd && Array.isArray(cd.effects) ? cd.effects : [];
    return effs.some((e) => e.target === 'chosen') && effs.some((e) => e.target !== 'chosen');
  }

  /* 某一方（场上单位 + 装置，装置要 deviceTargets）里有没有合法目标：排除隐匿不可见与指令限制 */
  function sideAnyTarget(cd, pl, isOwn) {
    // 服务器只在目标属于敌方时才查 targetable：己方单位不论是否隐匿都可选；候选本身受 deviceTargets 限制
    const pool = (pl.field || []).concat(pl.devices || []).filter(Boolean);
    const anyPublic = pool.some((x) => !(x.kw && x.kw.stealth));
    const cands = cd.deviceTargets ? pool : (pl.field || []).filter(Boolean);
    const minLv = cd.targetMinLevel || 0;
    return cands.some((u) => u.level >= minLv && (isOwn || !(u.kw && u.kw.stealth && anyPublic)) && !cmdTargetBlock(cd, u, isOwn));
  }

  /* 场上有没有这张指令的合法目标（deviceTargets 时含双方装置） */
  function commandAnyTarget(cd) {
    const v = S.view;
    if (!v || !cd) return false;
    if ((cd.target === 'enemyUnit' || cd.target === 'unit') && sideAnyTarget(cd, v.foe, false)) return true;
    if ((cd.target === 'allyUnit' || cd.target === 'unit') && sideAnyTarget(cd, v.me, true)) return true;
    return false;
  }

  function cmdCard() {
    if (!S.cmd || !S.view) return null;
    const hc = S.view.me.hand[S.cmd.i];
    return hc ? def(hc.cid) : null;
  }

  function renderField(side) {
    const v = S.view;
    const isMe = side === 'me';
    const data = isMe ? v.me.field : v.foe.field;
    const wrap = isMe ? $('myField') : $('foeField');
    wrap.innerHTML = '';
    // 隐匿可见性按整方场上（含装置）算：对方还有非隐匿单位时，隐匿单位不可被选中
    const foeShown = v.foe.field.concat(v.foe.devices || []).filter(Boolean);
    const attackMode = !!(S.sel && S.sel.type === 'attack' && v.yourTurn && v.phase === 'play');
    const cmdKind = S.cmd ? S.cmd.kind : '';
    const cmdEnemy = cmdKind === 'enemyUnit', cmdAlly = cmdKind === 'allyUnit', cmdAny = cmdKind === 'unit';
    const cmdActive = !!S.cmd;
    const cmdDef = cmdActive ? cmdCard() : null;
    const cmdWantsFoe = cmdEnemy || cmdAny;
    const cmdWantsAlly = cmdAlly || cmdAny;
    const matMode = !!(S.sel && S.sel.type === 'hand' && levelOfHand() >= 2);
    const equipMode = !!(S.sel && S.sel.type === 'equipUnit' && v.yourTurn && v.phase === 'play');
    const attachMode = !!(S.sel && S.sel.type === 'attachDev' && v.yourTurn && v.phase === 'play');
    const equipSrc = equipMode ? v.me.field.find((x) => x && x.uid === S.sel.uid) : null;
    const equipKw = equipSrc ? (def(equipSrc.cardId).kw || {}) : {};
    const equipMin = equipKw.equipMinLevel || 2;
    const equipAnySide = !!(equipSrc && equipKw.equipAnySide);
    const upSlots = upgradeDestSlots();
    const specialSlot = S.sel && S.sel.type === 'specialUpgradeSlot' ? S.sel.uid : null;
    const pend0 = pendingList()[0];
    const slotPickMode = !!(pend0 && pend0.kind === 'slotPick');
    const fieldPick = !!(pend0 && isFieldPick(pend0));

    for (let slot = 0; slot < v.slots; slot++) {
      const u = data[slot];
      const box = E('div', 'slot');
      if (!u) {
        box.classList.add('empty');
        box.textContent = '+';
        if (isMe) {
          if (handDeployMode()) {
            box.classList.add('drop');
            box.onclick = () => tryDeploy(slot);
          } else if (upSlots.indexOf(slot) >= 0) {
            box.classList.add('drop');
            box.onclick = () => doUpgrade(slot);
          } else if (specialSlot) {
            box.classList.add('drop');
            box.onclick = () => trySpecialUpgradeSlot(slot);
          } else if (slotPickMode) {
            box.classList.add('drop');
            box.onclick = () => sendSlotPick(slot);
          }
        }
        wrap.appendChild(box);
        continue;
      }
      const card = buildCard(unitDef(u), u, {});
      card.dataset.uid = u.uid;
      const visible = !u.kw.stealth || !foeShown.some((x) => x.uid !== u.uid && !(x.kw && x.kw.stealth));

      if (v.spectator) {
        card.onclick = (ev) => { ev.stopPropagation(); unitInfo(u); };
      } else if (fieldPick) {
        // 场上直选：合法目标橙色高亮可点，其余变暗并 toast 原因
        const pc = fieldPickCand(pend0, u, isMe);
        card.classList.add(pc.ok ? 'targetable' : 'dim');
        card.onclick = (ev) => {
          ev.stopPropagation();
          if (pc.ok) fieldPickSend(pend0, u.uid); else toast(pc.why || '先完成上面的选择', true);
        };
      } else if (!isMe) {
        if (equipMode && equipAnySide) {
          const canHost = !!equipSrc && u.level >= equipMin;
          if (canHost) card.classList.add('targetable');
          else card.classList.add('dim');
          card.onclick = (ev) => { ev.stopPropagation(); doEquip(u.uid, canHost, false); };
        } else if (cmdActive) {
          if (!cmdWantsFoe) {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast('这个指令需要选择己方单位', true); };
          } else if (!visible) {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast('该单位处于隐匿状态，无法被选中', true); };
          } else {
            const why = cmdTargetBlock(cmdDef, u, false);
            if (why) {
              card.classList.add('dim');
              card.onclick = (ev) => { ev.stopPropagation(); toast(why, true); };
            } else {
              card.classList.add('targetable');
              card.onclick = (ev) => { ev.stopPropagation(); onFoeUnit(u.uid); };
            }
          }
        } else if (attackMode && visible) {
          card.classList.add('targetable');
          card.onclick = (ev) => { ev.stopPropagation(); onFoeUnit(u.uid); };
        } else {
          if (attackMode && !visible) card.classList.add('dim');
          card.onclick = (ev) => {
            ev.stopPropagation();
            if (attackMode) toast('该单位处于隐匿状态，无法被选中', true);
            else if (pendingList().length) toast('先完成上面的选择', true);
            else unitInfo(u);
          };
        }
      } else {
        if (cmdActive) {
          if (!cmdWantsAlly) {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast('这个指令需要选择敌方单位', true); };
          } else {
            const why = cmdTargetBlock(cmdDef, u, true);
            if (why) {
              card.classList.add('dim');
              card.onclick = (ev) => { ev.stopPropagation(); toast(why, true); };
            } else {
              card.classList.add('targetable');
              card.onclick = (ev) => { ev.stopPropagation(); onMyUnit(u.uid); };
            }
          }
        } else if (equipMode) {
          const isSelf = !!(equipSrc && u.uid === equipSrc.uid);
          const canHost = !!equipSrc && !isSelf && u.level >= equipMin;
          if (isSelf) card.classList.add('selected');
          else if (canHost) card.classList.add('targetable');
          else card.classList.add('dim');
          card.onclick = (ev) => { ev.stopPropagation(); doEquip(u.uid, canHost, isSelf); };
        } else if (attachMode) {
          card.classList.add('targetable');
          card.onclick = (ev) => { ev.stopPropagation(); onMyUnit(u.uid); };
        } else if (specialSlot) {
          // 特殊升变选落点：原单位腾出的槽也可选
          if (u.uid === specialSlot) {
            card.classList.add('selected');
            card.onclick = (ev) => { ev.stopPropagation(); trySpecialUpgradeSlot(slot); };
          } else {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast('请点原单位所在的槽或一个空部署槽', true); };
          }
        } else if (matMode) {
          if (S.mats.indexOf(u.uid) >= 0) card.classList.add('selected');
          else card.classList.add('targetable');
          card.onclick = (ev) => { ev.stopPropagation(); toggleMat(u.uid); };
        } else {
          if (S.sel && S.sel.type === 'attack' && S.sel.uid === u.uid) card.classList.add('selected');
          card.onclick = (ev) => { ev.stopPropagation(); onMyUnit(u.uid); };
        }
      }
      box.appendChild(card);
      wrap.appendChild(box);
    }

    if (!isMe) {
      // 打脸目标：左下对手状态块整块可点；内部区域框与其它控件点击不触发
      const fp = $('foeStatus');
      const canHitFace = attackMode && canAttackPlayer();
      fp.classList.toggle('targetable', !!canHitFace);
      fp.onclick = canHitFace ? (ev) => { if (ev.target.closest('.zone-box')) return; attackPlayer(); } : null;
    }
  }

  function levelOfHand() {
    if (!S.sel || S.sel.type !== 'hand' || !S.view) return 0;
    const card = S.view.me.hand[S.sel.i];
    return card ? (def(card.cid).level || 1) : 0;
  }

  // 己方场上是不是“唯一单位”状态：含己方装置、忽略其它隐匿单位（下北泽的暑假会让全场都算唯一）
  function soleOnField() {
    const me = S.view && S.view.me;
    if (!me) return false;
    return !!S.view.soleAll || !me.field.concat(me.devices || []).some((u) => u && !(u.kw && u.kw.stealth));
  }
  function allyLevelOnField(lv) { const me = S.view && S.view.me; return !!me && me.field.concat(me.devices || []).some((u) => u && u.level >= lv); } // 己方在场单位/装置里有当前等级 ≥ lv 的吗（真锅和直出条件）

  // 当前选中的手牌能不能直接“放到空槽”（Ⅰ 级 / 不占槽 / 卡面写明可直接部署）
  function handDeployMode() {
    if (!S.sel || S.sel.type !== 'hand' || !S.view) return false;
    const hc = S.view.me.hand[S.sel.i];
    if (!hc) return false;
    const cd = def(hc.cid);
    if (cd.type !== 'unit') return false;
    const kw = cd.kw || {};
    if (cd.level === 1 || kw.directDeploy) return true;
    return (!!kw.directDeployIfSole && soleOnField()) || (!!kw.directDeployIfNotSoleHighest && allyLevelOnField(cd.level || 1));
  }

  function handCard() {
    if (!S.sel || S.sel.type !== 'hand') return null;
    return S.view.me.hand[S.sel.i] || null;
  }

  // 现在能不能打出这张手牌（只做提示，真正判定在服务器）
  function recipeReady(cd) {
    const recs = S.cfg.upgradeRecipes[cd.level] || [];
    const pool = S.view.me.field.filter(Boolean).map((u) => u.level).sort();
    return recs.some((rec) => {
      const need = [];
      Object.keys(rec).forEach((lv) => { for (let k = 0; k < rec[lv]; k++) need.push(Number(lv)); });
      need.sort();
      const rest = pool.slice();
      for (const lv of need) { const at = rest.indexOf(lv); if (at < 0) return false; rest.splice(at, 1); }
      return true;
    });
  }

  function handReady(cd) {
    const v = S.view;
    if (!v || !v.yourTurn || v.phase !== 'play') return false;
    const ap = v.me.ap;
    if (cd.type === 'command') {
      if (ap < commandCost(cd)) return false;
      if (cd.require && cd.require.ownHasLevelAtLeast) return v.me.field.some((u) => u && u.level >= cd.require.ownHasLevelAtLeast);
      // 勇者部：场上没有可放逐的单位或装置时不可用（服务器同样拒绝）
      if (cd.require && cd.require.banishTarget) {
        const pool = (v.me.field || []).concat(v.foe.field || [], v.me.devices || [], v.foe.devices || []).filter(Boolean);
        return pool.length > 0;
      }
      // 要选目标的指令：场上没有合法目标时，可跳过（allowSkipTarget / 独立效果）或允许无目标打出才可打出
      if (cd.target && !commandAnyTarget(cd) && !canSkipCommandTarget(cd) && !cd.optionalTargetIfNone) return false;
      return true;
    }
    const lv = cd.level || 1;
    if (lv === 1 || (cd.kw && cd.kw.directDeploy)) return ap >= deployCost(cd);
    if (cd.kw && ((cd.kw.directDeployIfSole && soleOnField()) || (cd.kw.directDeployIfNotSoleHighest && allyLevelOnField(cd.level || 1)))) return ap >= deployCost(cd);
    return ap >= (S.cfg.upgradeCost || 0) && recipeReady(cd);
  }

  /* 手牌背：按张数画牌背，不露牌面 */
  function fillBacks(wrap, n) {
    wrap.innerHTML = '';
    for (let i = 0; i < n; i++) wrap.appendChild(buildBack());
    wrap.classList.add('back-hand');
    wrap.classList.toggle('dense', n > 8);
  }

  /* 顶部对手手牌背：按 foe.handCount 画张数 */
  function renderFoeHandBacks() {
    const wrap = $('foeHandBacks');
    if (wrap) fillBacks(wrap, (S.view.foe && S.view.foe.handCount) || 0);
  }

  function renderHand() {
    const v = S.view;
    const wrap = $('myHand');
    wrap.innerHTML = '';
    renderFoeHandBacks();
    if (v.spectator) {
      // 观战：上下两条手牌带都只画牌背，数量按各自 handCount
      wrap.classList.remove('stacked');
      fillBacks(wrap, (v.me && v.me.handCount) || 0);
      return;
    }
    wrap.classList.remove('back-hand');
    wrap.classList.remove('dense');
    if (!v.me.hand) return;

    const pend = pendingList()[0];
    // 手牌直选：弃牌与放入墓地（单张点一张直接发、任意张多选后确认）时都临时平铺
    const handPick = !!(pend && (pend.kind === 'discard' || pend.kind === 'handToGravePick'));
    // 对局中堆叠；换牌 / 手牌直选时临时平铺
    const flat = v.phase === 'mulligan' || handPick;
    wrap.classList.toggle('flat', flat);
    wrap.classList.toggle('stacked', !flat && v.phase === 'play');

    const rows = v.me.hand.map((hc, i) => ({ hc, i, cd: def(hc.cid) }));
    if (S.handSort === 1) rows.sort((a, b) => (a.cd.level || 0) - (b.cd.level || 0) || (a.cd.cost || 0) - (b.cd.cost || 0) || a.i - b.i);
    else if (S.handSort === 2) rows.sort((a, b) => (a.cd.cost || 0) - (b.cd.cost || 0) || (a.cd.level || 0) - (b.cd.level || 0) || a.i - b.i);
    S.handOrder = rows.map((r) => r.i);

    rows.forEach(({ hc, i, cd }) => {
      const extra = {};
      if (S.view.phase === 'mulligan' && S.mulliganSel.has(i)) { extra.mull = true; extra.dim = true; }
      else if (pend && (pend.kind === 'discard' || (pend.kind === 'handToGravePick' && pend.any)) && S.pickSel.has(i)) {
        extra.selected = true;
      } else if (S.sel && (S.sel.type === 'hand' || S.sel.type === 'cmd') && S.sel.i === i) {
        extra.selected = true;
      }
      // 点开的牌（选中的 / 只查看的 / 选择已满只推开的）把右侧整块推开，自己完整露出
      if (extra.selected || S.handView === i || S.handPeek === i) extra.open = true;
      const ready = S.view.phase === 'play' && handReady(cd);
      if (ready) extra.ready = true;
      if (S.view.phase === 'play' && S.view.yourTurn && cd.type === 'command' && !ready) extra.dim = true;
      // 超新星特殊升变选牌态：只有目标等级的 4 级单位牌高亮可选，其余手牌变暗
      if (S.sel && S.sel.type === 'specialUpgrade') {
        const src = v.me.field.find((x) => x && x.uid === S.sel.uid);
        const su = src ? def(src.cardId).specialUpgrade : null;
        if (su && cd.type === 'unit' && cd.level === su.level) { extra.targetable = true; extra.dim = false; }
        else extra.dim = true;
      }
      const card = buildCard(cd, null, extra);
      if (hc.atkBuff) card.appendChild(E('span', 'hb-buff', '+' + hc.atkBuff + '/+' + (hc.hpBuff || 0)));
      card.dataset.hand = i;
      card.onclick = () => onHandClick(i);
      wrap.appendChild(card);
    });

    // 刚点开的那张滚进可见范围（手牌多到一屏放不下时）
    if (S.handFocus != null) {
      const el = wrap.querySelector('.card[data-hand="' + S.handFocus + '"]');
      S.handFocus = null;
      if (el && wrap.scrollWidth > wrap.clientWidth) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  Object.assign(SB, { apPips, renderTable, snapshot, floatAt, popFeedback, unitDef, cmdTargetBlock, canSkipCommandTarget, commandAnyTarget, cmdCard, renderField, levelOfHand, soleOnField, allyLevelOnField, handDeployMode, handCard, recipeReady, handReady, renderFoeHandBacks, renderHand });
})(window.SB = window.SB || {});
