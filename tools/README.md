# tools/ —— 提交前自检

零依赖，只用 Node 内置模块，不参与游戏运行。

```bash
node tools/check.js            # 扫 git 跟踪的文本文件
node tools/check.js --staged   # 额外检查暂存区有没有带上测试产物
npm run check                  # 同上（package.json 里的脚本）
```

退出码 0 表示全过。CI 的第一跑就是这个脚本。

| 检查 | 内容 |
|---|---|
| 编码 | UTF-8 BOM、CRLF、单独 CR、非法 UTF-8 字节 |
| JS | `new Function` 解析，不执行 |
| HTML | 标签栈配平（跳过 void 元素）、重复 id、`<html lang>`、`<meta charset>` |
| 引用 | `href` / `src` / CSS `url()` 指向的本地文件是否存在 |
| CSS | `{` `}` 配平 |
| 密钥 | 带密码的连接串、硬编码凭据、私钥、AWS / GitHub / GitLab 令牌 |
| 仓库 | `git ls-files` 里有没有 `runtime/`、`node_modules/`、`dist/`、日志、Office 文件；`--staged` 时只查暂存区 |

## 为什么用 git 的清单，而不是遍历目录

本机未跟踪的草稿（临时 txt、截图、`test/edge_profile/`）不该让自检变红。
文件一旦 `git add` 就会进清单，所以提交前跑一次就够。

## 密钥扫描的两层

`tools/check.js` 的规则只覆盖最常见的硬编码形态，够在 CI 里兜底。
要更严格，本地装 [gitleaks](https://github.com/gitleaks/gitleaks) 后按 `.gitleaks.toml` 扫 diff：

```bash
gitleaks git --pre-commit --redact             # 工作区 diff
gitleaks git --pre-commit --staged --redact    # 暂存区
gitleaks git --log-opts=-1 --redact            # 只查最后一条提交
```

## 加检查规则

规则写在 `tools/check.js` 顶部的常量里（`TEXT_EXT`、`SKIP_DIRS`、`SECRET_RULES`）。
新增一类检查时，先确认它在 Windows 与 CI（ubuntu）上行为一致。
