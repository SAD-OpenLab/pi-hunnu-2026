import { Box, Container, Spacer, Text } from "@earendil-works/pi-tui";
import { renderDiff } from "../../../modes/interactive/components/diff.ts";
import type { Theme } from "../../../modes/interactive/theme/theme.ts";
import type { ToolDefinition } from "../../extensions/types.ts";
import {
  computeEditsDiff,
  type Edit,
  type EditDiffError,
  type EditDiffResult,
} from "../edit-diff.ts";
import { renderToolPath } from "../render-utils.ts";

/** Per-file preview result after computeEditsDiff. */
type BatchFilePreview = {
  path: string;
  preview: EditDiffResult | EditDiffError;
  addedLines?: number;
  removedLines?: number;
};

/** Aggregated preview across all files. */
type BatchPreview = {
  files: BatchFilePreview[];
  totalAdd: number;
  totalDel: number;
};

type EditBatchArgs = {
  files?: Array<{ path: string; edits: Edit[] }>;
  dryRun?: boolean;
};

type EditBatchRenderState = {
  callComponent?: EditBatchCallRenderComponent;
};

type EditBatchCallRenderComponent = Box & {
  preview?: BatchPreview;
  previewArgsKey?: string;
  previewPending?: boolean;
};

function createEditBatchCallRenderComponent(): EditBatchCallRenderComponent {
  return Object.assign(new Box(1, 1, (text: string) => text), {
    preview: undefined as BatchPreview | undefined,
    previewArgsKey: undefined as string | undefined,
    previewPending: false,
  });
}

function getEditBatchCallRenderComponent(
  state: EditBatchRenderState,
  lastComponent: unknown,
): EditBatchCallRenderComponent {
  if (lastComponent instanceof Box) {
    const component = lastComponent as EditBatchCallRenderComponent;
    state.callComponent = component;
    return component;
  }
  if (state.callComponent) {
    return state.callComponent;
  }
  const component = createEditBatchCallRenderComponent();
  state.callComponent = component;
  return component;
}

function computeLineDelta(diff: string): { add: number; del: number } {
  let add = 0;
  let del = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) add++;
    if (line.startsWith("-") && !line.startsWith("---")) del++;
  }
  return { add, del };
}

async function computeBatchPreview(
  files: Array<{ path: string; edits: Edit[] }>,
  cwd: string,
): Promise<BatchPreview> {
  const results = await Promise.all(
    files.map(async (f) => {
      const preview = await computeEditsDiff(f.path, f.edits, cwd);
      const r: BatchFilePreview = { path: f.path, preview };
      if (!("error" in preview)) {
        const { add, del } = computeLineDelta(preview.diff);
        r.addedLines = add;
        r.removedLines = del;
      }
      return r;
    }),
  );
  let totalAdd = 0;
  let totalDel = 0;
  for (const r of results) {
    if (!("error" in r.preview)) {
      totalAdd += r.addedLines ?? 0;
      totalDel += r.removedLines ?? 0;
    }
  }
  return { files: results, totalAdd, totalDel };
}

function formatHeader(preview: BatchPreview | undefined, theme: Theme): string {
  const count = preview?.files.length ?? 0;
  if (!preview) {
    return theme.fg("toolTitle", theme.bold(`edit-batch · ${count} 个文件`));
  }
  return theme.fg(
    "toolTitle",
    theme.bold(
      `edit-batch · ${count} 个文件，+${preview.totalAdd} -${preview.totalDel}`,
    ),
  );
}

function fileStatusSymbol(p: BatchFilePreview): string {
  if ("error" in p.preview) return "✗";
  const add = p.addedLines ?? 0;
  const del = p.removedLines ?? 0;
  if (add === 0 && del === 0) return "⚠";
  return "✓";
}

function fileStatusColor(
  p: BatchFilePreview,
  theme: Theme,
): (text: string) => string {
  if ("error" in p.preview) return (t: string) => theme.fg("error", t);
  const add = p.addedLines ?? 0;
  const del = p.removedLines ?? 0;
  if (add === 0 && del === 0)
    return (t: string) => theme.fg("warning" in theme ? "warning" : "error", t);
  return (t: string) =>
    theme.fg("success" in theme ? "success" : "toolTitle", t);
}

function buildComponent(
  component: EditBatchCallRenderComponent,
  _args: EditBatchArgs | undefined,
  theme: Theme,
  cwd: string,
  outputPad: number,
): EditBatchCallRenderComponent {
  component.setPaddingX(outputPad);
  component.clear();
  component.addChild(new Text(formatHeader(component.preview, theme), 0, 0));

  if (!component.preview) {
    return component;
  }

  const bodyLines: string[] = [];
  for (const f of component.preview.files) {
    const sym = fileStatusSymbol(f);
    const color = fileStatusColor(f, theme);
    const path = renderToolPath(f.path, theme, cwd);
    if ("error" in f.preview) {
      bodyLines.push(
        `  ${color(sym)} ${path}  ——  ${theme.fg("error", f.preview.error)}`,
      );
    } else {
      bodyLines.push(
        `  ${color(sym)} ${path}  +${f.addedLines ?? 0} -${f.removedLines ?? 0}`,
      );
    }
  }
  component.addChild(new Spacer(1));
  component.addChild(new Text(bodyLines.join("\n"), 0, 0));

  // Expand details for each file below the summary
  for (const f of component.preview.files) {
    if ("error" in f.preview) continue;
    component.addChild(new Spacer(1));
    component.addChild(
      new Text(
        theme.fg("toolTitle", `─── ${renderToolPath(f.path, theme, cwd)} ───`),
        0,
        0,
      ),
    );
    component.addChild(
      new Text(renderDiff(f.preview.diff, { filePath: f.path }), 0, 0),
    );
  }
  return component;
}

export const editBatchRenderers: Pick<
  ToolDefinition<any, any>,
  "renderCall" | "renderResult"
> = {
  renderCall(args, theme, context) {
    const component = getEditBatchCallRenderComponent(
      context.state,
      context.lastComponent,
    );
    const typedArgs = args as EditBatchArgs | undefined;
    const files = typedArgs?.files ?? [];
    const argsKey = JSON.stringify(files);

    if (component.previewArgsKey !== argsKey) {
      component.preview = undefined;
      component.previewArgsKey = argsKey;
      component.previewPending = false;
    }

    if (
      context.argsComplete &&
      files.length > 0 &&
      !component.preview &&
      !component.previewPending
    ) {
      component.previewPending = true;
      const requestKey = argsKey;
      void computeBatchPreview(files, context.cwd).then((preview) => {
        if (component.previewArgsKey === requestKey) {
          component.preview = preview;
          component.previewPending = false;
          context.invalidate();
        }
      });
    }

    return buildComponent(
      component,
      typedArgs,
      theme,
      context.cwd,
      context.outputPad,
    );
  },
  renderResult(_result, _options, theme, context) {
    const callComponent = context.state.callComponent;
    if (!callComponent) {
      const container =
        (context.lastComponent as Container | undefined) ?? new Container();
      container.clear();
      return container;
    }
    buildComponent(
      callComponent,
      context.args as EditBatchArgs | undefined,
      theme,
      context.cwd,
      context.outputPad,
    );
    const container =
      (context.lastComponent as Container | undefined) ?? new Container();
    container.clear();
    return container;
  },
};
