// Self-test for /undo-last: built-in command/tool registration, tool call, rollback, empty-stack safety.

import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ExtensionToolContext } from "../src/core/extensions/types.ts";
import { BUILTIN_SLASH_COMMANDS } from "../src/core/slash-commands.ts";
import { createEditBatchToolDefinition } from "../src/core/tools/edit-batch.ts";
import { editBatchUndoStack, undoLastEditBatch } from "../src/core/tools/edit-batch-undo.ts";
import { createToolDefinition } from "../src/core/tools/index.ts";

const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "pi-edit-batch-undo-"));
	tempDirs.push(dir);
	return dir;
}

function executeWithCwd(definition: ReturnType<typeof createEditBatchToolDefinition>, cwd: string, input: unknown) {
	return definition.execute("tool-1", input as never, undefined, undefined, { cwd } as ExtensionToolContext);
}

beforeEach(() => {
	// The stack retains at most one batch, so a single pop isolates each test.
	editBatchUndoStack.pop();
});

afterEach(async () => {
	await Promise.all(tempDirs.splice(0, tempDirs.length).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("edit-batch registration", () => {
	it("registers the edit-batch tool and the /undo-last builtin command", async () => {
		const dir = await createTempDir();

		expect(createToolDefinition("edit-batch", dir).name).toBe("edit-batch");
		expect(BUILTIN_SLASH_COMMANDS.map((command) => command.name)).toContain("undo-last");
	});
});

describe("edit-batch undo", () => {
	it("records the original contents on a normal tool call", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "note.txt"), "hello world", "utf8");
		const definition = createEditBatchToolDefinition(dir);

		const result = await executeWithCwd(definition, dir, {
			files: [{ path: "note.txt", edits: [{ oldText: "world", newText: "pi" }] }],
		});

		expect(result.details.dryRun).toBe(false);
		expect(await readFile(join(dir, "note.txt"), "utf8")).toBe("hello pi");
		expect(editBatchUndoStack.length).toBe(1);
	});

	it("/undo-last rolls the last batch back", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "note.txt"), "hello world", "utf8");
		const definition = createEditBatchToolDefinition(dir);

		await executeWithCwd(definition, dir, {
			files: [{ path: "note.txt", edits: [{ oldText: "world", newText: "pi" }] }],
		});
		const result = await undoLastEditBatch();

		expect(result).toEqual({ kind: "undone", filesRestored: [join(dir, "note.txt")] });
		expect(await readFile(join(dir, "note.txt"), "utf8")).toBe("hello world");
		expect(editBatchUndoStack.length).toBe(0);
	});

	it("/undo-last with an empty stack does not crash", async () => {
		await expect(undoLastEditBatch()).resolves.toEqual({ kind: "empty" });
		expect(editBatchUndoStack.length).toBe(0);
	});

	it("a dry run creates no undo point", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "note.txt"), "hello world", "utf8");
		const definition = createEditBatchToolDefinition(dir);

		await executeWithCwd(definition, dir, {
			files: [{ path: "note.txt", edits: [{ oldText: "world", newText: "pi" }] }],
			dryRun: true,
		});

		expect(await readFile(join(dir, "note.txt"), "utf8")).toBe("hello world");
		expect(editBatchUndoStack.length).toBe(0);
	});

	it("only the most recent batch is retained", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "note.txt"), "hello world", "utf8");
		const definition = createEditBatchToolDefinition(dir);

		await executeWithCwd(definition, dir, {
			files: [{ path: "note.txt", edits: [{ oldText: "world", newText: "pi" }] }],
		});
		await executeWithCwd(definition, dir, {
			files: [{ path: "note.txt", edits: [{ oldText: "pi", newText: "batch" }] }],
		});
		expect(editBatchUndoStack.length).toBe(1);

		await undoLastEditBatch();

		expect(await readFile(join(dir, "note.txt"), "utf8")).toBe("hello pi");
	});
});
