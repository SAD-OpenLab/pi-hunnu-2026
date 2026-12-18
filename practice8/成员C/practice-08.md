\# 实践课8：边界用例复验（组员 C）



\## 基本信息

\- 姓名：\[姓名] / 学号：\[学号] / 组号：第 7 组

\- 组员角色：组员 C（边界用例复验）

\- 测试对象：源码 CLI 的 edit-batch 工具与 /undo-last 命令

\- 小组仓库：https://github.com/SAD-OpenLab/pi-hunnu-2026

\- 需求 Issue：https://github.com/SAD-OpenLab/pi-hunnu-2026/issues/1



\## 版本信息

| 项目 | 值 |

|---|---|

| 操作系统 | Windows 11 / x64 |

| Node.js / npm | \[v24.18.0] / \[11.19.1] |

| 课程版基线（仅需求分析参考） | `c3cc91632d0a1950fb122605b190233f2aa0006e` |

| 旧基线 | `39b65711b955217adb91c0985479a7555fc091a9` |

| 新基线 / 复验版本 | `568a29ad062b664af48e9bd35d58a316af4ae388` |

| 启动方式 | 临时目录 `E:/pi-c-tmp` 执行 `\& E:/pi-hunnu-2026/pi-test.ps1`（源码 CLI，非全局 pi） |



!\[S1 版本信息](images/s1-version-info.png)

!\[S2 构建成功](images/s2-build-exit-0.png)



\## 环境准备

1\. 新基线检出 `E:/pi-hunnu-2026`（HEAD 为 `568a29ad0...`），执行 `npm install --ignore-scripts`、`npm run build`。

2\. 独立临时目录与文件初始内容（精确到命令）：

```powershell

New-Item -ItemType Directory -Force E:/pi-c-tmp | Out-Null

Set-Location E:/pi-c-tmp

Set-Content -Encoding utf8 .\\a.ts 'export class FooBar {}'

Set-Content -Encoding utf8 .\\b.ts 'export const x = 1;'



