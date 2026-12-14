import * as fs from "node:fs/promises";
import * as path from "node:path";

// 1. 定义单个文件的修改结构
export interface FileEdit {
	filePath: string; // 要修改的文件路径
	content: string; // 新的文件内容
}

// 2. 定义工具的入参结构 (Agent 调用时传入的参数)
export interface EditBatchArgs {
	edits: FileEdit[]; // 需要批量修改的文件列表
	dryRun?: boolean; // 是否开启试运行（只打印，不实际写入）
}

// 3. 定义返回值结构 (方便 Agent 理解结果)
export interface EditBatchResult {
	success: boolean;
	message: string;
	details: Array<{
		filePath: string;
		status: "success" | "failed" | "skipped";
		error?: string;
	}>;
}

/**
 * edit-batch 工具的核心实现
 */
export const editBatchTool = {
	name: "edit-batch",
	description: "批量修改多个文件的内容。支持 dry-run 模式预览，以及部分成功策略（单个文件失败不影响其他文件）。",

	// 工具的 JSON Schema 定义，告诉大模型怎么传参
	parameters: {
		type: "object",
		properties: {
			edits: {
				type: "array",
				description: "需要修改的文件列表",
				items: {
					type: "object",
					properties: {
						filePath: { type: "string", description: "文件的相对或绝对路径" },
						content: { type: "string", description: "新的文件内容" },
					},
					required: ["filePath", "content"],
				},
			},
			dryRun: {
				type: "boolean",
				description: "如果为 true，则只模拟执行，不实际写入文件。默认为 false。",
			},
		},
		required: ["edits"],
	},

	/**
	 * 核心执行逻辑
	 */
	execute: async (args: EditBatchArgs): Promise<EditBatchResult> => {
		const { edits, dryRun = false } = args;
		const results: EditBatchResult["details"] = [];
		let hasError = false;

		// 如果没有传入修改列表，直接返回
		if (!edits || edits.length === 0) {
			return {
				success: false,
				message: "没有提供需要修改的文件列表。",
				details: [],
			};
		}

		// 遍历每一个需要修改的文件
		for (const edit of edits) {
			const { filePath, content } = edit;

			try {
				// --- 逻辑 1: Dry-run 模式 ---
				if (dryRun) {
					results.push({
						filePath,
						status: "skipped",
						error: "Dry-run 模式开启，未实际写入文件",
					});
					continue; // 跳过当前的写入操作，继续下一个
				}

				// --- 逻辑 2: 实际写入文件 ---
				// 确保目标文件的父目录存在，避免因为目录不存在报错
				const dirName = path.dirname(filePath);
				await fs.mkdir(dirName, { recursive: true });

				// 写入文件
				await fs.writeFile(filePath, content, "utf-8");

				results.push({
					filePath,
					status: "success",
				});
			} catch (error: any) {
				// --- 逻辑 3: 部分成功策略 (错误捕获) ---
				// 如果某个文件写入失败，记录错误，但继续循环处理下一个文件
				hasError = true;
				results.push({
					filePath,
					status: "failed",
					error: error.message || "未知错误",
				});
			}
		}

		// 汇总最终结果
		const successCount = results.filter((r) => r.status === "success").length;
		const failCount = results.filter((r) => r.status === "failed").length;
		const skipCount = results.filter((r) => r.status === "skipped").length;

		let summaryMsg = "";
		if (dryRun) {
			summaryMsg = `[Dry-run] 模拟执行完毕。共处理 ${edits.length} 个文件，其中跳过 ${skipCount} 个，实际未修改任何文件。`;
		} else {
			summaryMsg = `执行完毕。成功: ${successCount}，失败: ${failCount}。`;
		}

		return {
			success: !hasError,
			message: summaryMsg,
			details: results,
		};
	},
};
