#!/usr/bin/env node
/* ============================================================
   tools/check.js —— 项目自检，零依赖，只用 node 内置模块
   ------------------------------------------------------------
   用法：
     node tools/check.js                  # 扫描 git 跟踪的文件（没有 git 时退化为遍历目录）
     node tools/check.js --staged         # 额外检查暂存区：有没有把不该提交的东西带上
     node tools/check.js <目录>           # 扫描指定目录（用于检查构建产物）

   检查项：
     编码    UTF-8 无 BOM、LF 换行、不是非法 UTF-8
     脚本    JS 能否被解析（不执行）
     页面    HTML 标签栈配平、重复 id、本地引用是否存在、charset/lang
     样式    CSS 大括号配平、url() 本地引用是否存在
     密钥    带密码的连接串、硬编码凭据、私钥、云厂商与代码托管令牌
     仓库    git 里有没有 runtime/、node_modules/、dist/、日志、Office 文件

   退出码：0 全过，1 有问题。输出格式 路径:行: 代码: 说明
   ============================================================ */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const DEFAULT_ROOT = path.resolve(__dirname, "..");
const ARGS = process.argv.slice(2);
const STAGED = ARGS.includes("--staged");
const ARG_ROOT = ARGS.find((a) => !a.startsWith("-"));
const ROOT = ARG_ROOT ? path.resolve(ARG_ROOT) : DEFAULT_ROOT;

const SKIP_DIRS = new Set([
  ".git", "node_modules", "_local", "runtime", "dist", "dist-html",
  ".vscode", ".idea", ".trae-html-share-packages", ".screenshots", "preview", "edge_profile"
]);
const TEXT_EXT = new Set([".html", ".htm", ".js", ".css", ".json", ".md", ".yml", ".yaml", ".toml", ".txt"]);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "param"]);

const problems = [];

function bad(file, line, code, msg) {
  problems.push({ file: path.relative(ROOT, file).replace(/\\/g, "/"), line, code, msg });
}

function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 32 * 1024 * 1024
    });
  } catch {
    return null;
  }
}

function walk(dir, out) {
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    if (name.isDirectory()) {
      if (SKIP_DIRS.has(name.name) || name.name.startsWith(".")) continue;
      walk(path.join(dir, name.name), out);
    } else if (TEXT_EXT.has(path.extname(name.name).toLowerCase())) {
      out.push(path.join(dir, name.name));
    }
  }
  return out;
}

/* 优先用 git 的跟踪清单：本机未跟踪的草稿（临时 txt、截图）不该让自检变红 */
function collectFiles() {
  const listed = git(["-c", "core.quotepath=false", "ls-files", "-z"]);
  if (listed === null) {
    console.log("（没有 git 或不在仓库内，改为遍历目录）");
    return walk(ROOT, []).sort();
  }
  const files = listed.split("\0").filter(Boolean);
  return files
    .map((rel) => path.join(ROOT, rel))
    .filter((abs) => TEXT_EXT.has(path.extname(abs).toLowerCase()))
    .filter((abs) => fs.existsSync(abs) && fs.statSync(abs).isFile())
    .sort();
}

/* ---------- 编码 ---------- */
function checkEncoding(file, buf) {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) bad(file, 1, "encoding", "文件带 UTF-8 BOM");
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    bad(file, 1, "encoding", "不是合法的 UTF-8");
    return null;
  }
  const crlf = text.indexOf("\r\n");
  if (crlf >= 0) bad(file, text.slice(0, crlf).split("\n").length, "encoding", "有 CRLF 换行，项目要求 LF");
  else if (text.indexOf("\r") >= 0) bad(file, text.slice(0, text.indexOf("\r")).split("\n").length, "encoding", "有单独的 CR 字符");
  return text;
}

/* ---------- JS ---------- */
function checkJs(file, text) {
  const code = text.replace(/^#![^\n]*\n/, "");
  try {
    new Function(code);
  } catch (e) {
    const m = /^(\d+)/.exec(e.message);
    bad(file, m ? Number(m[1]) : 1, "js", "语法错误：" + e.message.replace(/\s*\(.*?\)\s*$/, ""));
  }
}

/* ---------- HTML ---------- */
function checkHtml(file, text) {
  const stripped = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "<$1></$1>");

  if (!/<meta[^>]+charset\s*=\s*["']?utf-8/i.test(stripped)) bad(file, 1, "html", "缺少 <meta charset=\"utf-8\">");
  if (!/<html[^>]*\slang\s*=/i.test(stripped)) bad(file, 1, "html", "<html> 缺少 lang 属性");

  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let m;
  while ((m = tagRe.exec(stripped))) {
    const [, close, rawName, , selfClose] = m;
    const name = rawName.toLowerCase();
    if (VOID.has(name) || selfClose) continue;
    const line = stripped.slice(0, m.index).split("\n").length;
    if (!close) {
      stack.push({ name, line });
    } else {
      const top = stack.pop();
      if (!top) bad(file, line, "html", `多余的结束标签 </${name}>`);
      else if (top.name !== name) bad(file, line, "html", `标签未配平：<${top.name}>（第 ${top.line} 行）被 </${name}> 关闭`);
    }
  }
  for (const rest of stack) bad(file, rest.line, "html", `标签未闭合 <${rest.name}>`);

  const ids = new Map();
  const idRe = /\sid\s*=\s*"([^"]+)"/g;
  while ((m = idRe.exec(stripped))) {
    const line = stripped.slice(0, m.index).split("\n").length;
    if (ids.has(m[1])) bad(file, line, "html", `重复 id "${m[1]}"，首次出现于第 ${ids.get(m[1])} 行`);
    else ids.set(m[1], line);
  }

  checkLocalRefs(file, stripped, /\s(?:href|src)\s*=\s*"([^"]+)"/g);
}

/* ---------- CSS ---------- */
function checkCss(file, text) {
  let depth = 0;
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === "{") depth++;
    else if (clean[i] === "}") {
      depth--;
      if (depth < 0) {
        bad(file, clean.slice(0, i).split("\n").length, "css", "多余的 }");
        depth = 0;
      }
    }
  }
  if (depth > 0) bad(file, clean.split("\n").length, "css", `有 ${depth} 个 { 未闭合`);
  checkLocalRefs(file, clean, /url\(\s*["']?([^"')]+)["']?\s*\)/g);
}

/* ---------- 本地引用 ---------- */
function checkLocalRefs(file, text, re) {
  let m;
  while ((m = re.exec(text))) {
    const ref = m[1].trim();
    if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) continue;
    const line = text.slice(0, m.index).split("\n").length;
    let target = ref.split("#")[0].split("?")[0];
    try { target = decodeURIComponent(target); } catch { /* 保持原样 */ }
    if (!target) continue;
    const abs = target.startsWith("/") ? path.join(ROOT, target.slice(1)) : path.resolve(path.dirname(file), target);
    const ok = fs.existsSync(abs) || (target.endsWith("/") && fs.existsSync(path.join(abs, "index.html")));
    if (!ok) bad(file, line, "ref", `引用的本地文件不存在：${ref}`);
  }
}

/* ---------- 密钥 ---------- */
const SECRET_RULES = [
  [/sb_secret_[A-Za-z0-9_-]{8,}/, "出现 secret key"],
  [/postgres(?:ql)?:\/\/[^\s"'@/]+:[^\s"'@/]+@/, "出现带密码的数据库连接串"],
  [/(?:^|[^A-Za-z])(?:api[_-]?key|secret[_-]?key|password|passwd)\s*[:=]\s*["'][^"'\s]{8,}["']/i, "疑似硬编码凭据"],
  [/-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/, "出现私钥"],
  [/\bAKIA[0-9A-Z]{16}\b/, "出现 AWS access key"],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, "出现 GitHub 令牌"],
  [/\bglpat-[A-Za-z0-9_-]{20,}\b/, "出现 GitLab 令牌"]
];

function checkSecrets(file, text) {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    for (const [re, msg] of SECRET_RULES) {
      if (re.test(lines[i])) bad(file, i + 1, "secret", msg);
    }
  }
}

/* ---------- 仓库卫生 / 暂存区 ---------- */
function checkGit() {
  const tracked = git(["-c", "core.quotepath=false", "ls-files"]);
  if (tracked === null) {
    console.log("--- 仓库卫生：没有 git，跳过 ---");
    return;
  }
  let badCount = 0;
  for (const p of tracked.split(/\r?\n/).filter(Boolean)) {
    if (/^(?:runtime|node_modules|dist|_local)\//.test(p)
      || /^test\/edge_profile/.test(p)
      || /^(?:test\/.*\.png|.*\.log|.*\.docx|.*\.xlsx)$/i.test(p)) {
      console.log("  tracked but must stay ignored: " + p);
      badCount++;
    }
  }
  console.log(badCount ? "--- 仓库卫生：脏 ---" : "仓库卫生：ok");
  if (badCount) problems.push({ file: "git", line: 0, code: "repo", msg: badCount + " 个文件不该入库" });

  if (!STAGED) return;
  const staged = git(["-c", "core.quotepath=false", "diff", "--cached", "--name-only"]);
  if (staged === null) return;
  let stagedBad = 0;
  for (const p of staged.split(/\r?\n/).filter(Boolean)) {
    if (/^(?:runtime|node_modules|dist|_local)\//.test(p)
      || /^test\/edge_profile/.test(p)
      || /\.(?:log|docx|xlsx|png)$/i.test(p)) {
      console.log("  staged but must not be committed: " + p);
      stagedBad++;
    }
  }
  console.log(stagedBad ? "--- 暂存区：脏 ---" : "暂存区：ok");
  if (stagedBad) problems.push({ file: "git", line: 0, code: "repo", msg: stagedBad + " 个文件不该提交" });
}

/* ---------- 主流程 ---------- */
const files = collectFiles();
const SELF = path.join(ROOT, "tools", "check.js");
let js = 0, html = 0, css = 0;

for (const file of files) {
  const text = checkEncoding(file, fs.readFileSync(file));
  if (text === null) continue;
  const ext = path.extname(file).toLowerCase();
  if (ext === ".js") { js++; checkJs(file, text); }
  else if (ext === ".html" || ext === ".htm") { html++; checkHtml(file, text); }
  else if (ext === ".css") { css++; checkCss(file, text); }
  if (path.resolve(file) !== SELF) checkSecrets(file, text);
}

console.log(`扫描 ${files.length} 个文件：${js} 个 JS、${html} 个 HTML、${css} 个 CSS`);

checkGit();

if (problems.length === 0) {
  console.log("全部通过");
  process.exit(0);
}

problems.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
for (const p of problems) console.log(`  ${p.file}:${p.line}: ${p.code}: ${p.msg}`);
console.log(`共 ${problems.length} 个问题`);
process.exit(1);
