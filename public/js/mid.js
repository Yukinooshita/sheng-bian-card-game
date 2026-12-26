'use strict';
/** 中栏操作、提示条与战报 */
(function (SB) {
  const { $, ROMAN, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, toast, def } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const openUnitInfo = function () { return SB.openUnitInfo.apply(this, arguments); };
  const send = function () { return SB.send.apply(this, arguments); };
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };
  const canSkipCommandTarget = function () { return SB.canSkipCommandTarget.apply(this, arguments); };
  const cmdCard = function () { return SB.cmdCard.apply(this, arguments); };
  const levelOfHand = function () { return SB.levelOfHand.apply(this, arguments); };
  const handDeployMode = function () { return SB.handDeployMode.apply(this, arguments); };
  const handCard = function () { return SB.handCard.apply(this, arguments); };
  const pendingList = function () { return SB.pendingList.apply(this, arguments); };
  const clearSel = function () { return SB.clearSel.apply(this, arguments); };
  const selectedMats = function () { return SB.selectedMats.apply(this, arguments); };
  const matchRecipe = function () { return SB.matchRecipe.apply(this, arguments); };
  const playCommand = function () { return SB.playCommand.apply(this, arguments); };
  const tryDeploy = function () { return SB.tryDeploy.apply(this, arguments); };
  const doUpgrade = function () { return SB.doUpgrade.apply(this, arguments); };
  const upgradeDestSlots = function () { return SB.upgradeDestSlots.apply(this, arguments); };
  const requestEndTurn = function () { return SB.requestEndTurn.apply(this, arguments); };

  function renderMid() {
    const v = S.view;
    const bar = $('midActions');
    bar.innerHTML = '';

    if (v.spectator) {
      bar.appendChild(E('span', 'turn-chip spec', '观战中'));
    } else if (v.phase === 'mulligan') {
      const btn = E('button', 'btn primary small', '确认换牌');
      btn.disabled = !!v.me.mullDone;
      btn.onclick = () => {
        send({ t: 'action', action: { type: 'mulligan', cards: Array.from(S.mulliganSel) } });
        S.mulliganSel.clear();
      };
      bar.appendChild(btn);
    } else if (v.phase === 'over') {
      const btn = E('button', 'btn primary small', '再来一局');
      btn.onclick = () => send({ t: 'rematch' });
      bar.appendChild(btn);
    } else {
      if (v.yourTurn) {
        if (S.sel && S.sel.type === 'hand' && levelOfHand() >= 2) {
          const rec = matchRecipe(levelOfHand(), selectedMats());
          if (rec) {
            upgradeDestSlots().forEach((slot) => {
              const b = E('button', 'btn primary small', '升变到第 ' + (slot + 1) + ' 槽');
              b.title = '把选中的材料升变成这张牌，落在第 ' + (slot + 1) + ' 槽（材料腾出的槽也可选）';
              b.onclick = () => doUpgrade(slot);
              bar.appendChild(b);
            });
          }
        }
        if (handDeployMode()) {
          const empty = v.me.field.findIndex((u) => !u);
          const target = empty >= 0 ? empty : v.me.field.length;
          const b = E('button', 'btn primary small', '放到空槽');
          b.title = '把选中的单位放到第 ' + (target + 1) + ' 个空槽';
          b.onclick = () => tryDeploy(target);
          bar.appendChild(b);
        }
        if (S.sel && S.sel.type === 'cmd' && !S.cmd && v.me.hand && v.me.hand[S.sel.i]) {
          const cd = def(v.me.hand[S.sel.i].cid);
          const ci = S.sel.i;
          const b = E('button', 'btn primary small', '打出【' + cd.name + '】');
          // 这里会重绘中栏，按钮随即离开 DOM；必须拦住冒泡，否则会被“点空白取消”当成空白点击
          b.onclick = (ev) => { ev.stopPropagation(); playCommand(ci); };
          bar.appendChild(b);
        }
        if (S.cmd) {
          const cd = cmdCard();
          if (cd && canSkipCommandTarget(cd)) {
            const b = E('button', 'btn primary small', '跳过此效果');
            b.title = '不选目标，继续结算后面的效果';
            b.onclick = (ev) => {
              ev.stopPropagation();
              if (!S.cmd) return;
              const i = S.cmd.i;
              clearSel();
              send({ t: 'action', action: { type: 'command', hand: i, skipTarget: true } });
            };
            bar.appendChild(b);
          }
        }
        if (S.sel && S.sel.type === 'attack') {
          const u = v.me.field.find((x) => x && x.uid === S.sel.uid);
          if (u) {
            const b = E('button', 'btn ghost small', '查看 ' + def(u.cardId).name);
            b.title = '看它的数值、状态和卡面说明';
            b.onclick = () => openUnitInfo(u);
            bar.appendChild(b);
          }
        }
        const sortNames = ['原序', '按等级', '按费用'];
        const sortBtn = E('button', 'btn ghost small', '排序：' + sortNames[S.handSort]);
        sortBtn.title = '切换手牌显示顺序（不影响出牌）';
        sortBtn.onclick = () => {
          S.handSort = (S.handSort + 1) % 3;
          // 顺序一变，按下标记的“点开查看”就对不上了，直接收起
          S.handPeek = null;
          S.handView = null;
          renderTable();
          toast('手牌顺序：' + sortNames[S.handSort]);
        };
        bar.appendChild(sortBtn);

        const armed = S.endArmed === v.turn && v.me.ap > 0;
        const end = E('button', 'btn small' + (armed ? ' armed' : ''), armed ? ('确认结束（剩 ' + v.me.ap + ' AP）') : '结束回合');
        end.id = 'endTurnBtn';
        end.title = '快捷键 Enter；还有行动点时会先确认一次';
        end.onclick = requestEndTurn;
        bar.appendChild(end);
      }
      if (S.sel || S.cmd) {
        const cancel = E('button', 'btn ghost small', S.cmd ? '取消出牌' : '取消');
        cancel.onclick = () => { clearSel(); renderTable(); };
        bar.appendChild(cancel);
      }
    }

    // 战报唯一入口：展开时按钮固定在右上角，收起时回到中栏
    const logBtn = E('button', 'btn ghost small log-toggle-btn' + (S.logOpen ? ' log-open' : ''), S.logOpen ? '收起战报' : '战报');
    logBtn.id = 'logToggleBtn';
    logBtn.title = S.logOpen ? '收起战报（Esc）' : '展开战报';
    if (!S.logOpen) {
      const logs = v.log || [];
      const n = Math.max(0, logs.length - S.logSeen);
      if (n) logBtn.appendChild(E('span', 'log-badge', String(n)));
    }
    logBtn.onclick = toggleLog;
    bar.appendChild(logBtn);
  }

  function renderHintAndBar() {
    const v = S.view;
    const chip = $('turnChip');
    if (v.spectator) {
      const activeName = v.active === 'P1' ? v.me.name : v.foe.name;
      chip.textContent = v.phase === 'mulligan' ? '观战 · 换牌阶段' : ('观战 · 第 ' + v.turn + ' 回合 · ' + activeName + '的回合');
      chip.className = 'turn-chip spec';
      $('hintBar').textContent = v.phase === 'mulligan' ? '观战中，等双方换完牌开始。' : '观战中：只能看，不能操作。';
      return;
    }
    chip.textContent = v.phase === 'mulligan'
      ? '换牌阶段'
      : ('第 ' + v.turn + ' 回合 · ' + (v.yourTurn ? '你的回合' : v.foe.name + ' 的回合'));
    chip.className = 'turn-chip' + (v.yourTurn ? ' mine' : '');

    let hint = '';
    const pend = pendingList()[0];
    if (pend) {
      hint = pend.kind === 'discard'
        ? ('先选 ' + pend.n + ' 张要弃掉的牌（' + (pend.reason || '弃牌') + '）：直接点手牌多选，选够后点确认。')
        : pend.kind === 'suppress'
          ? (pend.status === 'pressure'
            ? ('选择要遏制的单位（' + (pend.reason || '效果') + '）：点下方按钮选择敌方场上单位或装置，不能跳过。')
            : ('选择要压制的单位（' + (pend.reason || '效果') + '）：点下方按钮选择，或点“跳过效果”不选。'))
          : pend.kind === 'slotPick'
            ? ('效果让一个单位入场（' + (pend.reason || '效果') + '）：点下方按钮或空部署槽选择位置。')
            : pend.kind === 'addOneOfPick'
            ? ('选择 1 张加入手牌（' + (pend.reason || '效果') + '）：点下方按钮选择' + (pend.canSkip ? '，或点“跳过加入手牌”不加入。' : '，不能跳过。'))
            : pend.kind === 'exilePick'
              ? ('选择要放逐的单位（' + (pend.reason || '效果') + '）：点下方按钮选择双方场上单位或装置，不能跳过。')
            : pend.kind === 'repairPick'
            ? ('选择要修复的场上单位（' + (pend.reason || '效果') + '）：点下方按钮选择，或跳过获得生命 +1。')
            : pend.kind === 'immediateAttackPick'
              ? ('选择立即攻击目标（' + (pend.reason || '效果') + '）：必须完成这次攻击后才能进行其它操作。')
              : pend.kind === 'handToGravePick'
                ? ('选择 1 张手牌放入墓地（' + (pend.reason || '效果') + '）：这一步不能取消。')
                : pend.kind === 'graveUnitPick'
                  ? ('从己方阵亡区选择 1 张单位加入手牌（' + (pend.reason || '效果') + '）：这一步不能取消。')
                  : pend.kind === 'viewHandBottomPick'
                    ? ('查看敌方手牌（' + (pend.reason || '见闻色') + '）：点下方一张牌把它放回敌方牌库底，或点“放弃此步”；选定后不可撤回。')
                    : pend.kind === 'drawGravePick'
                      ? ('选择 1 张刚抽到的牌放入墓地（' + (pend.reason || '效果') + '）：点下方按钮选择，不能跳过。')
                      : pend.kind === 'destroyLowPick'
                        ? ('选择要消灭的场上单位（' + (pend.reason || '效果') + '）：点下方按钮选择双方场上等级不大于Ⅱ的单位或装置，不能跳过。')
                        : pend.kind === 'ritualAllyPick'
                          ? ('选择 1 张己方场上单位立即攻击（' + (pend.reason || '勇者部') + '）：点下方按钮选择，不能跳过。')
                          : ('选择一个己方单位承受 ' + pend.value + ' 伤害（' + (pend.reason || '效果') + '）。');
      $('hintBar').textContent = hint;
      return;
    }
    if (v.phase === 'mulligan') {
      hint = v.me.mullDone
        ? (S.solo ? '这一边换好了，接着换另一边的牌…' : '已确认换牌，等待对手…')
        : '点击不想要的牌（可多选），再点“确认换牌”；不选就是全部保留。';
    } else if (v.phase === 'over') {
      hint = S.solo ? '对局结束。点“再来一局”用同样的两边卡组重开。' : '对局结束。';
    } else if (!v.yourTurn) {
      hint = '等待对手操作…点手牌可以查看牌面。';
    } else if (S.solo && !S.cmd && !S.sel) {
      hint = '现在轮到 ' + v.me.name + '：选一张手牌开始。';
    } else if (S.sel && S.sel.type === 'attachDev') {
      hint = '点一个己方场上单位，把这台装置装备上去。';
    } else if (S.sel && S.sel.type === 'equipUnit') {
      const src = v.me.field.find((x) => x && x.uid === S.sel.uid);
      const sd = src ? def(src.cardId) : null;
      const kw = sd ? (sd.kw || {}) : {};
      const min = kw.equipMinLevel || 2;
      hint = kw.equipAnySide
        ? '点一个 ' + min + ' 级及以上的场上单位（含敌方与装置），把【' + (sd ? sd.name : '装备') + '】装备上去；Esc / 右键取消。'
        : '点一个 ' + min + ' 级及以上的己方场上单位，把【' + (sd ? sd.name : '装备') + '】装备上去；Esc / 右键取消。';
    } else if (S.sel && S.sel.type === 'specialUpgrade') {
      const src = v.me.field.find((x) => x && x.uid === S.sel.uid);
      const su = src ? def(src.cardId).specialUpgrade : null;
      const lv = su ? (ROMAN[su.level] || su.level) : '目标';
      hint = '点一张手牌中的 ' + lv + ' 级单位完成升变；Esc 取消。';
    } else if (S.sel && S.sel.type === 'specialUpgradeSlot') {
      hint = '点一个空部署槽（原单位腾出的槽也可选）完成升变；Esc 取消。';
    } else if (S.cmd) {
      const cd = cmdCard();
      const where = S.cmd.kind === 'enemyUnit' ? '敌方单位' : (S.cmd.kind === 'unit' ? '场上单位（含装置）' : '己方单位');
      const minTxt = cd && cd.targetMinLevel ? '（当前等级 ≥ ' + (ROMAN[cd.targetMinLevel] || cd.targetMinLevel) + '）' : '';
      hint = '点击一个' + where + minTxt + '作为指令目标' +
        (cd && canSkipCommandTarget(cd) ? '；也可以点「跳过此效果」继续结算，Esc 取消出牌。' : '；Esc / 右键取消出牌。');
    } else if (S.sel && S.sel.type === 'cmd') {
      hint = '已选中指令：点中栏「打出」打出，Esc 取消。';
    } else if (S.sel && S.sel.type === 'attack') {
      const atkU = v.me.field.find((x) => x && x.uid === S.sel.uid);
      const akw = (atkU && atkU.kw) || {};
      if (atkU && atkU.sick && !akw.flash) hint = '部署当回合：点一个敌方单位攻击（不能攻击玩家）。';
      else if (v.foe.field.some(Boolean)) hint = '点击敌方单位；敌方场上还有单位，不能攻击玩家。';
      else hint = '点击敌方单位，或点击对手信息栏直接攻击玩家。';
    } else if (S.sel && S.sel.type === 'hand') {
      const card = handCard();
      if (!card) { hint = ''; }
      else if (handDeployMode()) {
        const dc = def(card.cid);
        hint = '点击一个空部署槽，把【' + dc.name + '】放上去。';
      } else {
        const recs = S.cfg.upgradeRecipes[levelOfHand()] || [];
        const recTxt = recs.map((r) => Object.keys(r).map((lv) => ROMAN[Number(lv)] + '×' + r[lv]).join('')).join(' 或 ');
        const ok = matchRecipe(levelOfHand(), selectedMats());
        hint = '升变【' + def(card.cid).name + '】需要 ' + (recTxt || '无配方') +
          '，已选：' + (selectedMats().map((u) => ROMAN[u.level]).join('+') || '无') +
          (ok ? '（可以升变：点一个空部署槽，或点中栏「升变到第 N 槽」）' : '');
      }
    } else {
      hint = '你的回合：点一张手牌选中（一次一张），再按提示操作；Esc 或右键取消，Enter 结束回合，数字键 1~9 选牌。';
    }
    $('hintBar').textContent = hint;
  }

  function renderLog() {
    const list = $('logList');
    const logs = (S.view && S.view.log) || [];
    list.innerHTML = '';
    logs.forEach((l) => {
      const isTurn = l.text.indexOf('———') === 0;
      const d = E('div', 'lg' + (isTurn ? ' turn' : ''), l.text);
      list.appendChild(d);
    });
    list.scrollTop = list.scrollHeight;
    $('logPanel').classList.toggle('hidden', !S.logOpen);
    if (S.logOpen) S.logSeen = logs.length;
  }

  function toggleLog() {
    S.logOpen = !S.logOpen;
    renderLog();
    renderMid();
  }

  // 离开房间 / 房间关闭 / 回到大厅：收起战报
  function closeLog() {
    S.logOpen = false;
    const panel = $('logPanel');
    if (panel) panel.classList.add('hidden');
  }


  /* 额外待选面板（由 panels.js 的 renderPick 在通用分支前调用，命中返回 true）：
   * 犬吠埼风：从抽到的牌里选 1 张放入墓地；东乡美森：选 1 个当前等级不大于Ⅱ的场上单位或装置消灭；
   * 暴走 / 学院孤岛三选一：从候选里选 1 张加入手牌（带 canSkip 的待选可以跳过） */
  function renderExtraPick(item, body) {
    if (item.kind === 'addOneOfPick') {
      $('pickTitle').textContent = '选择要加入手牌的卡';
      $('pickRule').textContent = '规则：从下面的卡中选 1 张加入手牌' + (item.canSkip ? '，也可以跳过' : '，不能跳过');
      $('pickTip').textContent = (item.reason || '选择 1 张加入手牌') + (item.canSkip ? '（可跳过）' : '（不可跳过）');
      (item.cids || []).forEach((cid) => {
        const cd = def(cid);
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level || 1] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        // 指令候选显示费用与效果文本，不显示 0/0 攻血
        if (cd.type === 'command') {
          pill.appendChild(E('span', 'pp-cost', '费 ' + (cd.cost || 0)));
          const txt = E('span', 'pp-text', cd.text || '');
          txt.style.fontSize = '11px';
          txt.style.color = 'var(--muted)';
          pill.appendChild(txt);
        } else {
          pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        }
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'addOneOfPick', cid } });
        };
        body.appendChild(pill);
      });
      if (item.canSkip) {
        const skipBtn = E('button', 'btn ghost small pick-confirm', '跳过加入手牌');
        skipBtn.title = '不加入任何牌，继续结算这张指令';
        skipBtn.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'addOneOfPick', skip: true } });
        };
        body.appendChild(skipBtn);
      }
      return true;
    }
    if (item.kind === 'ritualAllyPick') {
      $('pickTitle').textContent = '选择要立即攻击的己方单位';
      $('pickRule').textContent = '规则：只能选己方场上 1 张非装置单位；它会立即攻击 1 次、本回合无法升变、回合结束阵亡；不能跳过';
      $('pickTip').textContent = (item.reason || '选择要立即攻击的己方单位') + '（不可取消）';
      const field = (S.view.me.field || []).filter(Boolean);
      field.forEach((u) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + ' · 耐 ' + u.dur));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'ritualAllyPick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      if (!field.length) $('pickTip').textContent = '没有可以立即攻击的己方单位。';
      return true;
    }
    if (item.kind === 'drawGravePick') {
      $('pickTitle').textContent = '选择 1 张抽到的牌加入墓地';
      $('pickRule').textContent = '规则：只能从刚抽到的这几张里选 1 张放入阵亡区（保留格挡）；不能跳过';
      $('pickTip').textContent = (item.reason || '选择 1 张抽到的牌加入墓地') + '（不可取消）';
      (item.cards || []).forEach((c, idx) => {
        const cd = def(c.cid);
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level || 1] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        if (cd.type === 'command') pill.appendChild(E('span', 'pp-cost', '费 ' + (cd.cost || 0)));
        else pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'drawGravePick', index: idx } });
        };
        body.appendChild(pill);
      });
      return true;
    }
    if (item.kind === 'destroyLowPick') {
      $('pickTitle').textContent = '选择要消灭的单位';
      $('pickRule').textContent = '规则：可选双方场上当前等级不大于Ⅱ的单位与装置（不含来源自身）；敌方隐匿单位按隐匿规则不可选，不能跳过';
      $('pickTip').textContent = item.reason || '选择要消灭的单位';
      const maxLv = item.maxLevel == null ? 2 : item.maxLevel;
      const v = S.view;
      // 己方单位与装置除来源自身外都可选；敌方还要过隐匿（该方有非隐匿单位时隐匿单位不可选）
      const side = (pl, own) => {
        const list = (pl.field || []).concat(pl.devices || []).filter(Boolean);
        const anyPublic = list.some((x) => !(x.kw && x.kw.stealth));
        return list.filter((u) => u.level <= maxLv &&
          !(own && String(u.uid) === String(item.sourceUid || '')) &&
          (own || !(u.kw && u.kw.stealth) || !anyPublic));
      };
      const picks = side(v.me, true).map((u) => ({ u, own: true }))
        .concat(side(v.foe, false).map((u) => ({ u, own: false })));
      picks.forEach(({ u, own }) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name + (own ? '（己方）' : '（敌方）') + (u.kw && u.kw.device ? '（装置）' : '')));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'destroyLowPick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      if (!picks.length) $('pickTip').textContent = '场上没有符合条件的单位。';
      return true;
    }
    return false;
  }


  Object.assign(SB, { renderMid, renderHintAndBar, renderLog, toggleLog, closeLog, renderExtraPick });
})(window.SB = window.SB || {});
