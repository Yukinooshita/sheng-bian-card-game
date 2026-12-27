'use strict';
/** 卡牌详情条（选中 / 查看牌的说明面板） */
(function (SB) {
  const { $, ROMAN, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, def, playerKws, buildCard } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };
  const unitDef = function () { return SB.unitDef.apply(this, arguments); };
  const soleOnField = function () { return SB.soleOnField.apply(this, arguments); };
  const allyLevelOnField = function () { return SB.allyLevelOnField.apply(this, arguments); };
  const clearSel = function () { return SB.clearSel.apply(this, arguments); };
  const selectedMats = function () { return SB.selectedMats.apply(this, arguments); };
  const matchRecipe = function () { return SB.matchRecipe.apply(this, arguments); };
  const deployCost = function () { return SB.deployCost.apply(this, arguments); };
  const commandCost = function () { return SB.commandCost.apply(this, arguments); };
  const pendingList = function () { return SB.pendingList.apply(this, arguments); };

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
    if (cd.kw && cd.kw.directDeployIfNotSoleHighest && allyLevelOnField(cd.level || 1)) {
      const cost = deployCost(cd);
      return v.me.ap < cost
        ? ('可直接部署，但行动点不够（需要 ' + cost + '，现在 ' + v.me.ap + '）。')
        : ('不具有唯一最高等级：可直接部署（消耗 ' + cost + ' 行动点，仅直出入场抽 1 张），点一个空部署槽；也可以拿 Ⅰ 级单位升变。');
    }
    const recs = (S.cfg.upgradeRecipes || {})[cd.level] || [];
    const recTxt = recs.map((r) => Object.keys(r).map((lv) => ROMAN[Number(lv)] + '×' + r[lv]).join('+')).join(' 或 ');
    const ok = matchRecipe(cd.level, selectedMats());
    const upCost = S.cfg.upgradeCost || 0;
    return '升变需要 ' + (recTxt || '未配置配方') +
      '；已选材料：' + (selectedMats().map((u) => ROMAN[u.level]).join('+') || '无') +
      (ok ? '，可以升变' + (upCost ? '（消耗 ' + upCost + ' 行动点）' : '（不消耗行动点）') + '：点一个空部署槽（材料腾出的槽也可选）完成。' : '。');
  }

  /* 把卡牌详情画进右栏信息栏 #infoRail；返回是否渲染了内容（false = 让出信息栏） */
  function renderCardDetail() {
    const box = $('infoRail');
    if (!box) return false;
    const raw = detailSource();
    const key = raw ? (raw.cd.id + '|' + (raw.unit ? raw.unit.uid : '') + '|' + raw.mode) : '';
    if (key !== S.detailKey) { S.detailKey = key; S.detailOff = false; }
    const src = S.detailOff ? null : raw;
    if (!src) {
      box.innerHTML = '';
      return false;
    }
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
    return true;
  }

  Object.assign(SB, { kwDescOf, detailSource, detailAction, renderCardDetail });
})(window.SB = window.SB || {});
