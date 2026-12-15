import { constants } from "fs";
import { access as fsAccess, readFile as fsReadFile, writeFile as fsWriteFile } from "fs/promises";
import { type Static, Type } from "typebox";
import { splitBom } from "../../utils/text.ts";
import type { ExtensionContext, ToolDefinition } from "../extensions/types.ts";
import { replaceEditSchema } from "./edit.ts";
import { editBatchUndoStack } from "./edit-batch-undo.ts";
import {
	applyEditsToNormalizedContent,
	applyReplacementsToOriginal,
	generateEditDiff,
	normalizeToLF,
} from "./edit-diff.ts";
import { withFileMutationQueue } from "./file-mutation-queue.ts";
import { resolveToCwd } from "./path-utils.ts";
import { type TypeBoxAgentTool, wrapToolDefinition } from "./tool-definition-wrapper.ts";

const editBatchFileSchema = Type.Object(
	{
		path: Type.String({ description: "Path to the file to edit (relative or absolute)" }),
		edits: Type.Array(replaceEditSchema, {
			description:
				"One or more targeted replacements for this file, matched against its original content, not incrementally.",
		}),
	},
	{},
);

const editBatchSchema = Type.Object(
	{
		files: Type.Array(editBatchFileSchema, {
			description: "Files to edit in one call. At most 20 per batch.",
			maxItems: 20,
		}),
		dryRun: Type.Optional(
			Type.Boolean({
				description: "When true, compute each file's diff without writing anything. Default: false.",
				default: false,
			}),
		),
	},
	{},
);

export type EditBatchToolInput = Static<typeof editBatchSchema>;

export interface EditBatchFileResult {
	/** Path as the caller wrote it */
	path: string;
	status: "written" | "preview" | "failed";
	/** Display-oriented diff of this file's changes, when they applied */
	diff?: string;
	/** Standard unified patch of this file's changes, when they applied */
	patch?: string;
	error?: string;
}

export interface EditBatchToolDetails {
	dryRun: boolean;
	files: EditBatchFileResult[];
}

export function createEditBatchToolDefinition(
	cwd: string,
): ToolDefinition<typeof editBatchSchema, EditBatchToolDetails> {
	return {
		name: "edit-batch",
		label: "edit-batch",
		description:
			"Edit several files in one call with exact text replacement. Each file's edits[].oldText must match a unique, non-overlapping region of that file's original content. Files are independent: a file that fails does not roll back files already written. Set dryRun to preview every file's diff without writing.",
		promptSnippet: "Edit several files in one call, each with exact text replacements",
		promptGuidelines: [
			"Use edit-batch for changes spanning several files, and edit for a single file.",
			"Set dryRun: true to preview all diffs before anything is written.",
		],
		parameters: editBatchSchema,
		constrainedSampling: { type: "json_schema", strict: "prefer" },
		async execute(_toolCallId, input: EditBatchToolInput, signal?: AbortSignal, _onUpdate?, ctx?: ExtensionContext) {
			const baseCwd = ctx?.cwd || cwd;
			const dryRun = input.dryRun === true;
			const files: EditBatchFileResult[] = [];
			const undoSnapshot = new Map<string, string>();

			for (const file of input.files) {
				// Check between files: one file's mutation always finishes before an abort is observed.
				if (signal?.aborted) throw new Error("Operation aborted");
				const absolutePath = resolveToCwd(file.path, baseCwd);
				try {
					files.push(
						await withFileMutationQueue(absolutePath, async (): Promise<EditBatchFileResult> => {
							await fsAccess(absolutePath, constants.R_OK | constants.W_OK);
							const rawContent = (await fsReadFile(absolutePath)).toString("utf-8");
							const { bom, text: content } = splitBom(rawContent);
							const normalizedContent = normalizeToLF(content);
							const { baseContent, newContent, replacements } = applyEditsToNormalizedContent(
								normalizedContent,
								file.edits,
								file.path,
							);
							// Diff before writing, so diff computation cannot fail after the write.
							const { diff, patch } = generateEditDiff(file.path, baseContent, newContent, replacements);
							if (!dryRun) {
								// Splice into the original text, so untouched lines keep their line endings.
								const finalContent =
									bom +
									(content === normalizedContent
										? newContent
										: applyReplacementsToOriginal(content, replacements));
								await fsWriteFile(absolutePath, finalContent, "utf-8");
								undoSnapshot.set(absolutePath, rawContent);
							}
							return { path: file.path, status: dryRun ? "preview" : "written", diff, patch };
						}),
					);
				} catch (error: unknown) {
					files.push({
						path: file.path,
						status: "failed",
						error: error instanceof Error ? error.message : String(error),
					});
				}
			}

			// Only an applied batch creates an undo point; dry runs and failed files leave the stack alone.
			if (undoSnapshot.size > 0) editBatchUndoStack.push({ files: undoSnapshot });

			const applied = files.filter((file) => file.status === "written").length;
			const lines = [
				dryRun
					? `Dry run: previewed ${files.length} file(s), nothing was written.`
					: `Edited ${applied} of ${files.length} file(s).`,
				...files.filter((file) => file.status === "failed").map((file) => `[${file.path}] ${file.error}`),
			];
			return { content: [{ type: "text", text: lines.join("\n") }], details: { dryRun, files } };
		},
	};
}

export function createEditBatchTool(cwd: string): TypeBoxAgentTool<typeof editBatchSchema> {
	return wrapToolDefinition(createEditBatchToolDefinition(cwd));
}
