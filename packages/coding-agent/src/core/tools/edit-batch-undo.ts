// Undo stack for the edit-batch tool: remembers file contents before the most recent batch.
import { writeFile } from "node:fs/promises";

/** Content each touched file had before the batch, keyed by absolute path. */
export interface EditBatchSnapshot {
	readonly files: ReadonlyMap<string, string>;
}

/** Stack of edit-batch snapshots; only the most recent batch is retained. */
export class EditBatchUndoStack {
	private readonly entries: EditBatchSnapshot[] = [];

	/** Record a batch, discarding older history so /undo-last only reverts the last batch. */
	push(snapshot: EditBatchSnapshot): void {
		this.entries.length = 0;
		this.entries.push(snapshot);
	}

	/** Remove and return the newest snapshot, or undefined when the stack is empty. */
	pop(): EditBatchSnapshot | undefined {
		return this.entries.pop();
	}

	/** Number of snapshots available to undo. */
	get length(): number {
		return this.entries.length;
	}
}

/** Process-wide stack shared by the edit-batch tool and the /undo-last command. */
export const editBatchUndoStack = new EditBatchUndoStack();

/** Result of an undo attempt; empty stacks are reported, not treated as errors. */
export type UndoLastResult = { kind: "undone"; filesRestored: string[] } | { kind: "empty" };

/** Restore the most recent batch, or report an empty stack without throwing. */
export async function undoLastEditBatch(stack: EditBatchUndoStack = editBatchUndoStack): Promise<UndoLastResult> {
	const snapshot = stack.pop();
	if (!snapshot) return { kind: "empty" };

	const filesRestored: string[] = [];
	for (const [absolutePath, content] of snapshot.files) {
		await writeFile(absolutePath, content, "utf-8");
		filesRestored.push(absolutePath);
	}
	return { kind: "undone", filesRestored };
}
