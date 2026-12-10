# 实践课6：Pi Agent 已有功能分析与需求设计

组号：7

- 小组组织仓库：https://github.com/SAD-OpenLab/pi-hunnu-2026
- **基线提交号**：c3cc91632d0a1950fb122605b190233f2aa0006e



## 任务一：运行原版，记录现状

### 选定场景：批量跨文件重构

在一个有 10+ 个 TypeScript 文件的项目中，需要把类名 `FooBar` 重命名为 `BazQux`。涉及修改 import 语句、类型声明、函数签名等多处引用，分布在多个文件中。

### 原版 Pi 实测过程（组员 A 记录）

1. **环境准备与基线确认**：
   在本地编译并运行课程版 Pi Agent。执行 `git rev-parse HEAD` 确认当前基线提交号为 `c3cc91632d0a1950fb122605b190233f2aa0006e`。
2. **执行批量重命名**：
   在包含 5 个 TS 文件的测试项目中向 Pi 下达指令：“把项目中所有的 `FooBar` 重命名为 `BazQux`”。
3. **观察原版操作链路**：
   - **步骤 1**：Pi 首先调用 `read` 工具读取文件内容，并调用 `grep` 工具确认上下文。
   - **步骤 2**：Pi 开始**逐个**调用 `edit` 工具进行修改。每次 `edit` 对应一个文件。
   - **步骤 3**：每个 `edit` 调用内部，Pi 会先计算该文件的 diff 预览（`computeEditsDiff`）并展示在界面，随后立即执行文件写入（`fsWriteFile`）。
4. **观察到的痛点（附实测截图）**：
   - **过程割裂**：5 个文件经历了 5 轮独立的 `edit` 工具调用。用户需要不断滚动屏幕才能看完所有改动，无法在一个视图中总览全貌。
     ![原版需要多次调用 edit 工具](images/截图1.jpg)
     *（截图说明：原版只能逐个文件处理，拉长了工具调用列表）*
   - **不可中断**：一旦用户下达指令，Pi 会一口气把 5 个 `edit` 全部执行完。如果在后面的文件的 diff 中发现改错了，前面的文件已经被真实写盘，用户无法在“中途”喊停。
     ![原版逐个展示 diff 并立刻落盘](images/截图2.jpg)
     *（截图说明：界面上展示 file5 的 diff 时，前 4 个文件已在后台落盘）*
   - **缺乏后悔药**：由于缺少会话级的撤销机制，用户发现错误后只能手动执行 `git checkout -- .` 或者要求 Pi 重新反向修改，体验不佳。
     ![原版执行后文件全部被修改](images/截图3.png)
     *（截图说明：执行完成后，工作区文件全部处于 modified 状态，缺乏 Pi 内置的撤销手段）*

### 现状分析表

| 用户想完成什么 | 原版如何操作，实际结果是什么 | 哪些需求还无法完成，遇到了什么问题 |
|---|---|---|
| 把项目中所有 `FooBar` 改成 `BazQux`（涉及 10-15 个文件） | 1. Pi 调用 `grep` 搜索 → 找到 15 个文件<br>2. Pi **逐个**调用 `edit` 工具 → 每个文件独立处理<br>3. 每个 `edit` 调用先展示该文件 diff 预览，再 apply | ❌ **无法一次性看到全部 diff**：15 个文件要等 15 轮 edit 调用才能逐个看完<br>❌ **中途无法暂停确认**：Pi 一口气跑完 15 个 edit，用户来不及逐个判断对错<br>❌ **已 apply 的改动无法一键撤销**：如果第 5 个文件改错了，前 4 个已经落盘了<br>❌ **没有 dry-run 模式**：要么全改，要么让 Pi 停下来重新想办法 |
| 只看 Pi 准备做哪些修改，**不动实际文件** | 无法实现。`edit` 工具没有 `dryRun` 参数，调用即 apply | ❌ **无法预览再决定**：用户必须让 Pi 改完才能看到最终效果 |
| Pi 改完后觉得不对劲，**一键回滚所有改动** | 只能手动 `git checkout -- .` 或让 Pi 反向 edit。Pi 本身没有记录"本次会话改了哪些文件" | ❌ **没有会话内 undo**：用户得自己用 git |

### 核对原版已有的等价能力

| 想做的事 | 原版有没有 | 实际效果 |
|---|---|---|
| 单个文件改之前看 diff | ✅ 有 | `edit` 的 renderer 会在工具调用阶段异步计算 diff 并展示，这是 Pi 原版的亮点 |
| 跨多文件 grep 搜索 | ✅ 有 | `grep` + `find` 工具组合能列出所有目标文件 |
| 批量改多个文件 | ⚠️ 间接 | 要靠 Pi 发多次 `edit` 调用，无统一入口 |
| dry-run 预览 | ❌ 没有 | `edit` schema 里无 `dryRun` 字段 |
| 会话内 undo | ❌ 没有 | 没有记录"本会话 edit 过哪些文件 + 原始内容" |

---

## 任务二：小组需求分析

### 1. 基线提交号

`c3cc91632d0a1950fb122605b190233f2aa0006e` —— 对应源码仓库 `packages/coding-agent/src/core/tools/edit.ts` 为单文件 schema，`index.ts` 中 `ToolName` 联合类型不包含批量编辑工具。

### 2. 需求描述

**谁**：日常使用 Pi 进行代码重构、重命名、批量修复（如 lint fix）的开发者。

**在什么场景下**：当改动需要跨多个文件（≥3）时，用户希望在 Pi 动手前看到**全量 diff 预览**，确认无误后再应用；如果应用后发现有问题，希望能**一键回滚本次批量改动**。

**功能如何触发、用户会看到什么、本次交付范围：**

- **触发方式**：用户在会话中说出"批量重命名 / 批量修改"类指令，Pi 调用新增的 `edit-batch` 工具；该工具一次接收多个文件的 edits 数组，`dryRun` 参数决定是否真正写盘。应用后用户可输入斜杠命令 `/undo-last` 触发回滚。
- **用户看到什么**：一次工具调用内呈现所有目标文件的 diff 汇总表（每文件 +/- 行数、成功/失败标记、可展开详情）；`dryRun: true` 时只见预览、磁盘不变；执行 `/undo-last` 后看到回滚结果提示。
- **本次交付范围**：交付 `edit-batch` 工具 + 合并 diff renderer + `/undo-last` 斜杠命令 + undo 栈；**不含**多轮 undo（只做最近一批）、不含跨会话持久化、不含自动回滚失败文件、不改动原版 `edit` 行为。

**具体需求（3 条）：**

1. **新增 `edit-batch` 工具**：一次接受多个文件的 edits 数组，入参**与原版 edit 100% 对齐**，每个 file 内部结构直接复用原版 `replaceEditSchema`：
   ```typescript
   const editBatchSchema = Type.Object({
     files: Type.Array(
       Type.Object({
         path: Type.String(),                          // 与原版 editSchema.path 完全一致
         edits: Type.Array(replaceEditSchema),          // 直接 import 原版 replaceEditSchema
       }),
       { maxItems: 20 },                                // 单次 batch 上限，防界面溢出
     ),
     dryRun: Type.Optional(Type.Boolean({ default: false })),
   });
   ```
   - `dryRun: true` 时**直接跳过 writeFile**（原版 edit.ts L201），复用已有的 `generateEditDiff` 返回 diff
   - 默认 `dryRun: false` 行为等价于原版多次 `edit` 调用的聚合

2. **全量 diff 视图**：`edit-batch` 的 renderer **复用原版异步预览机制**（`edit/renderers/edit.ts` 的 `renderCall` 在 `argsComplete` 后调 `computeEditsDiff` 然后 `context.invalidate()`），对每个文件**并发**调用 `computeEditsDiff`，最后汇总：
   ```
   ┌─ edit-batch · 5 个文件，+23 -8 ──────────────┐
   │ a.ts        +5 -3  ✓                         │
   │ b.ts        +2 -1  ✓                         │
   │ c.ts        +8 -2  ✓                         │
   │ d.ts        +0 -0  ⚠ 无改动                   │
   │ e.ts        ————   ✗ oldText 未找到            │
   │                                              │
   │ ─── a.ts 详情 ───                             │
   │ - const FooBar =                             │
   │ + const BazQux =                             │
   │ ...                                          │
   └──────────────────────────────────────────────┘
   ```
   - renderer 组件用 `@earendil-works/pi-tui` 的 `Box` / `Text` / `Spacer`，与原版 edit-renderer 风格统一

3. **会话级 undo**：记录每次 `edit-batch` 调用前的**文件原始内容 Map**（普通单文件 edit 不纳入本期），新增 `/undo-last` 命令回滚最近一次批量改动。

### 3. 初步实现思路

**方式：通过 Pi 的工具扩展接口新增工具 + 小范围修改现有会话逻辑（增加斜杠命令）**。之所以选择扩展接口而非直接改写 `edit`：原版 `edit` 的单文件 diff 预览是亮点功能，必须保证零回归；批量能力作为独立工具加入，与原工具并存，风险可控、也便于按人分工。具体如下：

| 改动点 | 位置 | 说明 |
|---|---|---|
| 新增 `edit-batch` 工具定义 | `packages/coding-agent/src/core/tools/edit-batch.ts` | schema 直接 import 原版 `replaceEditSchema`，execute 内部循环调用原版 `applyEditsToNormalizedContent` + `generateEditDiff` |
| 复用 diff 计算（不重写） | 直接 import `edit-diff.ts` | 每个文件复用 `generateEditDiff(...)` 返回 diff；dryRun 模式下跳过原版 edit.ts L201 的 `ops.writeFile` |
| 新增合并 diff renderer | `packages/coding-agent/src/core/tools/renderers/edit-batch.ts` | 复用原版 `renderCall` 的异步预览模式：`argsComplete` 后**并发**调 `computeEditsDiff`，`context.invalidate()` 刷新；组件用 `@earendil-works/pi-tui` 的 Box/Text/Spacer |
| 修改 index.ts 注册 | `packages/coding-agent/src/core/tools/index.ts` | `ToolName` 联合类型加 `"edit-batch"`；`createToolDefinition` switch-case 加分支 |
| undo 栈 | `interactive-mode.ts` 或 agent 层 | 在 edit-batch execute 内部，对每个文件 readFile 后先 push 到 Map，最后 `/undo-last` 时按序写回 |

**不改的部分：**
- ✅ 原版 `edit` 工具完全不动（edit.ts 217 行的 createEditToolDefinition 原样保留）
- ✅ `edit-diff.ts` 的核心 diff 算法不动（`generateEditDiff` / `applyEditsToNormalizedContent` / `computeEditsDiff` 全部直接 import）
- ✅ `file-mutation-queue.ts` 不动（不同文件可并行，同一个文件内部 edits 还是一次 apply）
- ✅ 原版 `edit/renderers/edit.ts` 不动（batch renderer 是独立文件，但参考它的异步预览模式）
- ✅ `maxItems: 20` 是硬约束，单次超过直接报错，不做分页展示

**后续分工预案（实践 07 编码阶段，来自组员 C 的梳理）：**

按"新增工具 + 小范围修改"的边界，把编码工作拆成三条可独立 PR、可单独验收的任务线，每位组员至少认领一条（具体规则按实践 07）：

| 负责人 | 任务线 | 主要改动文件 | 交付物 |
|---|---|---|---|
| 成员 A | `edit-batch` 工具定义 + execute 循环逻辑（含 dry-run 跳过 writeFile、部分成功策略） | `tools/edit-batch.ts` | 功能实现 PR |
| 成员 B | 合并 diff renderer（并发 computeEditsDiff + 汇总 Box/Text/Spacer 组件） | `renderers/edit-batch.ts` | 功能实现 PR |
| 成员 C | 工具注册（`index.ts`）+ `/undo-last` 斜杠命令 + undo 栈 | `tools/index.ts`、`interactive-mode.ts`（或 agent 层） | 功能实现 PR |
| 成员 D（组长） | 汇总集成、验收条件执行记录、运行说明文档、Issue/PR 流转跟踪 | 文档与 Issue | 验证记录 + 文档 PR |

依赖关系：A 的工具定义是 B/C 的前置（renderer 与注册都依赖工具存在）；B 与 C 可并行；三方合并后由 D 做集成验证。每条任务线在实践 07 中各自建独立任务 Issue、指派负责人、加入看板；任一成员若改动他人文件需先在该 PR 中说明并同步。

### 4. 验收条件

#### 条件 1：正常使用 —— dry-run 预览后 apply

**操作步骤：**
1. 准备一个可丢弃的测试项目，创建 5 个包含目标 `FooBar` 引用的文件；确认 `git status` 无变更，作为测试基线。
2. 明确要求 Pi 调用 `edit-batch`，将这 5 个文件中的 `FooBar` 替换为 `BazQux`，并设置 `dryRun: true`。
3. 检查界面中的汇总和各文件 diff；再检查文件内容及 `git status`，确认预览没有改动文件。
4. 对相同的文件和替换内容再次调用 `edit-batch` 执行 apply（`dryRun: false`，或省略该参数以使用默认值）。
5. 检查 5 个文件的内容及 `git diff`，并与 dry-run 预览逐项核对。

**预期结果：**
- 界面显示 5 个文件的全量 diff 汇总（文件名 + 每个文件 +/- 行数 + 每个文件内的改动详情）
- dry-run 后 5 个文件内容保持不变，`git status` 仍显示工作区无变更
- apply 后 5 个文件的修改全部落盘，`git diff` 内容与之前预览一致

#### 条件 2：边界情况 —— 某个文件 match 失败

**操作步骤：**
1. 准备一个可丢弃的测试项目，创建 `a.ts`（包含 `FooBar`）和 `b.ts`（不包含 `FooBar`）；确认工作区干净，并记录两个文件的初始内容。
2. 明确要求 Pi 调用 `edit-batch` 执行 apply：对 `a.ts` 和 `b.ts` 都将 `oldText: "FooBar"` 替换为 `BazQux`（`dryRun: false`）。
3. 检查工具返回的逐文件成功/失败汇总，以及两个文件的实际内容和 `git diff`。

**预期结果：**
- `edit-batch` 返回明确的错误信息：`[b.ts] oldText "FooBar" not found in current file`
- apply 阶段采用**部分成功策略**：匹配成功的文件正常写入，匹配失败的文件跳过并返回错误；最终汇总所有成功/失败结果，不因个别失败回滚已成功文件，也不静默失败。
- `a.ts` 中的替换已落盘，`b.ts` 保持初始内容；用户能看到哪些成功、哪些失败，决定是否手动处理失败的文件

#### 条件 3：回归 —— 原版 edit 工具行为不变

**操作步骤：**
1. 准备一个可丢弃的测试项目，创建一个包含 `FooBar` 的文件；确认工作区干净，并记录文件初始内容。
2. 明确要求 Pi 使用原版 `edit` 将该文件中的 `FooBar` 改为 `BazQux`，并明确注明：本次测试禁止调用 `edit-batch`。
3. 检查 Pi 的工具调用记录，确认只使用原版 `edit` 完成本次修改；检查 diff 预览、文件内容和 `git diff`。
4. 分别使用 `grep` 搜索目标文本、`find` 查找测试文件，并使用 `bash` 执行 `git status --short`，确认这些原有工具仍可正常调用。

**预期结果：**
- 原版 diff 预览行为不变（还是在调用阶段异步展示）
- 修改正常落盘，不影响其他功能
- 工具调用记录中没有 `edit-batch`；`grep` / `find` / `bash` 等其他工具仍能完成上述操作，不受影响

---

## 截图清单（practice6/images/）

| 文件名 | 内容 |
|---|---|
| `截图1.jpg` | 任务一：原版逐个调用 edit，过程割裂 |
| `截图2.jpg` | 任务一：原版展示后续文件 diff 时，前面文件已落盘 |
| `截图3.png` | 任务一：原版执行完毕后缺乏一键撤销，全变 modified |
| （可选）`/undo-last` 效果截图 | 实现后演示回滚 |

本作业主要是需求分析文档，截图可选。实践 07/08 实现完成后再补运行截图。

---

## 实践 06 提交信息

- **需求 Issue 标题**：`实践课6：Pi Agent已有功能分析与需求设计 [7]`
- **需求 Issue 链接**：https://github.com/SAD-OpenLab/pi-hunnu-2026/issues/1
- **本 Markdown 文档链接**：https://github.com/SAD-OpenLab/pi-hunnu-2026/blob/main/practice6/practice-06.md
- **组内贡献对应**：组员A曹洁 → 现状实测与表格；组员B谌思雨 → 需求描述与交互设计；组员C梁誉允 → 初步实现思路与分工预案；组长D解欣玥 → 汇总整合、验收条件与提交。
