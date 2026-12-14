import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExtensionToolContext } from "../src/core/extensions/types.ts";
import { DEFAULT_TOOL_NAMES } from "../src/core/settings-manager.ts";
import { createEditBatchToolDefinition } from "../src/core/tools/edit-batch.ts";
import { allToolNames, createAllToolDefinitions, createToolDefinition } from "../src/core/tools/index.ts";
import { createAllToolRenderers } from "../src/core/tools/renderers/index.ts";

// Record every write the tool performs, so dry-run can be proven to skip writeFile rather than
// merely leaving identical bytes behind.
const writtenPaths = vi.hoisted(() => [] as string[]);

vi.mock("fs/promises", async (importOriginal) => {
	const actual = await importOriginal<typeof import("fs/promises")>();
	return {
		...actual,
		writeFile: (...args: Parameters<typeof actual.writeFile>) => {
			writtenPaths.push(String(args[0]));
			return actual.writeFile(...args);
		},
	};
});

const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "pi-edit-batch-"));
	tempDirs.push(dir);
	return dir;
}

afterEach(async () => {
	writtenPaths.length = 0;
	await Promise.all(tempDirs.splice(0, tempDirs.length).map((dir) => rm(dir, { recursive: true, force: true })));
});

function executeWithCwd(definition: ReturnType<typeof createEditBatchToolDefinition>, cwd: string, input: unknown) {
	return definition.execute("tool-1", input as never, undefined, undefined, { cwd } as ExtensionToolContext);
}

describe("edit-batch schema", () => {
	it("takes files[].path plus files[].edits[] and an optional dryRun", () => {
		const definition = createEditBatchToolDefinition(process.cwd());
		const properties = definition.parameters.properties;

		expect(definition.name).toBe("edit-batch");
		expect(properties.files.maxItems).toBe(20);
		expect(properties.files.items.properties.path).toBeDefined();
		expect(properties.files.items.properties.edits.items.properties.oldText).toBeDefined();
		expect(properties.files.items.properties.edits.items.properties.newText).toBeDefined();
		expect(properties.dryRun).toBeDefined();
	});
});

describe("edit-batch apply", () => {
	it("writes every file and leaves untouched lines alone", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "a.ts"), "const FooBar = 1;\nconst keep = 0;\n", "utf8");
		await writeFile(join(dir, "b.ts"), "export class FooBar {}\n", "utf8");

		const definition = createEditBatchToolDefinition(dir);
		writtenPaths.length = 0;
		const result = await executeWithCwd(definition, dir, {
			files: [
				{ path: "a.ts", edits: [{ oldText: "FooBar = 1", newText: "BazQux = 2" }] },
				{ path: "b.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] },
			],
		});

		expect(writtenPaths).toEqual([join(dir, "a.ts"), join(dir, "b.ts")]);
		expect(await readFile(join(dir, "a.ts"), "utf8")).toBe("const BazQux = 2;\nconst keep = 0;\n");
		expect(await readFile(join(dir, "b.ts"), "utf8")).toBe("export class BazQux {}\n");
		expect(result.content).toEqual([{ type: "text", text: "Edited 2 of 2 file(s)." }]);
		expect(result.details?.files.map((file) => file.status)).toEqual(["written", "written"]);
		expect(result.details?.files[0]?.diff).toContain("-1 const FooBar = 1;");
	});

	it("applies several replacements inside one file in a single call", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "two.ts"), "const a = 'FooBar';\nconst keep = 0;\nconst b = 'FooBar';\n", "utf8");

		const definition = createEditBatchToolDefinition(dir);
		const result = await executeWithCwd(definition, dir, {
			files: [
				{
					path: "two.ts",
					edits: [
						{ oldText: "const a = 'FooBar'", newText: "const a = 'BazQux'" },
						{ oldText: "const b = 'FooBar'", newText: "const b = 'BazQux'" },
					],
				},
			],
		});

		expect(await readFile(join(dir, "two.ts"), "utf8")).toBe(
			"const a = 'BazQux';\nconst keep = 0;\nconst b = 'BazQux';\n",
		);
		expect(result.details?.files[0]?.status).toBe("written");
	});

	it("resolves relative paths against the tool context cwd", async () => {
		const dir = await createTempDir();
		const otherCwd = await createTempDir();
		await writeFile(join(dir, "c.ts"), "FooBar\n", "utf8");

		const definition = createEditBatchToolDefinition(otherCwd);
		await executeWithCwd(definition, dir, {
			files: [{ path: "c.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] }],
		});

		expect(await readFile(join(dir, "c.ts"), "utf8")).toBe("BazQux\n");
	});

	it("keeps CRLF line endings of untouched lines", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "crlf.txt"), "FooBar\r\nkeep\r\n", "utf8");

		const definition = createEditBatchToolDefinition(dir);
		await executeWithCwd(definition, dir, {
			files: [{ path: "crlf.txt", edits: [{ oldText: "FooBar", newText: "BazQux" }] }],
		});

		expect(await readFile(join(dir, "crlf.txt"), "utf8")).toBe("BazQux\r\nkeep\r\n");
	});
});

describe("edit-batch dry run", () => {
	it("returns the diff without touching any file", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "a.ts"), "FooBar\n", "utf8");

		const definition = createEditBatchToolDefinition(dir);
		const result = await executeWithCwd(definition, dir, {
			files: [{ path: "a.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] }],
			dryRun: true,
		});

		expect(await readFile(join(dir, "a.ts"), "utf8")).toBe("FooBar\n");
		expect(result.content).toEqual([{ type: "text", text: "Dry run: previewed 1 file(s), nothing was written." }]);
		expect(result.details?.dryRun).toBe(true);
		expect(result.details?.files[0]?.status).toBe("preview");
		expect(result.details?.files[0]?.diff).toContain("+1 BazQux");
	});

	it("never calls writeFile, even though it computes a diff", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "a.ts"), "FooBar\n", "utf8");

		const definition = createEditBatchToolDefinition(dir);
		writtenPaths.length = 0;
		const result = await executeWithCwd(definition, dir, {
			files: [{ path: "a.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] }],
			dryRun: true,
		});

		expect(writtenPaths).toEqual([]);
		expect(result.details?.files[0]?.diff).toContain("+1 BazQux");
	});
});

describe("edit-batch partial success", () => {
	it("writes matching files and reports the failed one without rolling back", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "a.ts"), "FooBar\n", "utf8");
		await writeFile(join(dir, "b.ts"), "nothing here\n", "utf8");

		const definition = createEditBatchToolDefinition(dir);
		const result = await executeWithCwd(definition, dir, {
			files: [
				{ path: "a.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] },
				{ path: "b.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] },
			],
		});

		expect(await readFile(join(dir, "a.ts"), "utf8")).toBe("BazQux\n");
		expect(await readFile(join(dir, "b.ts"), "utf8")).toBe("nothing here\n");
		expect(result.details?.files.map((file) => file.status)).toEqual(["written", "failed"]);
		expect(result.content?.[0]).toEqual({
			type: "text",
			text: expect.stringContaining("[b.ts] Could not find the exact text in b.ts."),
		});
	});

	it("reports a missing file as failed and keeps going", async () => {
		const dir = await createTempDir();
		await writeFile(join(dir, "a.ts"), "FooBar\n", "utf8");

		const definition = createEditBatchToolDefinition(dir);
		const result = await executeWithCwd(definition, dir, {
			files: [
				{ path: "missing.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] },
				{ path: "a.ts", edits: [{ oldText: "FooBar", newText: "BazQux" }] },
			],
		});

		expect(result.details?.files[0]?.status).toBe("failed");
		expect(result.details?.files[1]?.status).toBe("written");
		expect(await readFile(join(dir, "a.ts"), "utf8")).toBe("BazQux\n");
	});
});

describe("edit-batch registration", () => {
	it("is registered as a built-in tool", () => {
		expect(allToolNames.has("edit-batch")).toBe(true);
		expect(DEFAULT_TOOL_NAMES).toContain("edit-batch");
		expect(createToolDefinition("edit-batch", process.cwd()).name).toBe("edit-batch");
		expect(createAllToolDefinitions(process.cwd())["edit-batch"].name).toBe("edit-batch");
	});

	it("has a renderer entry so presentations can resolve it", () => {
		expect(createAllToolRenderers()["edit-batch"]).toBeDefined();
	});
});
