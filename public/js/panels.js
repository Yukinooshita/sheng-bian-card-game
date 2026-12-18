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

  /* ---------------- 需要玩家自己选：弃牌 / 扣己方血 ---------------- */

  function pendingList() {
    const v = S.view;
    if (!v || v.spectator || !v.me || !Array.isArray(v.me.pending)) return [];
    return v.me.pending;
  }

  function renderPick() {
    const wrap = $('pickPanel');
    if (!wrap) return;
    if (!S.view || S.view.spectator) { wrap.classList.add('hidden'); return; }
    const list = pendingList();
    if (!list.length) { wrap.classList.add('hidden'); S.pickSel.clear(); S.pickOrder = []; S.pickKey = ''; return; }
    const item = list[0];
    const key = item.kind + '|' + (item.n || '') + '|' + (item.value || '') + '|' + (item.reason || '') + '|' + S.view.me.hand.length + '|' + S.view.turn;
    if (key !== S.pickKey) { S.pickKey = key; S.pickSel.clear(); S.pickOrder = []; }

    wrap.classList.remove('hidden');
    const titles = { discard: '选择要弃掉的牌', allyDamage: '选择承受伤害的单位', suppress: '选择要压制的敌方单位' };
    $('pickTitle').textContent = titles[item.kind] || '选择';
    $('pickRule').textContent =
      item.kind === 'discard'
        ? '规则：弃牌由你自己挑' + (S.view.yourTurn ? '' : '（对手的效果，轮到你也能先选）')
        : item.kind === 'suppress'
          ? '规则：只排除不可压制的单位；也可以跳过本次压制'
          : '规则：这 ' + (item.value || 0) + ' 点伤害落在你选的单位上';
    const body = $('pickBody');
    body.innerHTML = '';

    if (item.kind === 'discard') {
      const hand = S.view.me.hand || [];
      $('pickTip').textContent = (item.reason || '弃牌') + ' · 已选 ' + S.pickSel.size + '/' + item.n;
      hand.forEach((hc, i) => {
        const cd = def(hc.cid);
        const pill = E('button', 'pick-pill' + (S.pickSel.has(i) ? ' on' : ''));
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level || 1] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        if (cd.type === 'command') pill.appendChild(E('span', 'pp-cost', '费 ' + (cd.cost || 0)));
        else pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          togglePickCard(i, item);
        };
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

    // 选择压制的敌方单位（虹夏）：点敌方单位，或跳过本次压制
    if (item.kind === 'suppress') {
      $('pickTip').textContent = item.reason || '选择要压制的敌方单位';
      const foes = (S.view.foe.field || []).filter((u) => u && !(u.kw && u.kw.unsuppressible));
      foes.forEach((u) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + (u.suppress ? ' · 压制 ' + u.suppress : '')));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'suppressPick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      if (!foes.length) $('pickTip').textContent = '没有可以压制的敌方单位。';
      const skipBtn = E('button', 'btn ghost small pick-confirm', '跳过效果');
      skipBtn.title = '不压制任何单位，结束本次选择';
      skipBtn.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'suppressPick', skip: true } });
      };
      body.appendChild(skipBtn);
      return;
    }

    // 扣己方血：点一个自己的单位
    $('pickTip').textContent = (item.reason || '') + '（' + item.value + ' 伤害）';
    const field = (S.view.me.field || []).filter(Boolean);
    if (!field.length) {
      $('pickTip').textContent = '没有可以承受伤害的单位，伤害落空。';
      return;
    }
    field.forEach((u) => {
      const pill = E('button', 'pick-pill targetable');
      pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
      pill.appendChild(E('span', 'pp-name', u.name));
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
      return '指令目标：点一个' + (S.cmd && S.cmd.kind === 'enemyUnit' ? '敌方单位' : (S.cmd && S.cmd.kind === 'unit' ? '场上单位' : '己方单位')) + '。';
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
      const cost = cd.cost || 0;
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
      (ok ? '，可以升变' + (upCost ? '（消耗 ' + upCost + ' 行动点）' : '（不消耗行动点）') + '。' : '。');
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
      bits.push('指令', '费用 ' + (src.cd.cost == null ? 0 : src.cd.cost));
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


  Object.assign(SB, { pendingList, renderPick, kwDescOf, detailSource, detailAction, renderCardDetail });
})(window.SB = window.SB || {});
