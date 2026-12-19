# 实践课8：边界用例复验（组员 C）

## 基本信息

- 姓名：梁誉允
- 学号：202430224072
- 组号：第 7 组
- 组员角色：组员 C（边界用例复验）
- 测试对象：源码 CLI 的 `edit-batch` 工具与 `/undo-last` 命令
- 小组仓库：https://github.com/SAD-OpenLab/pi-hunnu-2026
- 需求 Issue：https://github.com/SAD-OpenLab/pi-hunnu-2026/issues/1

## 版本信息

| 项目 | 值 |
|---|---|
| 操作系统 | Windows 11 / x64（Microsoft Windows NT 10.0.22631.0） |
| Node.js | v26.4.0 |
| npm | 11.17.0 |
| 课程版基线（仅需求分析参考） | `c3cc91632d0a1950fb122605b190233f2aa0006e` |
| 旧基线 | `39b65711b955217adb91c0985479a7555fc091a9` |
| 新基线 / 本次复验版本 | `568a29ad062b664af48e9bd35d58a316af4ae388` |
| 启动方式 | 独立临时目录 `E:/pi-c-tmp` 执行 `& E:/pi-hunnu-2026/pi-test.ps1`（源码 CLI，非全局 `pi` 1.5.0 bundle） |

![S1 版本信息](images/s1-version-info.png)

![S2 依赖安装与构建](images/s2-build-exit-0.png)

## 环境准备

1. 新基线检出目录为 `E:/pi-hunnu-2026`，`git rev-parse HEAD` 输出 `568a29ad062b664af48e9bd35d58a316af4ae388`。在该目录执行安装与构建：

```powershell
Set-Location E:/pi-hunnu-2026
npm install --ignore-scripts
npm run build
```

2. 建立独立临时工作目录并写入两个用例文件（初始内容精确到命令）：

```powershell
New-Item -ItemType Directory -Force E:/pi-c-tmp | Out-Null
Set-Location E:/pi-c-tmp
Set-Content -Encoding utf8 .\a.ts 'export class FooBar {}'
Set-Content -Encoding utf8 .\b.ts 'export const x = 1;'
Get-Content .\a.ts
Get-Content .\b.ts
```

预期输出：`export class FooBar {}` 与 `export const x = 1;`，即 `a.ts` 含 `FooBar`、`b.ts` 不含。

![S3 文件初始内容](images/s3-initial-files.png)

3. 从临时目录启动源码 CLI，首次运行时执行 `/login` 完成登录（登录凭据与会话信息不截图）：

```powershell
Set-Location E:/pi-c-tmp
& E:/pi-hunnu-2026/pi-test.ps1
```

说明：`/undo-last` 使用进程内撤销栈，只保留最后一次成功写入的批次快照；`dryRun: true` 与失败文件都不入栈。为保证「空栈」用例有效，下列步骤按「空栈 → dryRun 后撤销 → 主用例 → 缺文件 → 部分成功撤销」顺序执行。

## 执行步骤

### 步骤 1：空栈执行 `/undo-last`（用例 2）

- 前置条件：会话刚启动、未做任何成功写入，撤销栈为空。
- 命令：`/undo-last`
- 预期：`Nothing to undo`，不崩溃。
- 实际：`Nothing to undo`，与预期一致。

![S4 空栈撤销](images/s4-empty-undo.png)

### 步骤 2：`dryRun: true` 预览后执行 `/undo-last`（用例 3）

- 文件初始内容：`a.ts = export class FooBar {}`，`b.ts = export const x = 1;`。
- 在 Pi 会话输入：

```text
请用 edit-batch 工具把 a.ts 和 b.ts 中的 FooBar 替换为 BazQux，dryRun: true
```

- 预期：展示 `a.ts` 的 diff（`FooBar` → `BazQux`），磁盘内容不变；随后 `/undo-last` 返回 `Nothing to undo`。
- 实际：`edit-batch · 1 个文件，+1 -1`，显示 `a.ts` 的 diff 与「已完成 dryRun 预览（未写入任何内容）」；执行 `/undo-last` 返回 `Nothing to undo`，与预期一致。dry-run 不生成撤销记录。

![S5 dryRun 预览](images/s5-dryrun-preview.png)

![S6 dryRun 后无撤销记录](images/s6-after-dryrun-undo.png)

### 步骤 3：主用例 `dryRun: false`（用例 1）

- 文件初始内容：`a.ts = export class FooBar {}`，`b.ts = export const x = 1;`（`b.ts` 不含 `FooBar`）。
- 在 Pi 会话输入（明确要求两个文件都进入 `files` 数组，避免模型预先剔除 `b.ts`）：

```text
请用 edit-batch 工具一次调用同时包含 a.ts 和 b.ts 两项，即使 b.ts 不含 FooBar 也必须放进 files 数组，不要预先剔除；两项都用 oldText: "FooBar"、newText: "BazQux"，dryRun: false
```

- 预期：`a.ts` 写入、`b.ts` 因找不到 `FooBar` 明确报失败、其余文件按部分成功策略保留，汇总列出成功与失败。
- 实际：工具汇总 `Edited 1 of 2 file(s).` 与 `[b.ts] Could not find the exact text in b.ts. The old text must match exactly including all whitespace and newlines.`；磁盘验证 `a.ts` 为 `export class BazQux {}`，`b.ts` 仍为 `export const x = 1;`。失败提示与预期 `[b.ts] oldText "FooBar" not found in current file` 语义一致、字面不同，按实际输出逐字记录。

![S7 主用例工具返回](images/s7-main-batch-result.png)

![S8 主用例磁盘验证](images/s8-main-batch-disk.png)

### 步骤 4：缺文件路径批次（用例 4）

- 文件初始内容：步骤 3 之后执行 `/undo-last` 恢复 `a.ts = export class FooBar {}`；`b.ts = export const x = 1;`；`missing.ts` 不存在。
- 在 Pi 会话输入：

```text
请用 edit-batch 工具一次调用处理下面两个文件，files 数组必须两项都包含，不要自行删除任何一项，dryRun: false：
- path: "a.ts", edits: [{ "oldText": "FooBar", "newText": "BazQux" }]
- path: "missing.ts", edits: [{ "oldText": "FooBar", "newText": "BazQux" }]
```

- 预期：缺失文件明确报错，其余文件按部分成功策略写入。
- 实际：`✗ missing.ts —— Could not edit file: missing.ts. Error code: ENOENT.`，汇总 `Edited 1 of 2 file(s).`；`✓ a.ts +1 -1`。磁盘验证命令：

```powershell
Set-Location E:/pi-c-tmp
Get-Content .\a.ts
Get-Content .\b.ts
Test-Path .\missing.ts
```

输出 `export class BazQux {}`、`export const x = 1;`、`False`，与预期一致。

![S11 缺文件路径工具返回](images/s11-missing-file-result.png)

![S12 缺文件路径磁盘验证](images/s12-missing-file-disk.png)

### 步骤 5：部分成功批次后 `/undo-last`（用例 5）

- 承接步骤 4（该批次中 `missing.ts` 失败、`a.ts` 成功写入）。
- 命令：`/undo-last`，随后执行 `Get-Content .\a.ts`、`Get-Content .\b.ts`。
- 预期：只回滚成功写入的文件，`a.ts` 恢复为 `export class FooBar {}`，`b.ts` 始终未动。
- 实际：`Undid 1 file(s) from the last edit-batch`；`Get-Content` 显示 `a.ts` 已恢复 `export class FooBar {}`，`b.ts` 仍为 `export const x = 1;`，与预期一致。步骤 3 之后执行撤销也得到同样的部分成功回滚结果（S8 中记录了恢复后的 `a.ts`）。

![S9 部分成功批次撤销](images/s9-partial-undo.png)

![S10 撤销后磁盘验证](images/s10-partial-undo-disk.png)

## 结果汇总

| 用例 | 预期 | 改版实际输出 | 是否一致 | 截图 |
|---|---|---|---|---|
| 空栈 `/undo-last` | `Nothing to undo`，不崩溃 | `Nothing to undo` | 一致 | S4 |
| `dryRun:true` 后 `/undo-last` | 不写文件、不生成撤销记录，返回 `Nothing to undo` | 显示预览 diff 且磁盘未变；`/undo-last` 返回 `Nothing to undo` | 一致 | S5、S6 |
| 主用例 `dryRun:false` | `[b.ts] oldText "FooBar" not found in current file`；`a.ts` 写入、`b.ts` 原样；汇总成功/失败 | `Edited 1 of 2 file(s).` + `[b.ts] Could not find the exact text in b.ts. The old text must match exactly including all whitespace and newlines.`；`a.ts=BazQux`、`b.ts` 未变 | 语义一致，文案字面不同 | S7、S8 |
| 缺文件路径批次 | 缺文件明确报错，其余文件按部分成功处理 | `✗ missing.ts —— Could not edit file: missing.ts. Error code: ENOENT.`、`Edited 1 of 2 file(s).`；`a.ts` 写入，`Test-Path .\missing.ts` 为 `False` | 一致 | S11、S12 |
| 部分成功批次后 `/undo-last` | 只回滚成功写入的文件 | `Undid 1 file(s) from the last edit-batch`；`a.ts` 恢复 `FooBar`，`b.ts` 未动 | 一致 | S9、S10 |

## 结论

5 项边界用例均通过：空栈与 dry-run 后撤销安全返回 `Nothing to undo`，部分成功策略与缺文件报错明确，`/undo-last` 只恢复成功写入的文件。主用例的失败提示与任务书表述语义一致、字面不同，已按工具实际输出逐字记录。

需求 Issue 的结论、Done 与关闭由组长 D 收尾，不在本报告范围内。

## 截图清单

| # | 文件名 | 内容 |
|---|---|---|
| S1 | `images/s1-version-info.png` | `git rev-parse HEAD`、`node --version`、`npm --version`、系统版本 |
| S2 | `images/s2-build-exit-0.png` | `npm install --ignore-scripts` 与 `npm run build` 执行记录 |
| S3 | `images/s3-initial-files.png` | `a.ts`、`b.ts` 初始内容与启动命令记录 |
| S4 | `images/s4-empty-undo.png` | 空栈 `/undo-last` → `Nothing to undo` |
| S5 | `images/s5-dryrun-preview.png` | `dryRun: true` 预览，未写入磁盘 |
| S6 | `images/s6-after-dryrun-undo.png` | dry-run 后 `/undo-last` → `Nothing to undo` |
| S7 | `images/s7-main-batch-result.png` | 主用例工具返回：`Edited 1 of 2 file(s).` 与 `[b.ts]` 未找到说明 |
| S8 | `images/s8-main-batch-disk.png` | 主用例后 `Get-Content` 磁盘验证与撤销后恢复记录 |
| S9 | `images/s9-partial-undo.png` | 部分成功批次与 `/undo-last` → `Undid 1 file(s) from the last edit-batch` |
| S10 | `images/s10-partial-undo-disk.png` | 撤销后 `Get-Content`：`a.ts` 恢复、`b.ts` 未动 |
| S11 | `images/s11-missing-file-result.png` | 缺文件路径工具的 `ENOENT` 报错与部分成功汇总 |
| S12 | `images/s12-missing-file-disk.png` | 缺文件路径后 `Get-Content` 与 `Test-Path .\missing.ts` → `False` |
