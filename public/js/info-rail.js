'use strict';
/** 右栏信息栏：单位 / 装置详情（点击单位时停靠在 #infoRail，不再用悬浮窗） */
(function (SB) {
  const { $, ROMAN, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, toast, def, buildCard } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const send = function () { return SB.send.apply(this, arguments); };
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };
  const clearSel = function () { return SB.clearSel.apply(this, arguments); };
  const canAttackNow = function () { return SB.canAttackNow.apply(this, arguments); };
  const closeOverlay = function () { return SB.closeOverlay.apply(this, arguments); };
  const railPickActive = function () { return !!(SB.railPickActive && SB.railPickActive()); };
  const renderPickRail = function () { return SB.renderPickRail.apply(this, arguments); };
  const renderCardDetail = function () { return SB.renderCardDetail.apply(this, arguments); };

  /* ---------------- 信息栏（右内带唯一详情区） ---------------- */

  function infoRail() { return $('infoRail'); }

  /* 信息栏当前是不是显示着单位详情 */
  function infoOpen() { return !!S.float; }

  /* 收起单位详情并清空信息栏（下一次重绘会按优先级补回候选 / 卡牌详情 / 留空） */
  function closeUnitInfo() {
    S.float = null;
    const box = infoRail();
    if (box) box.innerHTML = '';
  }

  /* 按 uid 在最新 view 里找这个单位，并判断是不是己方（观战一律按对方算） */
  function locateUnit(uid) {
    const v = S.view;
    if (!v) return null;
    const groups = [
      [v.me ? v.me.field : null, true],
      [v.foe ? v.foe.field : null, false],
      [v.me ? v.me.devices : null, true],
      [v.foe ? v.foe.devices : null, false]
    ];
    for (let i = 0; i < groups.length; i++) {
      const list = groups[i][0] || [];
      const u = list.find((x) => x && x.uid === uid);
      if (u) return { u: u, own: !v.spectator && groups[i][1] };
    }
    return null;
  }

  /* 点击单位卡时展示它的详情（手机上卡片太小，文字看不全） */
  function unitInfo(u) {
    openUnitInfo(u);
  }

  /* 现在为什么不能发动固有（能发动就返回空串；只做提示，真正判定在服务器） */
  function inherentBlock(u) {
    const v = S.view;
    if (!v || v.phase !== 'play') return '对局还没开始';
    if (!v.yourTurn) return '现在不是你的回合';
    const d = def(u.cardId);
    if (!(d.kw && d.kw.inherent)) return '这个单位没有固有';
    if (u.inherentUsed) return '本回合已经发动过固有';
    if (u.stunned) return '眩晕中';
    const req = d.activateReq;
    if (req === 'otherAlly' && !v.me.field.some((x) => x && x.uid !== u.uid)) return '需要己方场上另有 1 张单位';
    if (req === 'handDevice' && !(v.me.hand || []).some((h) => (def(h.cid).kw || {}).device)) return '手牌里没有装置可以除外';
    if (req === 'handCard' && !(v.me.hand || []).length) return '手牌里没有牌可以加入墓地';
    if (req === 'discardCard' && !(v.me.discard || []).length) return '弃牌区没有牌可以除外';
    const cost = d.inherentCost || 0;
    if (v.me.ap < cost) return '行动点不够（需要 ' + cost + '）';
    return '';
  }

  /* 现在为什么不能特殊升变（能升变就返回空串；只做提示，真正判定在服务器） */
  function specialUpgradeBlock(u, d) {
    const v = S.view;
    if (!v || v.phase !== 'play') return '对局还没开始';
    if (!v.yourTurn) return '现在不是你的回合';
    const su = d && d.specialUpgrade;
    if (!su) return '这个单位没有特殊升变';
    if (u.stunned) return '眩晕中';
    if ((u.pressure || 0) >= 2) return '遏制 2 层，无法升变';
    if (u.noUpgrade) return '本回合无法参与升变';
    const lvName = ROMAN[su.level] || su.level;
    const hasTarget = (v.me.hand || []).some((h) => {
      const hd = def(h.cid);
      return hd.type === 'unit' && hd.level === su.level;
    });
    if (!hasTarget) return '手牌里没有 ' + lvName + ' 级单位牌';
    const cost = (su.cost || 0) + Math.max(0, u.pressure || 0);
    if (v.me.ap < cost) return '行动点不够（需要 ' + cost + '）';
    return '';
  }

  /* 打开单位详情：先关掉遮罩弹层（信息栏与弹层互斥），再按最新 view 重画信息栏 */
  function openUnitInfo(u) {
    if (!u) return;
    closeOverlay();
    S.float = { uid: u.uid };
    renderInfoRail();
  }

  /* 信息栏总入口：右栏候选 > 主动点击的单位详情 > 当前选中手牌 / 攻击中单位 / 查看手牌 > 留空 */
  function renderInfoRail() {
    const box = infoRail();
    if (!box) return;
    if (railPickActive()) { renderPickRail(box); return; }
    if (S.float) {
      const v = S.view;
      const loc = locateUnit(S.float.uid);
      if (v && v.phase !== 'over' && loc) { renderUnitDetail(box, loc); return; }
      S.float = null;
    }
    if (renderCardDetail()) return;
    box.innerHTML = '';
  }

  /* 单位 / 装置详情（原悬浮窗内容、条件与文案原样迁入信息栏） */
  function renderUnitDetail(box, loc) {
    const v = S.view;
    const u = loc.u;
    const own = loc.own;
    const d = def(u.cardId);
    const isDevice = !!(d.kw && d.kw.device);

    box.innerHTML = '';
    box.appendChild(E('h2', 'uf-title', d.name + ' ' + (ROMAN[u.level] || '')));
    const wrap = E('div', 'unit-info');
    const pv = E('div', 'cd-preview');
    pv.appendChild(buildCard(d, u, {}));
    const info = E('div', 'ui-body');
    info.appendChild(E('div', 'ui-stats', '攻击 ' + u.atk + '　血量 ' + u.hp + ' / ' + u.hpMax + '　耐久 ' + u.dur));
    if (u.dmg) info.appendChild(E('div', 'ui-line', '已累计受到 ' + u.dmg + ' 点伤害'));
    const tags = [];
    if (u.kw && u.kw.swift) tags.push('迅速');
    if (u.kw && u.kw.flash) tags.push('闪击');
    if (u.kw && u.kw.stealth) tags.push('隐匿');
    if (u.kw && u.kw.defense) tags.push('防御 ' + u.kw.defense);
    if (u.kw && u.kw.counter) tags.push('反击 ' + u.kw.counter);
    if (u.stunned) tags.push('眩晕中');
    if (u.suppress) tags.push('压制 ' + u.suppress + ' 层');
    if (u.sick) tags.push('部署当回合');
    if (!isDevice && (u.attacksLeft || 0) <= 0) tags.push('已行动');
    if (!isDevice && u.maxAttacks > 1) tags.push('可攻击 ' + u.maxAttacks + ' 次');
    if (u.dur < (d.dur == null ? S.cfg.defaultDurability : d.dur)) tags.push('耐久已损耗');
    const eqNames = Array.isArray(u.equips) ? u.equips.map((e) => e && e.name).filter(Boolean) : [];
    if (eqNames.length) tags.push('装备：' + eqNames.join('、'));
    else if (u.equipCount) tags.push('装备 ' + u.equipCount + ' 件');
    if (u.inherentUsed) tags.push('本回合已发动固有');
    info.appendChild(E('div', 'ui-tags', tags.length ? tags.join(' · ') : '没有额外状态'));
    // 非装置不再显示“本回合不能攻击：…”原因提示；装置保留自身规则说明
    if (own && isDevice) info.appendChild(E('div', 'ui-note', '装置：不占部署槽、不能攻击、每回合掉 1 耐久。'));
    const attacking = !isDevice && own && S.sel && S.sel.type === 'attack' && S.sel.uid === u.uid;
    if (attacking) {
      const canHitFace = !v.foe.field.some(Boolean) && (!u.sick || !!(u.kw && u.kw.flash));
      info.appendChild(E('div', 'ui-line uf-attacking', canHitFace
        ? '正在选目标：点一个敌方单位，或点对手信息栏打脸。'
        : '正在选目标：点一个敌方单位（' + (u.sick && !(u.kw && u.kw.flash) ? '部署当回合不能攻击玩家' : '敌方场上有单位，不能攻击玩家') + '）。'));
    }
    if (d.text) info.appendChild(E('div', 'ui-text', d.text));
    wrap.appendChild(pv);
    wrap.appendChild(info);
    box.appendChild(wrap);

    const inPlay = !!v.yourTurn && v.phase === 'play';
    const row = E('div', 'row uf-actions');
    if (isDevice && own && d.kw.attach && inPlay) {
      const b = E('button', 'btn primary small', '装备到己方单位');
      b.onclick = (ev) => {
        ev.stopPropagation();
        closeUnitInfo();
        S.sel = { type: 'attachDev', uid: u.uid };
        S.cmd = null;
        renderTable();
        toast('点一个己方场上单位，把这台装置装备上去');
      };
      row.appendChild(b);
    }
    if (!isDevice && own && d.kw && d.kw.equip && inPlay) {
      const minLv = d.kw.equipMinLevel || 2;
      const anySide = !!d.kw.equipAnySide;
      const hosts = anySide
        ? v.me.field.concat(v.me.devices || [], v.foe.field, v.foe.devices || [])
        : v.me.field;
      const hasHost = hosts.some((x) => x && x.uid !== u.uid && x.level >= minLv);
      const label = anySide ? '装备到场上单位' : '装备到己方单位';
      const b = E('button', 'btn primary small', hasHost ? label : (label + '（需 ' + minLv + ' 级单位）'));
      b.title = hasHost
        ? (anySide ? '选择场上另一个 ' + minLv + ' 级及以上的单位（含敌方与装置）作为宿主' : '选择场上另一个 ' + minLv + ' 级及以上的己方单位作为宿主')
        : '场上没有另一个 ' + minLv + ' 级及以上的单位';
      b.disabled = !hasHost;
      b.onclick = (ev) => {
        ev.stopPropagation();
        if (!hasHost) { toast('需要场上另有 ' + minLv + ' 级及以上的单位才能装备', true); return; }
        closeUnitInfo();
        clearSel();
        S.sel = { type: 'equipUnit', uid: u.uid };
        renderTable();
        toast(anySide
          ? '点一个 ' + minLv + ' 级及以上的场上单位（含敌方与装置），把【' + d.name + '】装备上去'
          : '点一个 ' + minLv + ' 级及以上的己方单位，把【' + d.name + '】装备上去');
      };
      row.appendChild(b);
    }
    if (!isDevice && own && d.specialUpgrade && inPlay) {
      const su = d.specialUpgrade;
      const cost = (su.cost || 0) + Math.max(0, u.pressure || 0);
      const lvName = ROMAN[su.level] || su.level;
      const spWhy = specialUpgradeBlock(u, d);
      const b = E('button', 'btn primary small', '升变为' + lvName + '（' + cost + ' 行动点）');
      b.title = spWhy || '选择手牌中的 ' + lvName + ' 级单位牌，把【' + d.name + '】升变上去';
      b.disabled = !!spWhy;
      b.onclick = (ev) => {
        ev.stopPropagation();
        if (spWhy) { toast(spWhy, true); return; }
        closeUnitInfo();
        clearSel();
        S.sel = { type: 'specialUpgrade', uid: u.uid };
        renderTable();
        toast('点一张手牌中的 ' + lvName + ' 级单位完成升变；Esc / 右键取消');
      };
      row.appendChild(b);
    }
    if (!isDevice && own && d.kw && d.kw.inherent && inPlay) {
      const cost = d.inherentCost || 0;
      const inhWhy = inherentBlock(u);
      const b = E('button', 'btn primary small',
        u.inherentUsed ? '本回合已发动固有' : (cost ? '发动固有（' + cost + ' 行动点）' : '发动固有'));
      b.title = inhWhy || '手动发动这个单位的固有（每回合 1 次）';
      b.disabled = !!inhWhy;
      b.onclick = (ev) => {
        ev.stopPropagation();
        if (inhWhy) { toast(inhWhy, true); return; }
        closeUnitInfo();
        clearSel();
        send({ t: 'action', action: { type: 'inherent', uid: u.uid } });
      };
      row.appendChild(b);
    }
    if (!isDevice && own && !attacking && inPlay && canAttackNow(u)) {
      const b = E('button', 'btn primary small', '用这个单位攻击');
      b.onclick = (ev) => {
        ev.stopPropagation();
        closeUnitInfo();
        S.sel = { type: 'attack', uid: u.uid };
        S.cmd = null;
        S.mats = [];
        renderTable();
      };
      row.appendChild(b);
    }
    const close = E('button', 'btn small', '关闭');
    close.onclick = (ev) => {
      ev.stopPropagation();
      closeUnitInfo();
      renderTable();
    };
    row.appendChild(close);
    box.appendChild(row);
  }

  Object.assign(SB, { infoOpen, closeUnitInfo, locateUnit, unitInfo, inherentBlock, specialUpgradeBlock, openUnitInfo, renderInfoRail });
})(window.SB = window.SB || {});
