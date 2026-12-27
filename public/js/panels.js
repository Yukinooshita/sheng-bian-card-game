'use strict';
/** 待选择面板与卡牌详情条 */
(function (SB) {
  const { $, ROMAN, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, def, playerKws, buildCard } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const send = function () { return SB.send.apply(this, arguments); };
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };
  const unitDef = function () { return SB.unitDef.apply(this, arguments); };
  const soleOnField = function () { return SB.soleOnField.apply(this, arguments); };
  const clearSel = function () { return SB.clearSel.apply(this, arguments); };
  const selectedMats = function () { return SB.selectedMats.apply(this, arguments); };
  const matchRecipe = function () { return SB.matchRecipe.apply(this, arguments); };
  const deployCost = function () { return SB.deployCost.apply(this, arguments); };
  const togglePickCard = function () { return SB.togglePickCard.apply(this, arguments); };
  const commandCost = function () { return SB.commandCost.apply(this, arguments); };
  const sendSlotPick = function () { return SB.sendSlotPick.apply(this, arguments); };

  /* ---------------- 需要玩家自己选：弃牌 / 扣己方血 ---------------- */

  function pendingList() {
    const v = S.view;
    if (!v || v.spectator || !v.me || !Array.isArray(v.me.pending)) return [];
    return v.me.pending;
  }

  function matchPickFilter(cd, f) {
    if (!f) return true;
    if (f.type && cd.type !== f.type) return false;
    if (f.minLevel && !((cd.level || 0) >= f.minLevel)) return false;
    if (f.maxLevel && !((cd.level || 0) <= f.maxLevel)) return false;
    return true;
  }

  function renderPick() {
    const wrap = $('pickPanel');
    if (!wrap) return;
    if (!S.view || S.view.spectator) { wrap.classList.add('hidden'); return; }
    const list = pendingList();
    if (!list.length) { wrap.classList.add('hidden'); S.pickSel.clear(); S.pickOrder = []; S.pickKey = ''; return; }
    const item = list[0];
    const key = item.kind + '|' + (item.n || '') + '|' + (item.value || '') + '|' + (item.reason || '') +
      '|' + (item.remaining || '') + '|' + (item.unitUid || '') + '|' + S.view.me.hand.length + '|' + S.view.turn +
      '|' + (item.status || '') + '|' + (item.cids || []).join(',') + '|' + (item.uids || []).join(',');
    if (key !== S.pickKey) { S.pickKey = key; S.pickSel.clear(); S.pickOrder = []; }

    wrap.classList.remove('hidden');
    const titles = {
      discard: '选择要弃掉的牌',
      allyDamage: '选择承受伤害的单位',
      suppress: '选择要压制的单位',
      repairPick: '选择要修复的单位',
      immediateAttackPick: '选择立即攻击目标',
      handToGravePick: '选择要放入墓地的手牌',
      graveUnitPick: '从墓地选择单位',
      viewHandBottomPick: '查看敌方手牌',
      exilePick: '选择要放逐的单位',
      slotPick: '选择部署位置', ritualAllyPick: '选择要立即攻击的己方单位',
      harmOrLifePick: '选择御灶神的效果',
      feastPick: '选择承受雏见泽症候群伤害的单位'
    };
    $('pickTitle').textContent = item.kind === 'suppress' && item.status === 'pressure'
      ? '选择要遏制的单位'
      : (titles[item.kind] || '选择');
    $('pickRule').textContent =
      item.kind === 'discard'
        ? '规则：弃牌由你自己挑' + (item.filter ? '（只能选符合条件的牌）' : '') + (S.view.yourTurn ? '' : '（对手的效果，轮到你也能先选）')
        : item.kind === 'suppress'
          ? (item.status === 'pressure'
            ? '规则：只能选敌方场上单位与装置；不可压制不挡遏制；不能跳过'
            : '规则：可选双方场上任意单位（含装置）；不可压制与按隐匿规则不可选的目标不能选；也可以跳过本次压制')
          : item.kind === 'slotPick'
              ? '规则：选一个空的部署槽让入场的单位落位（不占槽的单位不会让你选）'
              : item.kind === 'exilePick' ? '规则：可选双方场上任意单位与装置（不含来源自身）；隐匿与不可被放逐的目标不能选，不能跳过'
            : item.kind === 'repairPick'
              ? '规则：选任意场上单位（含自己/敌方）修复；或跳过获得生命 +1'
              : item.kind === 'immediateAttackPick'
                ? '规则：必须完成这次立即攻击，不能跳过或做其它操作'
                : item.kind === 'handToGravePick' || item.kind === 'graveUnitPick'
                  ? '规则：每一步都不能取消或撤回'
                  : item.kind === 'viewHandBottomPick'
                    ? '规则：选中的牌加入敌方牌库底；选定后不可撤回，也可以放弃此步'
                    : item.kind === 'harmOrLifePick'
                      ? '规则：失去 1 点生命，或让 1 个己方单位/装置承受 ' + (item.value || 0) + ' 伤害；二选一，不能跳过或取消'
                      : item.kind === 'feastPick'
                        ? '规则：选择一个己方单位或装置承受 ' + (item.value || 0) + ' 伤害；不能跳过'
                        : item.kind === 'allyDamage'
                          ? '规则：这 ' + (item.value || 0) + ' 点伤害落在你选的己方单位或装置上；不能跳过'
                          : '规则：这 ' + (item.value || 0) + ' 点伤害落在你选的单位上';
    const body = $('pickBody');
    body.innerHTML = '';
    // 额外待选（抽牌选 1 进墓地 / 选 1 个低等级单位消灭）由 mid.js 扩展渲染，命中则直接返回
    if (SB.renderExtraPick && SB.renderExtraPick(item, body)) return;
    if (item.kind === 'discard') {
      const hand = S.view.me.hand || [];
      $('pickTip').textContent = (item.reason || '弃牌') + ' · 已选 ' + S.pickSel.size + '/' + item.n;
      hand.forEach((hc, i) => {
        const cd = def(hc.cid);
        const legal = matchPickFilter(cd, item.filter);
        const pill = E('button', 'pick-pill' + (S.pickSel.has(i) ? ' on' : ''));
        pill.disabled = !legal;
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level || 1] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        if (cd.type === 'command') pill.appendChild(E('span', 'pp-cost', '费 ' + (cd.cost || 0)));
        else pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        if (legal) {
          pill.onclick = (ev) => {
            ev.stopPropagation();
            togglePickCard(i, item);
          };
        }
        body.appendChild(pill);
      });
      const btn = E('button', 'btn primary pick-confirm', S.pickSel.size === item.n ? '确认弃掉这 ' + item.n + ' 张' : '还要再选 ' + (item.n - S.pickSel.size) + ' 张');
      btn.disabled = S.pickSel.size !== item.n;
      btn.onclick = () => {
        const cards = [...S.pickSel];
        S.pickSel.clear();
        S.pickOrder = [];
        // 先让选中的牌“飞走”，再发请求，避免刚点确认画面就整块刷新
        body.querySelectorAll('.pick-pill.on').forEach((el) => el.classList.add('dropping'));
        btn.disabled = true;
        setTimeout(() => send({ t: 'action', action: { type: 'discardPick', cards } }), 150);
      };
      body.appendChild(btn);
      return;
    }
    // 沙耶香：选择任意场上单位修复，或跳过（生命 +1）
    if (item.kind === 'repairPick') {
      $('pickTip').textContent = item.reason || '选择要修复的单位';
      const all = [];
      (S.view.me.field || []).forEach((u) => { if (u) all.push(u); });
      (S.view.foe.field || []).forEach((u) => { if (u) all.push(u); });
      all.forEach((u) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name + (u.owner === S.view.me.id ? '' : '（敌）')));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + '（' + u.hpMax + '）'));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'repairPick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      if (!all.length) $('pickTip').textContent = '场上没有单位：跳过修复，生命 +1。';
      const skipBtn = E('button', 'btn ghost small pick-confirm', '跳过（生命 +1）');
      skipBtn.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'repairPick', skip: true } });
      };
      body.appendChild(skipBtn);
      return;
    }
    // 碎裂 / 巴麻美：选择立即攻击的目标（必须完成）
    if (item.kind === 'immediateAttackPick') {
      $('pickTip').textContent = (item.reason || '选择立即攻击的目标') +
        ' · 还需攻击 ' + (item.remaining || 1) + ' 次（必须完成）';
      const foes = (S.view.foe.field || []).filter(Boolean);
      if (foes.length) {
        foes.forEach((u) => {
          const pill = E('button', 'pick-pill targetable');
          pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
          pill.appendChild(E('span', 'pp-name', u.name));
          pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp));
          pill.onclick = (ev) => {
            ev.stopPropagation();
            send({ t: 'action', action: { type: 'immediateAttackPick', target: { kind: 'unit', uid: u.uid } } });
          };
          body.appendChild(pill);
        });
      } else {
        const btn = E('button', 'btn primary pick-confirm', '攻击敌方玩家');
        btn.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'immediateAttackPick', target: { kind: 'player' } } });
        };
        body.appendChild(btn);
      }
      return;
    }
    // 奇迹与魔法第 1 步：选 1 张手牌放入墓地
    if (item.kind === 'handToGravePick') {
      $('pickTip').textContent = (item.reason || '选择 1 张手牌放入墓地') + '（不可取消）';
      const hand = S.view.me.hand || [];
      hand.forEach((hc, i) => {
        const cd = def(hc.cid);
        const pill = E('button', 'pick-pill');
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level || 1] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        if (cd.type === 'command') pill.appendChild(E('span', 'pp-cost', '费 ' + (cd.cost || 0)));
        else pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'handToGravePick', hand: i } });
        };
        body.appendChild(pill);
      });
      return;
    }
    // 奇迹与魔法第 2 步：从己方阵亡区选 1 张单位牌加入手牌
    if (item.kind === 'graveUnitPick') {
      $('pickTip').textContent = (item.reason || '从己方阵亡区选择 1 张单位加入手牌') + '（不可取消）';
      const grave = S.view.me.grave || [];
      grave.forEach((cid, idx) => {
        const cd = def(cid);
        if (!cd || cd.type !== 'unit') return;
        const pill = E('button', 'pick-pill');
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'graveUnitPick', index: idx } });
        };
        body.appendChild(pill);
      });
      return;
    }
    // 见闻色：查看敌方手牌，点 1 张放回其牌库底，或放弃此步
    if (item.kind === 'viewHandBottomPick') {
      $('pickTip').textContent = (item.reason || '查看敌方手牌') + '（选定后不可撤回）';
      const cards = Array.isArray(item.cards) ? item.cards : [];
      cards.forEach((c, i) => {
        const cd = def(c.cid);
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level || 1] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        if (cd.type === 'command') pill.appendChild(E('span', 'pp-cost', '费 ' + (cd.cost || 0)));
        else pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'viewHandBottomPick', index: i } });
        };
        body.appendChild(pill);
      });
      const skipBtn = E('button', 'btn ghost small pick-confirm', '放弃此步');
      skipBtn.title = '不移动敌方手牌，直接结束这张指令';
      skipBtn.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'viewHandBottomPick', skip: true } });
      };
      body.appendChild(skipBtn);
      return;
    }
    // 效果入场：选择空部署槽（衍生物 / 免费部署 / 除外返回）
    if (item.kind === 'slotPick') {
      const slots = (S.view.me.field || []).map((u, i) => (u ? -1 : i)).filter((i) => i >= 0);
      $('pickTip').textContent = slots.length ? ((item.reason || '选择部署位置') + ' · 点一个空部署槽') : '没有空的部署槽。';
      slots.forEach((slot) => body.appendChild(E('button', 'pick-pill targetable', '第 ' + (slot + 1) + ' 槽')));
      Array.from(body.children).forEach((pill, k) => {
        pill.onclick = (ev) => { ev.stopPropagation(); sendSlotPick(slots[k]); };
      });
      return;
    }
    // 压制（虹夏）/ 遏制（黑金锯手，status:'pressure'）/ 放逐：候选 = 场上单位 + 装置并按隐匿规则过滤
    if (item.kind === 'suppress' || item.kind === 'exilePick') {
      const pressure = item.status === 'pressure';
      const exile = item.kind === 'exilePick';
      $('pickTip').textContent = item.reason || (exile ? '选择要放逐的单位' : pressure ? '选择要遏制的单位' : '选择要压制的单位');
      const v = S.view;
      // 压制排除不可压制；遏制不排除不可压制；放逐排除 noExile 与来源自身。该方还有非隐匿单位时隐匿单位不可选
      const sidePicks = (pl, own) => {
        const list = (pl.field || []).concat(pl.devices || []).filter(Boolean);
        const anyPublic = list.some((x) => !(x.kw && x.kw.stealth));
        return list.filter((u) => {
          if (exile) return !(u.kw && u.kw.noExile) && !(own && String(u.uid) === String(item.sourceUid || '')) && (own || !(u.kw && u.kw.stealth) || !anyPublic);
          return (pressure || !(u.kw && u.kw.unsuppressible)) && (!(u.kw && u.kw.stealth) || !anyPublic);
        });
      };
      const picks = pressure
        ? sidePicks(v.foe, false).map((u) => ({ u, own: false }))
        : sidePicks(v.me, true).map((u) => ({ u, own: true })).concat(sidePicks(v.foe, false).map((u) => ({ u, own: false })));
      picks.forEach(({ u, own }) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name + (own ? '（己方）' : '（敌方）') + (u.kw && u.kw.device ? '（装置）' : '')));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + (u.suppress ? ' · 压制 ' + u.suppress : '') + (u.pressure ? ' · 遏制 ' + u.pressure : '')));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: exile ? 'exilePick' : 'suppressPick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      if (!picks.length) $('pickTip').textContent = exile ? '场上没有可以放逐的单位。' : pressure ? '场上没有可以遏制的单位。' : '场上没有可以压制的单位。';
      if (!pressure && !exile) {
        const skipBtn = E('button', 'btn ghost small pick-confirm', '跳过效果');
        skipBtn.title = '不压制任何单位，结束本次选择';
        skipBtn.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'suppressPick', skip: true } });
        };
        body.appendChild(skipBtn);
      }
      return;
    }

    // 御灶神：失去 1 点生命，或让 1 个己方单位/装置承受伤害（二选一，不可跳过/取消）
    if (item.kind === 'harmOrLifePick') {
      $('pickTip').textContent = item.reason || '御灶神：失去 1 点生命，或让一个己方单位/装置承受伤害';
      const me = S.view.me;
      const all = (me.field || []).concat(me.devices || []).filter(Boolean);
      const uids = Array.isArray(item.uids) ? item.uids.map(String) : null;
      const cands = uids ? all.filter((u) => uids.indexOf(String(u.uid)) >= 0) : all;
      const lifeBtn = E('button', 'pick-pill targetable');
      lifeBtn.appendChild(E('span', 'pp-name', '失去 1 点生命'));
      lifeBtn.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'harmOrLifePick', life: true } });
      };
      body.appendChild(lifeBtn);
      cands.forEach((u) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name + (u.kw && u.kw.device ? '（装置）' : '')));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + ' · 耐 ' + u.dur));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'harmOrLifePick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      return;
    }

    // 雏见泽症候群：御灶神的主人选择己方单位/装置承受伤害（不可跳过；非当前回合玩家也可选）
    if (item.kind === 'feastPick') {
      $('pickTip').textContent = item.reason || '雏见泽症候群：选择 1 个己方单位或装置承受伤害';
      const me = S.view.me;
      const all = (me.field || []).concat(me.devices || []).filter(Boolean);
      const uids = Array.isArray(item.uids) ? item.uids.map(String) : null;
      const cands = uids ? all.filter((u) => uids.indexOf(String(u.uid)) >= 0) : all;
      cands.forEach((u) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name + (u.kw && u.kw.device ? '（装置）' : '')));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + ' · 耐 ' + u.dur));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'feastPick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      if (!cands.length) $('pickTip').textContent = '没有可以承受伤害的己方单位或装置。';
      return;
    }

    // 扣己方血：有 uids 时只列这些候选（己方单位 + 装置），否则退回部署槽单位；不可跳过
    $('pickTip').textContent = (item.reason || '') + '（' + item.value + ' 伤害）';
    const me = S.view.me;
    const allMine = (me.field || []).concat(me.devices || []).filter(Boolean);
    const uids = Array.isArray(item.uids) && item.uids.length ? item.uids.map(String) : null;
    const field = uids
      ? allMine.filter((u) => uids.indexOf(String(u.uid)) >= 0)
      : (me.field || []).filter(Boolean);
    if (!field.length) {
      $('pickTip').textContent = '没有可以承受伤害的单位，伤害落空。';
      return;
    }
    field.forEach((u) => {
      const pill = E('button', 'pick-pill targetable');
      pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
      pill.appendChild(E('span', 'pp-name', u.name + (u.kw && u.kw.device ? '（装置）' : '')));
      pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + ' · 耐 ' + u.dur));
      pill.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'allyDamagePick', uid: u.uid } });
      };
      body.appendChild(pill);
    });
  }

  /* ---------------- 选中牌的完整说明（卡牌详情条） ---------------- */

  function kwDescOf(k) { return (S.kwDesc && S.kwDesc[k]) || ''; }

  /* 当前该为哪张牌展示详情：手牌选中 / 指令选目标 / 攻击中的单位 */
  function detailSource() {
    if (!S.view) return null;
    const v = S.view;
    // 弃牌挑选：详情条跟着最后点选的那张走
    const pend = pendingList()[0];
    if (pend && pend.kind === 'discard' && S.pickOrder.length && v.me.hand) {
      const pi = S.pickOrder[S.pickOrder.length - 1];
      if (v.me.hand[pi]) return { cd: def(v.me.hand[pi].cid), unit: null, mode: 'pick' };
    }
    if (S.cmd && S.cmd.i != null && v.me.hand && v.me.hand[S.cmd.i]) {
      return { cd: def(v.me.hand[S.cmd.i].cid), unit: null, mode: 'cmd' };
    }
    if (S.sel && S.sel.type === 'hand' && v.me.hand && v.me.hand[S.sel.i]) {
      return { cd: def(v.me.hand[S.sel.i].cid), unit: null, mode: S.sel.type };
    }
    if (S.sel && S.sel.type === 'cmd' && v.me.hand && v.me.hand[S.sel.i]) {
      return { cd: def(v.me.hand[S.sel.i].cid), unit: null, mode: S.cmd ? 'cmd' : 'cmdsel' };
    }
    if (S.sel && S.sel.type === 'attack') {
      const u = v.me.field.find((x) => x && x.uid === S.sel.uid);
      if (u) return { cd: unitDef(u), unit: u, mode: 'attack' };
    }
    // 只是推开查看（对手回合等场景），不产生任何操作
    if (S.handView != null && v.me.hand && v.me.hand[S.handView]) {
      return { cd: def(v.me.hand[S.handView].cid), unit: null, mode: 'view' };
    }
    return null;
  }

  function detailAction(src) {
    const v = S.view;
    const cd = src.cd;
    if (src.mode === 'attack') {
      const u = src.unit;
      if (!v.yourTurn || v.phase !== 'play') return '现在不是你的回合，不能攻击。';
      if (u.stunned) return '眩晕中：本回合不能攻击。';
      if ((u.attacksLeft || 0) <= 0) return '本回合已经行动过（攻击次数用完了）。';
      const akw = u.kw || {};
      if (u.sick && !akw.swift && !akw.flash) return '部署当回合不能攻击，要等下一回合（“迅速”可攻击敌方单位，“闪击”还能攻击玩家）。';
      if ((u.suppress || 0) >= 2) return '压制 ' + u.suppress + ' 层：不能攻击。';
      const cost = akw.immediate ? 0 : ((S.cfg.attackCost || 0) + (u.suppress || 0));
      if (v.me.ap < cost) return '行动点不够：攻击需要 ' + cost + '，现在 ' + v.me.ap + '。';
      if (u.sick && !akw.flash && !v.foe.field.some(Boolean)) return '部署当回合：敌方场上没有单位，不能攻击玩家，要等下一回合再攻击。';
      if (u.sick && !akw.flash) return '可以攻击：部署当回合只能点一个敌方单位（不能攻击玩家）。';
      if (v.foe.field.some(Boolean)) return '可以攻击：点一个敌方单位（敌方场上有单位时不能攻击玩家）。';
      return '可以攻击：点一个敌方单位，或点对手信息栏打脸。';
    }
    if (src.mode === 'cmd') {
      const minTxt = cd.targetMinLevel ? '（当前等级 ≥ ' + (ROMAN[cd.targetMinLevel] || cd.targetMinLevel) + '）' : '';
      return '指令目标：点一个' + (S.cmd && S.cmd.kind === 'enemyUnit' ? '敌方单位' : (S.cmd && S.cmd.kind === 'unit' ? '场上单位（含装置）' : '己方单位')) + minTxt + '。';
    }
    if (src.mode === 'pick') {
      return '已选 ' + S.pickSel.size + ' 张：继续点手牌选择，选够后点「确认弃掉」。';
    }
    if (src.mode === 'view') {
      return v.yourTurn ? '现在只是查看牌面：点这张牌可以选中它。' : '现在不是你的回合，只能查看牌面。';
    }
    if (src.mode === 'cmdsel') {
      return '已选中：点中栏的「打出」打出这张指令，Esc 取消。';
    }
    if (cd.type === 'command') {
      const cost = commandCost(cd);
      return v.me.ap < cost
        ? ('费用 ' + cost + '，行动点不够（现在 ' + v.me.ap + '）。')
        : ('费用 ' + cost + '：可以直接打出。');
    }
    if ((cd.level || 1) === 1) {
      const cost = deployCost(cd);
      return v.me.ap < cost
        ? ('可部署，但行动点不够（需要 ' + cost + '，现在 ' + v.me.ap + '）。')
        : ('可部署（消耗 ' + cost + ' 行动点）：点一个空部署槽。');
    }
    if (cd.kw && cd.kw.directDeploy) {
      const cost = deployCost(cd);
      return v.me.ap < cost
        ? ('可直接部署，但行动点不够（需要 ' + cost + '，现在 ' + v.me.ap + '）。')
        : ('可直接部署（消耗 ' + cost + ' 行动点）：点一个空部署槽；也可以拿 Ⅰ 级单位升变。');
    }
    if (cd.kw && cd.kw.directDeployIfSole && soleOnField()) {
      const cost = deployCost(cd);
      return v.me.ap < cost
        ? ('可直接部署，但行动点不够（需要 ' + cost + '，现在 ' + v.me.ap + '）。')
        : ('己方唯一单位：可直接部署（消耗 ' + cost + ' 行动点），点一个空部署槽；也可以拿 Ⅰ 级单位升变。');
    }
    const recs = (S.cfg.upgradeRecipes || {})[cd.level] || [];
    const recTxt = recs.map((r) => Object.keys(r).map((lv) => ROMAN[Number(lv)] + '×' + r[lv]).join('+')).join(' 或 ');
    const ok = matchRecipe(cd.level, selectedMats());
    const upCost = S.cfg.upgradeCost || 0;
    return '升变需要 ' + (recTxt || '未配置配方') +
      '；已选材料：' + (selectedMats().map((u) => ROMAN[u.level]).join('+') || '无') +
      (ok ? '，可以升变' + (upCost ? '（消耗 ' + upCost + ' 行动点）' : '（不消耗行动点）') + '：点一个空部署槽（材料腾出的槽也可选）完成。' : '。');
  }

  function renderCardDetail() {
    const box = $('cardDetail');
    if (!box) return;
    const raw = detailSource();
    const key = raw ? (raw.cd.id + '|' + (raw.unit ? raw.unit.uid : '') + '|' + raw.mode) : '';
    if (key !== S.detailKey) { S.detailKey = key; S.detailOff = false; }
    const src = S.detailOff ? null : raw;
    if (!src) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML = '';

    const prev = E('div', 'cd-preview');
    prev.appendChild(buildCard(src.cd, src.unit || null, {}));
    box.appendChild(prev);

    const body = E('div', 'cd-body');
    const head = E('div', 'cd-head');
    head.appendChild(E('span', 'cd-name', src.cd.name));
    const bits = [];
    if (src.cd.type === 'command') {
      bits.push('指令', '费用 ' + commandCost(src.cd));
    } else {
      const lv = src.unit ? src.unit.level : (src.cd.level || 1);
      const atk = src.unit ? src.unit.atk : (src.cd.atk || 0);
      const hp = src.unit ? src.unit.hp : (src.cd.hp || 0);
      const dur = src.unit ? src.unit.dur : src.cd.dur;
      bits.push('单位 ' + (ROMAN[lv] || ''), '攻 ' + atk + ' / 血 ' + hp + (dur == null ? '' : ' / 耐 ' + dur));
      if (src.unit && src.unit.stunned) bits.push('眩晕中');
      if (src.unit && src.unit.sick) bits.push('部署当回合');
    }
    head.appendChild(E('span', 'cd-meta', bits.join(' · ')));
    const close = E('button', 'cd-close', '×');
    close.title = '收起说明';
    close.onclick = (ev) => {
      ev.stopPropagation();
      S.detailOff = true;
      // 详情条的 × 等于“点其它区域”：收起说明并取消选中、恢复堆叠
      const cur = pendingList()[0];
      if (!(cur && cur.kind === 'discard')) clearSel();
      renderTable();
    };
    head.appendChild(close);
    body.appendChild(head);

    const kw = (src.unit ? src.unit.kw : src.cd.kw) || {};
    const keys = playerKws(kw);
    if (keys.length) {
      const kwBox = E('div', 'cd-kws');
      keys.forEach((k) => {
        const val = kw[k];
        const row = E('div', 'cd-kw-row');
        row.appendChild(E('span', 'cd-kw-name', (S.kwText[k] || k) + (typeof val === 'number' ? ' ' + val : '')));
        const desc = kwDescOf(k);
        if (desc) row.appendChild(E('span', 'cd-kw-desc', desc));
        kwBox.appendChild(row);
      });
      body.appendChild(kwBox);
    }

    body.appendChild(E('div', 'cd-text', src.cd.text || '这张牌没有额外说明。'));
    body.appendChild(E('div', 'cd-act', detailAction(src)));
    box.appendChild(body);
  }


  Object.assign(SB, { pendingList, renderPick, matchPickFilter, kwDescOf, detailSource, detailAction, renderCardDetail });
})(window.SB = window.SB || {});
