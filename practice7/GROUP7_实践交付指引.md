# GROUP7 实践交付指引


## 环境

- 操作系统：Windows 10/11
- Git：可从命令行运行 `git`
- Node.js：`24.18.0` 
- npm：随 Node.js 安装
- Pi Agent 的模型服务：首次启动后在 Pi 中运行 `/login` 完成登录

检查环境：

```powershell
git --version
node --version
npm --version
```

## 克隆

在 PowerShell 中执行：

```powershell
git clone https://github.com/SAD-OpenLab/pi-hunnu-2026.git
Set-Location .\pi-hunnu-2026
git status --short
git log -1 --oneline
```

实践 06 记录的基线提交为 `c3cc91632d0a1950fb122605b190233f2aa0006e`，仅供需求分析参考。验证新增功能时，请使用 ABC 合并后的交付分支或提交，不要切回该基线。

## 安装

在仓库根目录执行：

```powershell
npm install --ignore-scripts
```

## 构建

在仓库根目录执行：

```powershell
npm run build
```

构建成功后即可启动源码版本。

## 启动

创建一个独立的临时目录作为测试工作区，并从该目录启动仓库中的 PowerShell 脚本。以下示例假定测试目录与克隆下来的仓库同级：

```powershell
New-Item -ItemType Directory -Force ..\pi-practice7-demo | Out-Null
Set-Location ..\pi-practice7-demo
& ..\pi-hunnu-2026\pi-test.ps1
```

首次使用时，在 Pi 会话中运行 `/login`，按提示完成模型服务登录。

## 新增功能示例

在测试工作区准备两个文件：

```powershell
Set-Content -Encoding utf8 .\a.ts 'export class FooBar {}'
Set-Content -Encoding utf8 .\b.ts 'import { FooBar } from "./a";'
```

在 Pi 会话中请求：

> 使用 `edit-batch` 将 `a.ts` 和 `b.ts` 中的 `FooBar` 替换为 `BazQux`，先设置 `dryRun: true`，只预览，不要写入文件。

检查预览后，再请求：

> 对同一批文件使用 `edit-batch` 执行替换，设置 `dryRun: false`。

如需验证撤销，再运行：

```text
/undo-last
```

## 预期结果

- `dryRun: true` 时，界面汇总显示两个文件的改动及各自 diff；磁盘上的文件内容保持不变。
- `dryRun: false` 时，两个文件中的 `FooBar` 均替换为 `BazQux`，工具结果能汇总各文件的成功或失败状态。
- 执行 `/undo-last` 后，最近一次批量修改被回滚，两个文件恢复到批量修改前的内容。
- 若某个文件找不到待替换文本，该文件明确报告失败；其他匹配成功的文件按部分成功策略处理。

### 功能示例截图

以下截图记录了功能测试和运行过程。自动化测试截图用于补充实现层面的验证。

#### 自动化测试

`edit-batch` 的 11 项自动化测试通过，包含 dry-run 不写文件、部分成功和缺失文件失败等用例：

![edit-batch 自动化测试结果](./A-1.png)

`edit-batch` 与撤销功能相关测试共 17 项通过：

![edit-batch 和撤销自动化测试结果](./C-1.png)

#### 实际运行过程

以下截图展示部分成功策略的实际运行：`ok.ts` 成功修改并显示内容为 `const name = "Amy"`；`fail.ts` 未修改，仍为 `const name = "bob"`，因为该文件中没有要替换的 `"alice"`。工具说明了失败原因并保留了成功文件的修改：

![部分成功：ok.ts 修改，fail.ts 报告未匹配](./A-2.png)

以下截图显示三个文件各修改一处，并在终端列出修改前后的内容：

- `testB-1.ts`：`const a = 10;` → `const a = 42;`
- `testB-2.ts`：`return "hello";` → `return "world";`
- `testB-3.ts`：`let x = 200;` → `let x = 300;`

![三个文件批量修改成功](./B.png)

以下截图展示对 `test.txt` 的 dry-run diff，预览内容为将 `这是一个测试文件` 改为 `test dry-run`；编辑器仍显示原内容，终端说明没有写入。

![dry-run 预览结果](./C-3.png)

以下截图显示 `test.txt` 从 `这是一个测试文件` 修改为 `hello pi`，随后 `cat test.txt` 读到 `hello pi`；执行撤销后，终端报告 `Undid 1 file(s) from the last edit-batch`，编辑器显示文件恢复为 `这是一个测试文件`：

![edit-batch 修改并成功撤销](./C-2.png)

以下截图展示 dry-run 后执行 `/undo-last` 的结果：返回 `Nothing to undo`。这是预期行为，因为 dry-run 只预览、不写入文件，也不会生成撤销记录：

![dry-run 后没有可撤销记录](./C-4.png)

## 集成验证记录

**验证时间：2026-12-15**

| 测试用例 | 预期现象 | 实际运行结果 | 是否通过 | 截图位置 |
|---|---|---|---|---|
| dry‑run 预览模式 | 文件不写入，展示 diff | 截图展示 `test.txt` 从 `这是一个测试文件` 到 `test dry-run` 的预览，编辑器仍显示原文，终端说明没有写入 | 通过 | [C-3.png](./C-3.png) |
| dry-run 后执行 `/undo-last` | 不产生撤销记录，提示 `Nothing to undo` | dry-run 后执行 `/undo-last` 返回 `Nothing to undo`，与未写入文件、未生成撤销记录的预期一致 | 通过 | [C-4.png](./C-4.png) |
| dry‑run false 正常批量修改 | 文件完成修改，返回汇总状态 | 截图汇总显示修改三个文件：`testB-1.ts` 的 `10`→`42`、`testB-2.ts` 的 `"hello"`→`"world"`、`testB-3.ts` 的 `200`→`300` | 通过（终端显示三个文件的 diff 和汇总） | [B.png](./B.png) |
| `/undo-last` 撤销上一次批量变更 | 文件内容回退 | `cat test.txt` 显示修改后的 `hello pi`；撤销结果报告撤销 1 个文件，编辑器显示内容恢复为 `这是一个测试文件` | 通过 | [C-2.png](./C-2.png) |
| 部分文件执行失败（部分成功策略） | 失败文件上报，其余文件正常修改 | `ok.ts` 内容为 `const name = "Amy"`；`fail.ts` 保持 `const name = "bob"`，工具说明未找到 `"alice"`，同时保留成功文件的修改 | 通过 | [A-2.png](./A-2.png) |



### 最终版本信息

- 交付分支：main
- 最终提交：568a29ad0 
