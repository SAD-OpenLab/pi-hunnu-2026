# 小组版 Pi Agent 运行说明（README 草稿，待组长审核）

> 状态：组员 A 起草，提交组长 D 审核；审核通过后由组长决定合入仓库根 README.md 或作为交付页正文。

## 小组交付功能

在课程版 Pi 基础上，第 7 组交付：

1. **edit-batch 工具**：一次工具调用内批量编辑多个文件，支持 `dryRun` 预览；单文件失败不影响其余文件（部分成功策略）；界面以 renderer 汇总展示各文件 diff。
2. **/undo-last 命令**：撤销最近一次 edit-batch 实际写入的文件（会话级，进程内撤销栈；dry-run 与失败文件不产生撤销记录）。

## 所需环境

| 依赖 | 版本要求 |
|---|---|
| 操作系统 | Windows / macOS / Linux |
| Node.js | ≥ 24 |
| npm | ≥ 11 |
| Git | 任意近期版本 |
| 模型接入 | 任一受支持 provider 的 API Key（首次启动用 `/login` 配置） |

## 安装与构建

```powershell
# 1. 全新克隆（不要复用旧目录）
git clone https://github.com/SAD-OpenLab/pi-hunnu-2026
cd pi-hunnu-2026

# 2. 固定到小组交付基线
git switch -c practice8-baseline 568a29ad0

# 3. 安装依赖（跳过生命周期脚本）
npm install --ignore-scripts

# 4. 构建
npm run build:offline
```

说明：

- 网络可访问 models.dev / OpenRouter 时可用 `npm run build`；离线或网络受限时必须用 `npm run build:offline`（`npm run build` 中 `packages/ai` 的模型目录生成会因 `ECONNRESET` 失败）。
- 若 `build:offline` 报缺少 `packages/ai/src/providers/data/*.json`，说明该 gitignore 目录未生成，需在有网环境执行一次 `npm run build` 或从已构建的同事处复制该目录。

## 启动方法

```powershell
# 从任意工作目录启动（仓库构建版，不要用全局安装的 pi）
node <仓库路径>\packages\coding-agent\dist\bundle\cli.js
```

- 首次启动执行 `/login` 配置 provider 与 Key，`/model` 选择模型。
- 扩展加载：启动时自动加载 `~/.pi/agent/extensions` 与项目内声明的扩展（如 `pi-web-access`）；本组交付不依赖额外扩展。

## 示例输入与预期结果

### 示例 1：edit-batch 批量编辑（dryRun 预览）

准备两个含 `FooBar` 的文件，在 Pi 中输入：

```text
请用 edit-batch 工具把 a.ts 和 b.ts 里的 FooBar 改成 BazQux，dryRun: true
```

预期：工具卡片 `edit-batch` 逐文件显示 diff（`FooBar` → `BazQux`），提示未写入任何内容；磁盘文件不变；此时执行 `/undo-last` 返回 `Nothing to undo`。

### 示例 2：edit-batch 实际写入

```text
请用 edit-batch 工具把 a.ts 和 b.ts 里的 FooBar 改成 BazQux，dryRun: false
```

预期：返回 `Edited 2 of 2 file(s).`；打开文件确认内容已替换。

### 示例 3：部分成功（边界行为）

对一个含 `FooBar`、一个不含 `FooBar` 的文件发起同一次批量替换：

```text
请用 edit-batch 工具一次调用同时包含 a.ts 和 b.ts（b.ts 不含 FooBar 也要放进 files），都用 oldText "FooBar" -> newText "BazQux"，dryRun: false
```

预期：`Edited 1 of 2 file(s).`，`a.ts` 写入成功；`b.ts` 返回 `[b.ts] Could not find the exact text in b.ts. ...`，内容不变。

### 示例 4：/undo-last 撤销

紧接示例 2 之后，在输入框执行：

```text
/undo-last
```

预期：状态栏显示 `Undid 2 file(s) from the last edit-batch`，文件恢复为编辑前内容；再次执行返回 `Nothing to undo`。注意撤销栈是会话级的，退出进程后清空。

## 常见问题

| 现象 | 处理 |
|---|---|
| 工具列表里没有 `edit-batch` | 用的是全局 `pi` 而非仓库构建版；按上面启动方法用 `node ...dist\bundle\cli.js` |
| `npm run build` 在 `packages/ai` 报 `fetch failed / ECONNRESET` | 网络受限，改用 `npm run build:offline` |
| 终端卡在 `(END)` 或 `:` | git 分页器，按 `q` 退出；或 `git --no-pager` 执行命令 |
