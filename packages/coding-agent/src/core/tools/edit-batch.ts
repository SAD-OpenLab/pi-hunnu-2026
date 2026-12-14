import { Type, type Static } from "typebox";
const editBatchSchema = Type.Object({
  edits: Type.Array(
    Type.Object({
      path: Type.String({ description: "要修改的文件路径" }),
      content: Type.String({ description: "修改后的完整新内容" })
    })
  ),
  dryRun: Type.Optional(Type.Boolean({ description: "仅预览，不写入" }))
});

type EditBatchInput = Static<typeof editBatchSchema>;