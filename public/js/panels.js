'use strict';
/** 待选面板：中线选择条（#pickPanel）、右栏候选列表（#infoRail）与场上直选过滤 */
(function (SB) {
  const { $, ROMAN, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, def } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const send = function () { return SB.send.apply(this, arguments); };

  // 右栏候选列表承接的 4 种待选（非公开 / 非场上来源）
  const RAIL_KINDS = ['addOneOfPick', 'drawGravePick', 'graveUnitPick', 'viewHandBottomPick'];
  // 场上单位 / 装置直选的 10 种待选（点牌桌上的合法目标即发动作）
  const FIELD_KINDS = ['allyDamage', 'suppress', 'repairPick', 'immediateAttackPick', 'exilePick',
    'destroyLowPick', 'ritualAllyPick', 'feastPick', 'harmOrLifePick', 'fieldPick'];

  const TITLES = {
    discard: '选择要弃掉的牌',
    allyDamage: '选择承受伤害的单位',
    suppress: '选择要压制的单位',
    repairPick: '选择要修复的单位',
    immediateAttackPick: '选择立即攻击的目标',
    handToGravePick: '选择要放入墓地的手牌',
    handToDeckPick: '选择要放回牌库顶的手牌',
    graveUnitPick: '从墓地选择单位',
    viewHandBottomPick: '查看敌方手牌',
    exilePick: '选择要放逐的单位',
    slotPick: '选择部署位置',
    ritualAllyPick: '选择要立即攻击的己方单位',
    harmOrLifePick: '选择御灶神的效果',
    feastPick: '选择承受雏见泽症候群伤害的单位',
    addOneOfPick: '选择要加入手牌的卡',
    drawGravePick: '选择 1 张抽到的牌加入墓地',
    destroyLowPick: '选择要消灭的单位',
    fieldPick: '选择场上的目标'
  };

  /* ---------------- 待选：列表 / 过滤 ---------------- */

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

  function isFieldPick(item) {
    return !!(item && FIELD_KINDS.indexOf(item.kind) >= 0);
  }

  /* 修复待选跳过时的回血量：默认沙耶香 +1，本间芽衣子为 0（跳过不回血） */
  function repairSkipHeal(item) {
    return item && item.skipHeal != null ? (Number(item.skipHeal) || 0) : 1;
  }

  /* 一方场上的单位 + 装置（去掉空槽） */
  function sidePool(pl) {
    return (pl.field || []).concat(pl.devices || []).filter(Boolean);
  }

  /* 这一方还有非隐匿的牌时，隐匿牌不可被选中 */
  function stealthHidden(pl, u) {
    if (!(u.kw && u.kw.stealth)) return false;
    return sidePool(pl).some((x) => x.uid !== u.uid && !(x.kw && x.kw.stealth));
  }

  /* 一个单位 / 装置是不是当前场上直选的合法目标；不是则给出原因（只用本地状态预判，判定在服务器） */
  function fieldPickCand(item, u, own) {
    const v = S.view;
    if (!v || !item || !u) return { ok: false, why: '' };
    const kind = item.kind;
    const pl = own ? v.me : v.foe;
    const isDev = !!(u.kw && u.kw.device);
    const uid = String(u.uid);
    if (kind === 'repairPick') {
      if (isDev && !item.devices) return { ok: false, why: '只能选择场上的单位（不含装置）' };
      return { ok: true, why: '' };
    }
    if (kind === 'ritualAllyPick') {
      if (!own) return { ok: false, why: '这个效果只能选择己方场上的单位' };
      return isDev ? { ok: false, why: '只能选择己方场上的非装置单位' } : { ok: true, why: '' };
    }
    if (kind === 'immediateAttackPick') {
      if (own) return { ok: false, why: '这个效果只能选择敌方单位' };
      return isDev ? { ok: false, why: '只能选择敌方场上的单位（不含装置）' } : { ok: true, why: '' };
    }
    if (kind === 'suppress') {
      const pressure = item.status === 'pressure';
      if (pressure && own) return { ok: false, why: '遏制只能选择敌方场上的单位与装置' };
      if (!pressure && u.kw && u.kw.unsuppressible) return { ok: false, why: '该单位不可被压制' };
      if (stealthHidden(pl, u)) return { ok: false, why: '该单位处于隐匿状态，无法被选中' };
      return { ok: true, why: '' };
    }
    if (kind === 'exilePick') {
      if (own && uid === String(item.sourceUid || '')) return { ok: false, why: '不能放逐来源自身' };
      if (u.kw && u.kw.noExile) return { ok: false, why: '该单位不能被放逐' };
      if (!own && stealthHidden(pl, u)) return { ok: false, why: '该单位处于隐匿状态，无法被选中' };
      return { ok: true, why: '' };
    }
    if (kind === 'destroyLowPick') {
      const maxLv = item.maxLevel == null ? 2 : item.maxLevel;
      if (own && uid === String(item.sourceUid || '')) return { ok: false, why: '不能消灭来源自身' };
      if (!own && stealthHidden(pl, u)) return { ok: false, why: '该单位处于隐匿状态，无法被选中' };
      if (u.level > maxLv) return { ok: false, why: '该单位当前等级高于 ' + (ROMAN[maxLv] || maxLv) + '，不能被消灭' };
      return { ok: true, why: '' };
    }
    if (kind === 'allyDamage') {
      if (!own) return { ok: false, why: '这次伤害只能选择己方单位或装置' };
      const uids = Array.isArray(item.uids) && item.uids.length ? item.uids.map(String) : null;
      if (uids) return uids.indexOf(uid) >= 0 ? { ok: true, why: '' } : { ok: false, why: '这个单位不在可选范围内' };
      return isDev ? { ok: false, why: '这次伤害只能落在己方场上单位上' } : { ok: true, why: '' };
    }
    if (kind === 'feastPick' || kind === 'harmOrLifePick') {
      if (!own) return { ok: false, why: '这个效果只能选择己方单位或装置' };
      const uids = Array.isArray(item.uids) ? item.uids.map(String) : null;
      if (uids && uids.indexOf(uid) < 0) return { ok: false, why: '这个单位不在可选范围内' };
      return { ok: true, why: '' };
    }
    // 通用场上手选：side=ally 只认己方；给了 uids 只认 uids；否则按 devices 与敌方隐匿过滤
    if (kind === 'fieldPick') {
      if (item.side === 'ally' && !own) return { ok: false, why: '这个效果只能选择己方场上的单位或装置' };
      const uids = Array.isArray(item.uids) && item.uids.length ? item.uids.map(String) : null;
      if (uids) return uids.indexOf(uid) >= 0 ? { ok: true, why: '' } : { ok: false, why: '这个单位不在可选范围内' };
      if (!item.devices && isDev) return { ok: false, why: '只能选择场上的单位（不含装置）' };
      if (!own && stealthHidden(pl, u)) return { ok: false, why: '该单位处于隐匿状态，无法被选中' };
      return { ok: true, why: '' };
    }
    return { ok: false, why: '' };
  }

  /* 当前待选的全部合法场上目标（用于“场上没有可选的…”提示） */
  function pickTargets(item) {
    const v = S.view;
    if (!v) return { me: [], foe: [] };
    const keep = (pl, own) => sidePool(pl).filter((u) => fieldPickCand(item, u, own).ok);
    return { me: keep(v.me, true), foe: keep(v.foe, false) };
  }

  /* ---------------- 选择条的标题 / 提示 / 规则 ---------------- */

  function pickTitleOf(item) {
    if (item.kind === 'suppress' && item.status === 'pressure') return '选择要遏制的单位';
    return TITLES[item.kind] || '选择';
  }

  function pickRuleOf(item) {
    const v = S.view;
    switch (item.kind) {
      case 'discard':
        return '规则：弃牌由你自己挑' + (item.filter ? '（只能选符合条件的牌）' : '') +
          (v.yourTurn ? '' : '（对手的效果，轮到你也能先选）');
      case 'suppress':
        return item.status === 'pressure'
          ? '规则：只能选敌方场上单位与装置；不可压制不挡遏制；不能跳过'
          : '规则：可选双方场上任意单位（含装置）；不可压制与按隐匿规则不可选的目标不能选；也可以跳过本次压制';
      case 'slotPick':
        return '规则：选一个空的部署槽让入场的单位落位（不占槽的单位不会让你选）';
      case 'exilePick':
        return '规则：可选双方场上任意单位与装置（不含来源自身）；隐匿与不可被放逐的目标不能选，不能跳过';
      case 'repairPick':
        return '规则：选任意场上单位（含自己/敌方' + (item.devices ? '与装置' : '') + '）修复；' +
          (repairSkipHeal(item) > 0 ? '或跳过获得生命 +' + repairSkipHeal(item) : '也可以跳过（不修复任何单位）');
      case 'immediateAttackPick':
        return '规则：必须完成这次立即攻击，不能跳过或做其它操作';
      case 'handToGravePick':
        return item.any
          ? (item.exact
            ? '规则：点手牌多选，必须正好选满 ' + item.max + ' 张才能确认；已选的牌再点一次取消'
            : '规则：点手牌任意多选（最多 ' + item.max + ' 张，可以一张都不选），再点确认；已选的牌再点一次取消')
          : '规则：每一步都不能取消或撤回';
      case 'handToDeckPick':
        return '规则：点手牌多选，必须正好选满 ' + item.max + ' 张才能确认；已选的牌再点一次取消';
      case 'graveUnitPick':
        return item.zone === 'discard'
          ? '规则：从己方弃牌区选 1 张单位牌加入手牌' + (item.canSkip ? '；也可以跳过本次取回' : '；不能跳过')
          : '规则：每一步都不能取消或撤回';
      case 'fieldPick':
        return '规则：只能点场上的合法目标（单位' + (item.devices ? '与装置' : '，不含装置') + '）' +
          (item.skip ? '；也可以跳过本次选择' : '；不能跳过');
      case 'viewHandBottomPick':
        return '规则：选中的牌加入敌方牌库底；选定后不可撤回，也可以放弃此步';
      case 'harmOrLifePick':
        return '规则：失去 1 点生命，或让 1 个己方单位/装置承受 ' + (item.value || 0) + ' 伤害；二选一，不能跳过或取消';
      case 'feastPick':
        return '规则：选择一个己方单位或装置承受 ' + (item.value || 0) + ' 伤害；不能跳过';
      case 'allyDamage':
        return '规则：这 ' + (item.value || 0) + ' 点伤害落在你选的己方单位或装置上；不能跳过';
      case 'addOneOfPick':
        return '规则：从下面的卡中选 1 张加入手牌' + (item.canSkip ? '，也可以跳过' : '，不能跳过');
      case 'ritualAllyPick':
        return '规则：只能选己方场上 1 张非装置单位；它会立即攻击 1 次、本回合无法升变、回合结束阵亡；不能跳过';
      case 'drawGravePick':
        return '规则：只能从刚抽到的这几张里选 1 张放入阵亡区（保留格挡）；不能跳过';
      case 'destroyLowPick':
        return '规则：可选双方场上当前等级不大于Ⅱ的单位与装置（不含来源自身）；敌方隐匿单位按隐匿规则不可选，不能跳过';
      default:
        return '规则：这 ' + (item.value || 0) + ' 点伤害落在你选的单位上';
    }
  }

  function pickTipOf(item) {
    const v = S.view;
    switch (item.kind) {
      case 'discard':
        return (item.reason || '弃牌') + ' · 已选 ' + S.pickSel.size + '/' + item.n;
      case 'repairPick': {
        const t = pickTargets(item);
        if (t.me.length + t.foe.length) return item.reason || '选择要修复的单位';
        return repairSkipHeal(item) > 0 ? '场上没有单位：跳过修复，生命 +' + repairSkipHeal(item) + '。' : '场上没有可选的单位：直接跳过。';
      }
      case 'immediateAttackPick':
        return (item.reason || '选择立即攻击的目标') + ' · 还需攻击 ' + (item.remaining || 1) + ' 次（必须完成）';
      case 'handToGravePick':
        if (item.any) return (item.reason || '选择任意张手牌加入墓地') + ' · 已选 ' + S.pickSel.size + '/' + item.max + ' 张';
        return (item.reason || '选择 1 张手牌放入墓地') + '（不可取消）';
      case 'handToDeckPick':
        return (item.reason || '选择要放回牌库顶的手牌') + ' · 已选 ' + S.pickSel.size + '/' + item.max + ' 张';
      case 'graveUnitPick':
        if (item.zone === 'discard') {
          return (item.reason || '从己方弃牌区选择 1 张单位加入手牌') + (item.canSkip ? '（可跳过）' : '');
        }
        return (item.reason || '从己方阵亡区选择 1 张单位加入手牌') + '（不可取消）';
      case 'viewHandBottomPick':
        return (item.reason || '查看敌方手牌') + '（选定后不可撤回）';
      case 'slotPick': {
        const empty = (v.me.field || []).filter((u) => !u).length;
        return empty ? ((item.reason || '选择部署位置') + ' · 点一个空部署槽') : '没有空的部署槽。';
      }
      case 'suppress':
      case 'exilePick': {
        const pressure = item.status === 'pressure';
        const exile = item.kind === 'exilePick';
        const t = pickTargets(item);
        const n = pressure ? t.foe.length : (t.me.length + t.foe.length);
        if (n) return item.reason || (exile ? '选择要放逐的单位' : pressure ? '选择要遏制的单位' : '选择要压制的单位');
        return exile ? '场上没有可以放逐的单位。' : pressure ? '场上没有可以遏制的单位。' : '场上没有可以压制的单位。';
      }
      case 'harmOrLifePick':
        return item.reason || '御灶神：失去 1 点生命，或让一个己方单位/装置承受伤害';
      case 'feastPick': {
        const t = pickTargets(item);
        return t.me.length ? (item.reason || '雏见泽症候群：选择 1 个己方单位或装置承受伤害') : '没有可以承受伤害的己方单位或装置。';
      }
      case 'ritualAllyPick': {
        const t = pickTargets(item);
        return t.me.length ? ((item.reason || '选择要立即攻击的己方单位') + '（不可取消）') : '没有可以立即攻击的己方单位。';
      }
      case 'destroyLowPick': {
        const t = pickTargets(item);
        return (t.me.length + t.foe.length) ? (item.reason || '选择要消灭的单位') : '场上没有符合条件的单位。';
      }
      case 'addOneOfPick':
        return (item.reason || '选择 1 张加入手牌') + (item.canSkip ? '（可跳过）' : '（不可跳过）');
      case 'drawGravePick':
        return (item.reason || '选择 1 张抽到的牌加入墓地') + '（不可取消）';
      case 'allyDamage': {
        const t = pickTargets(item);
        return t.me.length ? ((item.reason || '') + '（' + item.value + ' 伤害）') : '没有可以承受伤害的单位，伤害落空。';
      }
      case 'fieldPick': {
        const t = pickTargets(item);
        return (t.me.length + t.foe.length) ? (item.reason || '选择场上的目标') : '场上没有可选的合法目标。';
      }
      default:
        return item.reason || '';
    }
  }

  /* 选择条里的按钮：确认 / 跳过 / 打玩家 / 失去生命（直选类不放 pill） */
  function fillPickBody(item, body) {
    const skipBtn = (text, title, action) => {
      const b = E('button', 'btn ghost small pick-confirm', text);
      b.title = title;
      b.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action });
      };
      body.appendChild(b);
      return b;
    };
    if (item.kind === 'discard') {
      const btn = E('button', 'btn primary pick-confirm',
        S.pickSel.size === item.n ? '确认弃掉这 ' + item.n + ' 张' : '还要再选 ' + (item.n - S.pickSel.size) + ' 张');
      btn.disabled = S.pickSel.size !== item.n;
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const cards = [...S.pickSel];
        S.pickSel.clear();
        S.pickOrder = [];
        // 先让选中的牌“飞走”，再发请求，避免刚点确认画面就整块刷新
        const hand = $('myHand');
        if (hand) hand.querySelectorAll('.card.selected').forEach((el) => el.classList.add('dropping'));
        btn.disabled = true;
        setTimeout(() => send({ t: 'action', action: { type: 'discardPick', cards } }), 150);
      };
      body.appendChild(btn);
      return;
    }
    if (item.kind === 'handToGravePick' && item.any) {
      // 任意张模式：确认按钮始终可点（0 张也能确认），确认后把手牌下标一并发出；
      // exact（必须选满，如终末）时选满 max 张才可点
      const n = S.pickSel.size;
      const full = n === item.max;
      const btn = E('button', 'btn primary pick-confirm',
        item.exact
          ? (full ? '确认放入墓地这 ' + n + ' 张' : '还要再选 ' + (item.max - n) + ' 张')
          : (n ? '确认放入墓地这 ' + n + ' 张' : '确认（不放入任何手牌）'));
      btn.disabled = !!item.exact && !full;
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const cards = [...S.pickSel];
        S.pickSel.clear();
        S.pickOrder = [];
        btn.disabled = true;
        send({ t: 'action', action: { type: 'handToGravePick', cards } });
      };
      body.appendChild(btn);
      return;
    }
    if (item.kind === 'handToDeckPick') {
      // 必须选满 max 张（不足时 max 就是全部手牌）：选满才可确认，确认后把手牌下标一并发出
      const n = S.pickSel.size;
      const full = n === item.max;
      const btn = E('button', 'btn primary pick-confirm',
        full ? '确认放回牌库顶这 ' + n + ' 张' : '还要再选 ' + (item.max - n) + ' 张');
      btn.disabled = !full;
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const cards = [...S.pickSel];
        S.pickSel.clear();
        S.pickOrder = [];
        btn.disabled = true;
        send({ t: 'action', action: { type: 'handToDeckPick', cards } });
      };
      body.appendChild(btn);
      return;
    }
    if (item.kind === 'fieldPick') {
      if (item.skip) skipBtn('跳过效果', '不选择任何目标，继续结算', { type: 'fieldPick', skip: true });
      return;
    }
    if (item.kind === 'repairPick') {
      const heal = repairSkipHeal(item);
      skipBtn(heal > 0 ? '跳过（生命 +' + heal + '）' : '跳过（不修复）',
        heal > 0 ? '不修复任何单位，获得生命 +' + heal : '不修复任何单位，直接跳过',
        { type: 'repairPick', skip: true });
      return;
    }
    if (item.kind === 'immediateAttackPick') {
      // 敌方场上没有单位：中线给“攻击敌方玩家”按钮
      if (!(S.view.foe.field || []).some(Boolean)) {
        const btn = E('button', 'btn primary pick-confirm', '攻击敌方玩家');
        btn.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'immediateAttackPick', target: { kind: 'player' } } });
        };
        body.appendChild(btn);
      }
      return;
    }
    if (item.kind === 'suppress') {
      if (item.status !== 'pressure') skipBtn('跳过效果', '不压制任何单位，结束本次选择', { type: 'suppressPick', skip: true });
      return;
    }
    if (item.kind === 'graveUnitPick' && item.canSkip) {
      skipBtn('跳过取回', '不从弃牌区取回任何单位，继续结算这张指令', { type: 'graveUnitPick', skip: true });
    }
    if (item.kind === 'addOneOfPick') {
      if (item.canSkip) skipBtn('跳过加入手牌', '不加入任何牌，继续结算这张指令', { type: 'addOneOfPick', skip: true });
      return;
    }
    if (item.kind === 'viewHandBottomPick') {
      skipBtn('放弃此步', '不移动敌方手牌，直接结束这张指令', { type: 'viewHandBottomPick', skip: true });
      return;
    }
    if (item.kind === 'harmOrLifePick') {
      const b = E('button', 'btn ghost small pick-confirm', '失去 1 点生命');
      b.title = '不让单位承受伤害，改为自己失去 1 点生命';
      b.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'harmOrLifePick', life: true } });
      };
      body.appendChild(b);
    }
  }

  /* 中线选择条：标题 / 提示 / 规则写进 #pickPanel（与 #hintBar 互斥），#pickBody 只放按钮 */
  function renderPick() {
    const wrap = $('pickPanel');
    if (!wrap) return;
    if (!S.view || S.view.spectator) { wrap.classList.add('hidden'); return; }
    const list = pendingList();
    if (!list.length) { wrap.classList.add('hidden'); S.pickSel.clear(); S.pickOrder = []; S.pickKey = ''; return; }
    const item = list[0];
    const key = item.kind + '|' + (item.n || '') + '|' + (item.value || '') + '|' + (item.reason || '') +
      '|' + (item.remaining || '') + '|' + (item.unitUid || '') + '|' + S.view.me.hand.length + '|' + S.view.turn +
      '|' + (item.status || '') + '|' + (item.cids || []).join(',') + '|' + (item.uids || []).join(',') +
      '|' + (item.max || '');
    if (key !== S.pickKey) { S.pickKey = key; S.pickSel.clear(); S.pickOrder = []; }

    wrap.classList.remove('hidden');
    $('pickTitle').textContent = pickTitleOf(item);
    $('pickRule').textContent = pickRuleOf(item);
    $('pickTip').textContent = pickTipOf(item);
    const body = $('pickBody');
    body.innerHTML = '';
    fillPickBody(item, body);
  }

  /* ---------------- 右栏候选列表（4 种非公开 / 非场上来源待选） ---------------- */

  function railPickActive() {
    const item = pendingList()[0];
    return !!(item && RAIL_KINDS.indexOf(item.kind) >= 0);
  }

  /* 候选行：等级/指令 + 名称 + 攻血/费用 + › */
  function candRow(cd, onPick) {
    const row = E('button', 'cand-row');
    if (cd.type === 'command') {
      row.appendChild(E('span', 'cr-lv', '指令'));
      row.appendChild(E('span', 'cr-name', cd.name));
      row.appendChild(E('span', 'cr-meta', '费 ' + (cd.cost || 0)));
      if (cd.text) row.title = cd.text;
    } else {
      row.appendChild(E('span', 'cr-lv', ROMAN[cd.level || 1] || ''));
      row.appendChild(E('span', 'cr-name', cd.name));
      row.appendChild(E('span', 'cr-meta', (cd.atk || 0) + '/' + (cd.hp || 0)));
    }
    row.appendChild(E('span', 'cr-arrow', '›'));
    row.onclick = (ev) => {
      ev.stopPropagation();
      onPick();
    };
    return row;
  }

  /* 把当前待选的候选卡写进右栏信息栏；点击发原有动作 */
  function renderPickRail(box) {
    const item = pendingList()[0];
    if (!box || !item || !S.view) return;
    box.innerHTML = '';
    if (item.kind === 'addOneOfPick') {
      (item.cids || []).forEach((cid) => {
        box.appendChild(candRow(def(cid), () => send({ t: 'action', action: { type: 'addOneOfPick', cid } })));
      });
      return;
    }
    if (item.kind === 'drawGravePick') {
      (item.cards || []).forEach((c, idx) => {
        box.appendChild(candRow(def(c.cid), () => send({ t: 'action', action: { type: 'drawGravePick', index: idx } })));
      });
      return;
    }
    if (item.kind === 'graveUnitPick') {
      // zone='discard'（回忆）从弃牌区列单位候选；否则是奇迹与魔法的阵亡区候选
      const list = (item.zone === 'discard' ? S.view.me.discard : S.view.me.grave) || [];
      list.forEach((cid, idx) => {
        const cd = def(cid);
        if (!cd || cd.type !== 'unit') return;
        box.appendChild(candRow(cd, () => send({ t: 'action', action: { type: 'graveUnitPick', index: idx } })));
      });
      return;
    }
    if (item.kind === 'viewHandBottomPick') {
      (Array.isArray(item.cards) ? item.cards : []).forEach((c, idx) => {
        box.appendChild(candRow(def(c.cid), () => send({ t: 'action', action: { type: 'viewHandBottomPick', index: idx } })));
      });
    }
  }

  Object.assign(SB, { pendingList, matchPickFilter, isFieldPick, fieldPickCand, railPickActive, renderPickRail, renderPick });
})(window.SB = window.SB || {});
