'use strict';
/**
 * 架构守卫：防止「卡面写了 op 但没人实现」和「逻辑又堆回一个大文件」。
 * 用法： node test/arch.js
 */
const fs = require('fs');
const path = require('path');
const DB = require('../engine/cards');
const WIRING = require('../engine/effects_extra');

const ROOT = path.join(__dirname, '..');
let pass = 0;
const fails = [];
function ok(cond, msg) {
  if (cond) pass++;
  else fails.push(msg);
}

/* ---------- 1. 收集注册表里的 op ---------- */
const opsDir = path.join(ROOT, 'engine', 'ops');
const opsFiles = fs.readdirSync(opsDir).filter((f) => f.endsWith('.js'));
const registered = new Set();
opsFiles.forEach((f) => {
  const text = fs.readFileSync(path.join(opsDir, f), 'utf8');
  const re = /^\s{4}case '([^']+)':/gm;
  let m;
  while ((m = re.exec(text))) registered.add(m[1]);
});

ok(opsFiles.length >= 10, `ops 模块数量过少（${opsFiles.length}），可能有人又把效果堆回一个文件`);
ok(registered.size >= 120, `注册的 op 只有 ${registered.size} 个，明显少于预期（137）`);

/* ---------- 2. 收集卡面里用到 op ---------- */
const used = new Map(); // op -> 第一处出现的位置
function walk(node, where, depth) {
  if (!node || typeof node !== 'object' || depth > 12) return;
  if (Array.isArray(node)) {
    node.forEach((v) => walk(v, where, depth + 1));
    return;
  }
  if (typeof node.op === 'string') {
    if (!used.has(node.op)) used.set(node.op, where);
  }
  Object.keys(node).forEach((k) => walk(node[k], where, depth + 1));
}

Object.keys(DB.cards).forEach((cid) => walk(DB.cards[cid], cid, 0));
Object.keys(WIRING.units || {}).forEach((cid) => walk(WIRING.units[cid], 'wiring:' + cid, 0));
Object.keys(WIRING.deckParts || {}).forEach(() => {});
Object.keys(WIRING).forEach((k) => {
  if (k === 'units') return;
  walk(WIRING[k], 'wiring:' + k, 0);
});

const missing = [...used.keys()].filter((op) => !registered.has(op));
ok(missing.length === 0, `这些 op 写了但没有实现：${missing.join('、')}`);

/* ---------- 3. 文件行数上限 ---------- */
const LIMITS = {
  'engine/engine.js': 120,
  'engine/shared.js': 120,
  'engine/effects_extra.js': 150,
  'engine/rng.js': 140,
  'engine/record.js': 140,
  'engine/game/record.js': 120
};
function lines(p) {
  return fs.readFileSync(p, 'utf8').split(/\r?\n/).length;
}
Object.keys(LIMITS).forEach((rel) => {
  const n = lines(path.join(ROOT, rel));
  ok(n <= LIMITS[rel], `${rel} 有 ${n} 行，超过约定上限 ${LIMITS[rel]} 行（逻辑别堆回装配层）`);
});
// 一文件一件事：结算模块和效果模块 400 行，卡组接线（纯数据）200 行
const DIR_LIMITS = { 'engine/game': 400, 'engine/ops': 400, 'engine/wiring': 200 };
Object.keys(DIR_LIMITS).forEach((dir) => {
  const abs = path.join(ROOT, dir);
  fs.readdirSync(abs)
    .filter((f) => f.endsWith('.js'))
    .forEach((f) => {
      const n = lines(path.join(abs, f));
      ok(n <= DIR_LIMITS[dir], `${dir}/${f} 有 ${n} 行，超过 ${DIR_LIMITS[dir]} 行，请按职责再拆一层`);
    });
});

/* ---------- 3.5 接线层：每个卡组一个文件，不许再合回一个巨型对象 ---------- */
const wiringDir = path.join(ROOT, 'engine', 'wiring');
const wiringFiles = fs.readdirSync(wiringDir).filter((f) => f.endsWith('.js'));
ok(wiringFiles.length >= 19, `engine/wiring 只有 ${wiringFiles.length} 个文件，接线表可能又被合并了`);

/* ---------- 4. 分层约定：game/* 不许直接操作别的玩家的内部数组 ---------- */
const allowed = new Set(['engine/game/core.js', 'engine/game/state.js', 'engine/game/view.js']);
['engine/game'].forEach((dir) => {
  fs.readdirSync(path.join(ROOT, dir))
    .filter((f) => f.endsWith('.js'))
    .forEach((f) => {
      const rel = `${dir}/${f}`;
      if (allowed.has(rel)) return;
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      // 允许 this.me(pid).xxx 读状态，但禁止 app.js 风格的直接改结构
      ok(!/p\.field\.push\(null\)/.test(text) || rel === 'engine/game/deploy.js', `${rel} 出现了绕过 deploy 的槽位写法`);
    });
});

/* ---------- 3.7 随机只有一个入口：engine 里除 rng.js 外不许出现 Math.random ---------- */
function walkJs(dir) {
  const out = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
    const abs = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...walkJs(abs));
    else if (d.name.endsWith('.js')) out.push(abs);
  });
  return out;
}
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}
const rngOffenders = walkJs(path.join(ROOT, 'engine'))
  .filter((abs) => path.relative(ROOT, abs).replace(/\\/g, '/') !== 'engine/rng.js')
  .filter((abs) => /Math\.random/.test(stripComments(fs.readFileSync(abs, 'utf8'))))
  .map((abs) => path.relative(ROOT, abs).replace(/\\/g, '/'));
ok(rngOffenders.length === 0, `这些文件直接用了 Math.random（随机必须走 this.rng，否则对局无法复现）：${rngOffenders.join('、')}`);

/* ---------- 3.6 前端与测试模块行数上限（拆分后防止再堆回大文件） ---------- */
const FRONT_TEST_FILES = {
  'public/app.js': 350,
  'public/style.css': 400,
  'public/table.css': 400,
  'public/table-landscape.css': 400,
  'public/overlay.css': 400,
  'test/cdp_lib.js': 300,
  'test/harness.js': 150
};
Object.keys(FRONT_TEST_FILES).forEach((rel) => {
  const abs = path.join(ROOT, rel);
  ok(fs.existsSync(abs), `缺少拆分后的模块：${rel}`);
  if (!fs.existsSync(abs)) return;
  const n = lines(abs);
  ok(n <= FRONT_TEST_FILES[rel], `${rel} 有 ${n} 行，超过约定上限 ${FRONT_TEST_FILES[rel]} 行，请按职责再拆`);
});
const FRONT_TEST_DIRS = {
  'public/js': { limit: 500, min: 8 },
  'test/cdp': { limit: 500, min: 5 },
  'test/mechanics': { limit: 500, min: 4 },
  'test/rules_new': { limit: 500, min: 2 }
};
Object.keys(FRONT_TEST_DIRS).forEach((dir) => {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) {
    ok(false, `缺少拆分后的目录：${dir}`);
    return;
  }
  const files = fs.readdirSync(abs).filter((f) => f.endsWith('.js'));
  const conf = FRONT_TEST_DIRS[dir];
  ok(files.length >= conf.min, `${dir} 只有 ${files.length} 个模块，少于约定的 ${conf.min} 个`);
  files.forEach((f) => {
    const n = lines(path.join(abs, f));
    ok(n <= conf.limit, `${dir}/${f} 有 ${n} 行，超过 ${conf.limit} 行，请按职责再拆`);
  });
});

/* ---------- 输出 ---------- */
console.log(`注册 op ${registered.size} 个 / 卡面用到 ${used.size} 个；ops 模块 ${opsFiles.length} 个`);
if (fails.length) {
  fails.forEach((m) => console.log('  ✗ ' + m));
  console.log(`❌ 架构检查失败（${fails.length} 项）`);
  process.exit(1);
} else {
  console.log(`✅ 架构检查通过（${pass} 项）`);
}