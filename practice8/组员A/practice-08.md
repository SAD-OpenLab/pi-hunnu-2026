# 实践课8：交叉复核 + 验收文档 + README（组员 A）

## 基本信息

- 姓名：曹洁
- 学号：202430224062
- 组号：第 7 组
- 组员角色：组员 A（edit-batch 工具主体实现者；本实践承担交叉复核、验收文档汇总、README 运行说明起草）
- 测试对象：基线 `568a29ad0` 上的 `edit-batch` 工具与 `/undo-last` 命令
- 小组仓库：https://github.com/SAD-OpenLab/pi-hunnu-2026
- 需求 Issue：https://github.com/SAD-OpenLab/pi-hunnu-2026/issues/1

说明：组员 A 是 edit-batch 主体实现者，按分工回避自测；本报告不复现组员 A 的正常用例（由组员 B 覆盖），只交叉复现组员 C 的边界用例（边界用例实现者为组员 A、执行复验为组员 C、交叉复核为本报告，满足"非实现者复验"要求）。

## 版本信息

| 项目 | 值 |
|---|---|
| 操作系统 | Windows / x64 |
| Node.js | v24.22.3 |
| 基线（小组统一复验版本） | `568a29ad062b664af48e9bd35d58a316af4ae388`（Merge pull request #10） |
| 检出方式 | 全新克隆到 `C:\Users\17217\Desktop\pi-hunnu-2026-p8`（不使用旧开发目录），`git switch -c practice8-baseline 568a29ad0` |
| 启动方式 | `node packages/coding-agent/dist/bundle/cli.js`（仓库构建版，非全局 `pi`） |

![S1 版本信息](images/s1-version-info.png)

![S2 依赖安装与构建](images/s2-build-exit-0.png)

## 环境准备

```powershell
git clone https://github.com/SAD-OpenLab/pi-hunnu-2026 C:\Users\17217\Desktop\pi-hunnu-2026-p8
cd C:\Users\17217\Desktop\pi-hunnu-2026-p8
git switch -c practice8-baseline 568a29ad0
npm install --ignore-scripts
npm run build:offline
```

构建结果：`Built packages\coding-agent\dist\bundle (84 files, 9.4 MiB)`，`dist\bundle\cli.js` 存在，Exit 0。

注意：本机网络访问 models.dev / OpenRouter 会 `ECONNRESET`，`npm run build` 中 `packages/ai` 的 `catalog/generate.ts --strict` 会失败；离线环境统一使用 `npm run build:offline`，并把 gitignore 的 `packages/ai/src/providers/data/*.json` 从旧目录复制一次（44 个文件）。

### 基线单元测试（自动化复核证据）

```powershell
cd packages/coding-agent
node ..\..\node_modules\vitest\dist\cli.js --run test/edit-batch.test.ts test/edit-batch-undo.test.ts
```

实际输出：`Test Files 2 passed (2)`，`Tests 17 passed (17)`（edit-batch 11 条 + undo 6 条）。

![S3 基线单元测试 17/17](images/s3-unit-tests.png)

## 交叉复核：复现组员 C 的边界用例

复现顺序与组员 C 报告一致（保证「空栈」用例有效）：空栈 → dryRun 后撤销 → 主用例（部分成功）→ 缺文件 → 部分成功撤销。

### 步骤 1：空栈执行 `/undo-last`

- 前置：会话刚启动，未做任何成功写入。
- 预期：`Nothing to undo`，不崩溃。
- 实际：`Nothing to undo`，与预期及 C 报告一致。

![S4 空栈撤销](images/s4-empty-undo.png)

### 步骤 2：`dryRun: true` 预览后 `/undo-last`

```text
请用 edit-batch 工具把 a.ts 和 b.ts 中的 FooBar 替换为 BazQux，dryRun: true
```

- 预期：只预览不写盘；`/undo-last` 返回 `Nothing to undo`。
- 实际：工具卡片 `edit-batch · 2 个文件，+1 -1`：`✓ a.ts` 显示 diff、`✗ b.ts` 显示预览失败行（`Could not find the exact text in b.ts. ...`，与后续 dryRun:false 的实际结果一致）；模型确认未写入任何文件；`/undo-last` 返回 `Nothing to undo`。与 C 报告的「dry-run 不产生撤销记录」一致。与 C 报告字面差异：C 的卡片为 `1 个文件`，本次为 `2 个文件`，原因是本次调用把 `b.ts` 也传入 `files`（两次调用入参不同，行为正确）。

![S5 dryRun 预览](images/s5-dryrun-preview.png)

![S6 dryRun 后无撤销记录](images/s6-after-dryrun-undo.png)

### 步骤 3：主用例 `dryRun: false`（部分成功 + 报错信息）

```text
请用 edit-batch 工具一次调用同时包含 a.ts 和 b.ts 两项，即使 b.ts 不含 FooBar 也必须放进 files 数组，不要预先剔除；两项都用 oldText: "FooBar"、newText: "BazQux"，dryRun: false
```

- 预期：`a.ts` 写入、`b.ts` 报失败、汇总列出成功与失败。
- 实际：`Edited 1 of 2 file(s).` + `[b.ts] Could not find the exact text in b.ts. The old text must match exactly including all whitespace and newlines.`；磁盘 `a.ts = export class BazQux {}`、`b.ts = export const x = 1;`。与 C 报告逐字一致。

![S7 主用例工具返回](images/s7-main-batch-result.png)

![S8 主用例磁盘验证](images/s8-main-batch-disk.png)

### 步骤 4：缺文件路径批次

```text
请用 edit-batch 工具一次调用处理两个文件，path 分别为 a.ts 与 missing.ts（missing.ts 不存在），edits 都是 oldText "FooBar" -> newText "BazQux"，dryRun: false
```

- 预期：缺文件明确报错，其余文件写入。
- 实际：`✗ missing.ts —— Could not edit file: missing.ts. Error code: ENOENT.`，`✓ a.ts` 写入 diff `FooBar -> BazQux`，汇总 `Edited 1 of 2 file(s).`；磁盘验证 `a.ts = export class BazQux {}`、`Test-Path missing.ts` 为 `False`，与 C 报告一致。复核备注：本次会话中模型在调用前一度误判 `a.ts` 仍为 `BazQux`（忽略了步骤 3 之后的撤销），以工具卡片与磁盘状态为准，不影响用例结论。

![S9 缺文件路径工具返回](images/s9-missing-file-result.png)

![S10 缺文件路径磁盘验证](images/s10-missing-file-disk.png)

### 步骤 5：部分成功批次后 `/undo-last`

- 命令：`/undo-last`。
- 预期：只回滚成功写入的文件。
- 实际：`Undid 1 file(s) from the last edit-batch`；`a.ts` 恢复 `export class FooBar {}`，`b.ts` 未动。

![S11 部分成功批次撤销](images/s11-partial-undo.png)

![S12 撤销后磁盘验证](images/s12-partial-undo-disk.png)

## 结果汇总

| 用例 | 预期 | 实际 | 与 C 报告一致？ | 截图 |
|---|---|---|---|---|
| 空栈 `/undo-last` | `Nothing to undo`，不崩溃 | `Nothing to undo` | 一致 | S4 |
| dryRun 后 `/undo-last` | 不写盘、无撤销记录 | `Nothing to undo` | 一致 | S5、S6 |
| 主用例（部分成功） | `a.ts` 写入、`b.ts` 报未找到 | `Edited 1 of 2 file(s).` + `[b.ts] Could not find the exact text...` | 一致（文案逐字相同） | S7、S8 |
| 缺文件路径 | `ENOENT` 明确报错，其余写入 | `✗ missing.ts —— ENOENT`、`Edited 1 of 2 file(s).` | 一致 | S9、S10 |
| 部分成功后 `/undo-last` | 只回滚成功文件 | `Undid 1 file(s) from the last edit-batch` | 一致 | S11、S12 |
| 基线单元测试 | 全部通过 | 17/17 passed | —（自动化证据） | S3 |

## 结论

- 在基线 `568a29ad0` 的全新克隆上，组员 C 报告的 5 项边界用例全部复现成功，结果与 C 报告一致；加上单元测试 17/17，边界行为可信。
- 四份复验材料齐备：组员 B（正常用例）、组员 C（边界用例）、组长 D（回归）、组员 A（本交叉复核），汇总见 [实践8验收总表](实践8验收总表.md)。
- README 运行说明草稿见 [README运行说明草稿](README运行说明草稿.md)，提交组长 D 审核。

需求 Issue 的结论、Done 与关闭由组长 D 收尾，不在本报告范围内。

## 截图清单

| # | 文件名 | 内容 |
|---|---|---|
| S1 | `images/s1-version-info.png` | `git rev-parse HEAD`（568a29ad0）、`node --version`、检出命令 |
| S2 | `images/s2-build-exit-0.png` | `npm install --ignore-scripts` 与 `npm run build:offline` 执行记录 |
| S3 | `images/s3-unit-tests.png` | vitest `Tests 17 passed (17)` |
| S4 | `images/s4-empty-undo.png` | 空栈 `/undo-last` → `Nothing to undo` |
| S5 | `images/s5-dryrun-preview.png` | dryRun 预览 diff |
| S6 | `images/s6-after-dryrun-undo.png` | dryRun 后 `/undo-last` → `Nothing to undo` |
| S7 | `images/s7-main-batch-result.png` | 主用例 `Edited 1 of 2 file(s).` 与 `[b.ts]` 报错 |
| S8 | `images/s8-main-batch-disk.png` | 主用例后磁盘验证 |
| S9 | `images/s9-missing-file-result.png` | 缺文件 `ENOENT` 报错 |
| S10 | `images/s10-missing-file-disk.png` | 缺文件批次后磁盘验证 |
| S11 | `images/s11-partial-undo.png` | `/undo-last` → `Undid 1 file(s)...` |
| S12 | `images/s12-partial-undo-disk.png` | 撤销后磁盘验证 |
