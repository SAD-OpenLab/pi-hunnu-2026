# 实践课8：正常使用用例复验（组员 B）

## 基本信息

- 姓名：谌思雨
- 学号：202430224066
- 组号：第 7 组
- 组员角色：组员 B（正常使用用例复验）
- 测试对象：组员 A 实现的 edit-batch 工具（正常 dry-run + apply 流程）
- 小组仓库：https://github.com/SAD-OpenLab/pi-hunnu-2026
- 需求 Issue：https://github.com/SAD-OpenLab/pi-hunnu-2026/issues/1

## 版本信息

| 项目 | 值 |
|---|---|
| 操作系统 | Windows 11 / x64 |
| Node.js | v24.18.0 |
| npm | 11.19.1 |
| 课程基线 | `568a29ad0` |
| 小组交付版本 | `356bed50dfc7f901c2a479fed2058d4cb78305d3` |

## 环境准备

### Step 0：同步最新代码

```bash
cd D:/git-repos/pi-hunnu-2026
git checkout main
git pull origin main
```

### Step 1：构建

```bash
cd D:/git-repos/pi-hunnu-2026

cd packages/ai && npm run build:offline 2>&1
cd ../durable && npx tsc -p tsconfig.build.json 2>&1
cd ../env && npx tsc -p tsconfig.build.json 2>&1
cd ../agent && npx tsc -p tsconfig.build.json 2>&1
cd ../coding-agent && npx tsc -p tsconfig.build.json 2>&1
echo "Exit: $?"
```

**构建结果：Exit: 0 ✅**

![S4 构建通过](images/s4-build-exit-0.png)

### Step 2：创建测试文件

```bash
cd D:/git-repos/pi-hunnu-2026
echo "const FooBar = 'hello';" > normal-a.ts
echo "const FooBar = 'world';" > normal-b.ts
```

## 执行步骤

### Step 3：dryRun 预览

启动小组版 Pi：

```bash
cd D:/git-repos/pi-hunnu-2026
node packages/coding-agent/dist/cli.js
```

在 Pi 里输入：

```
请用 edit-batch 工具把当前目录下 normal-a.ts 和 normal-b.ts 里的 FooBar 改成 BazQux，dryRun: true
```

**结果**：
- normal-a.ts：找到 FooBar，正确生成 diff（+1 -1）
- normal-b.ts：找到 FooBar，正确生成 diff（+1 -1）
- renderer 正确显示 ✓ 状态 + +/- 行数 + 每个文件的 diff 详情
- dry-run 模式下未实际写入磁盘 ✅

![S1 dryRun 预览](images/s1-dryrun-preview.png)

### Step 4：apply 写入

在 Pi 里输入：

```
请用 edit-batch 工具把当前目录下 normal-a.ts 和 normal-b.ts 里的 FooBar 改成 BazQux，dryRun: false
```

**结果**：
- 两个文件均成功写入 ✅
- renderer 更新为 written 状态 ✅
- diff 内容：`-const FooBar = 'hello';` → `+const BazQux = 'hello';` ✅

![S2 apply 写入](images/s2-apply-result.png)

### Step 5：磁盘验证

退出 Pi 后在 Git Bash 里：

```bash
cat normal-a.ts
cat normal-b.ts
```

**实际输出**：
```bash
$ cat normal-a.ts
const BazQux = 'hello';

$ cat normal-b.ts
const BazQux = 'world';
```

**结果**：两个文件内容正确更新 ✅

![S3 磁盘验证](images/s3-verify-disk.png)

## 结果汇总

| 检查项 | 预期 | 实际 | 通过？ |
|---|---|---|---|
| dryRun 预览正确 | renderer 显示 ✓ + diff | ✓ normal-a.ts +1 -1, ✓ normal-b.ts +1 -1 + diff 详情 | ✅ |
| apply 写入正确 | 文件内容更新 | normal-a.ts / normal-b.ts 均写入成功 | ✅ |
| renderer 界面 | ✓ 状态 + +/- 行数 + diff 详情 | 正确显示 ✓ 状态、+/- 行数、每个文件 diff | ✅ |
| 磁盘内容与预期一致 | FooBar → BazQux | cat 输出：const BazQux = 'hello/world' | ✅ |

## 结论

**通过 ✅**

edit-batch 工具的正常使用用例（dryRun 预览 + apply 写入）全部通过。renderer 正确显示 ✓ 状态、+/- 行数和 diff 详情，磁盘内容与预期一致。

---

## 版本信息记录

![S5 版本信息](images/s5-version-info.png)

## 截图清单

| # | 文件名 | 内容 |
|---|---|---|
| S1 | `images/s1-dryrun-preview.png` | Pi 界面 dryRun 预览，renderer 显示 ✓ 状态 + diff |
| S2 | `images/s2-apply-result.png` | Pi 界面 apply 写入结果 |
| S3 | `images/s3-verify-disk.png` | cat normal-a.ts / normal-b.ts，磁盘内容验证 |
| S4 | `images/s4-build-exit-0.png` | ai + durable + env + agent + coding-agent 全部 Exit: 0 |
| S5 | `images/s5-version-info.png` | git rev-parse HEAD + node --version + npm --version |
