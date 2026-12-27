'use strict';
/** 装置区渲染（装备宿主 / 指令目标 / 详情入口） */
(function (SB) {
  const { $, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, toast, def, buildCard } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const unitDef = function () { return SB.unitDef.apply(this, arguments); };
  const openUnitInfo = function () { return SB.openUnitInfo.apply(this, arguments); };
  const pendingList = function () { return SB.pendingList.apply(this, arguments); };
  const isFieldPick = function () { return SB.isFieldPick.apply(this, arguments); };
  const fieldPickCand = function () { return SB.fieldPickCand.apply(this, arguments); };
  const fieldPickSend = function () { return SB.fieldPickSend.apply(this, arguments); };
  const cmdCard = function () { return SB.cmdCard.apply(this, arguments); };
  const cmdTargetBlock = function () { return SB.cmdTargetBlock.apply(this, arguments); };
  const onMyUnit = function () { return SB.onMyUnit.apply(this, arguments); };
  const onFoeUnit = function () { return SB.onFoeUnit.apply(this, arguments); };

  /* 装置区：不占部署槽，单独一行小卡；点开看详情/装备/指令目标 */
  function renderDevices(side) {
    const v = S.view;
    const isMe = side === 'me';
    const list = (isMe ? v.me.devices : v.foe.devices) || [];
    const wrap = $(isMe ? 'myDevices' : 'foeDevices');
    wrap.innerHTML = '';
    wrap.classList.toggle('hidden', !list.length);
    if (!list.length) return;
    wrap.appendChild(E('span', 'dev-label', isMe ? '装置' : '对方装置'));

    const equipMode = !!(S.sel && S.sel.type === 'equipUnit' && v.yourTurn && v.phase === 'play');
    const equipSrc = equipMode ? v.me.field.find((x) => x && x.uid === S.sel.uid) : null;
    const equipKw = equipSrc ? (def(equipSrc.cardId).kw || {}) : {};
    const equipAnySide = !!(equipSrc && equipKw.equipAnySide);
    const equipMin = equipKw.equipMinLevel || 2;
    const cmdActive = !!S.cmd;
    const cmdDef = cmdActive ? cmdCard() : null;
    const cmdEnemy = !!(S.cmd && S.cmd.kind === 'enemyUnit');
    const cmdAlly = !!(S.cmd && S.cmd.kind === 'allyUnit');
    const cmdAny = !!(S.cmd && S.cmd.kind === 'unit');
    const cmdWantsFoe = cmdEnemy || cmdAny;
    const cmdWantsAlly = cmdAlly || cmdAny;
    // 隐匿可见性按整方场上（含装置）算：对方还有非隐匿单位时，隐匿装置不可被选中
    // 槽位数组里可能有空槽（null），先滤掉再按 uid 比对
    const sideList = (isMe ? v.me.field : v.foe.field).concat(list).filter(Boolean);
    const pend0 = pendingList()[0];
    const devFieldPick = !!(pend0 && isFieldPick(pend0));

    list.forEach((u) => {
      const card = buildCard(unitDef(u), u, {});
      card.classList.add('dev-card');
      card.dataset.uid = u.uid;
      card.appendChild(E('span', 'dev-dur', '耐 ' + u.dur));

      if (devFieldPick) {
        // 场上直选：合法目标橙色高亮可点，其余变暗并 toast 原因
        const pc = fieldPickCand(pend0, u, isMe);
        if (pc.ok) {
          card.classList.add('targetable');
          card.onclick = (ev) => { ev.stopPropagation(); fieldPickSend(pend0, u.uid); };
        } else {
          card.classList.add('dim');
          card.onclick = (ev) => { ev.stopPropagation(); toast(pc.why || '先完成上面的选择', true); };
        }
      } else if (equipMode && equipAnySide) {
        const canHost = !!equipSrc && u.level >= equipMin && u.uid !== equipSrc.uid;
        if (canHost) card.classList.add('targetable');
        else card.classList.add('dim');
        card.onclick = (ev) => {
          ev.stopPropagation();
          if (!canHost) { toast('这个装置等级不够，装备需要 ' + equipMin + ' 级及以上', true); return; }
          if (isMe) onMyUnit(u.uid); else onFoeUnit(u.uid);
        };
      } else if (cmdActive && cmdDef && cmdDef.deviceTargets) {
        const wantSide = isMe ? cmdWantsAlly : cmdWantsFoe;
        const hidden = !isMe && u.kw && u.kw.stealth &&
          sideList.some((x) => x.uid !== u.uid && !(x.kw && x.kw.stealth));
        if (!wantSide) {
          card.classList.add('dim');
          card.onclick = (ev) => { ev.stopPropagation(); toast(isMe ? '这个指令需要选择敌方单位' : '这个指令需要选择己方单位', true); };
        } else if (hidden) {
          card.classList.add('dim');
          card.onclick = (ev) => { ev.stopPropagation(); toast('该单位处于隐匿状态，无法被选中', true); };
        } else {
          const why = cmdTargetBlock(cmdDef, u, isMe);
          if (why) {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast(why, true); };
          } else {
            card.classList.add('targetable');
            card.onclick = (ev) => {
              ev.stopPropagation();
              if (isMe) onMyUnit(u.uid); else onFoeUnit(u.uid);
            };
          }
        }
      } else {
        card.onclick = (ev) => {
          ev.stopPropagation();
          if (pendingList().length) { toast('先完成上面的选择', true); return; }
          openUnitInfo(u);
        };
      }
      wrap.appendChild(card);
    });
  }

  Object.assign(SB, { renderDevices });
})(window.SB = window.SB || {});
