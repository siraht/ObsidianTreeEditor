export type LinkedFieldsLayout = "inline" | "table";

export type NoteLayouts = Readonly<Record<string, LinkedFieldsLayout>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeNoteLayouts(raw: unknown): Record<string, LinkedFieldsLayout> {
  if (!isRecord(raw)) {
    return {};
  }
  const normalized: Record<string, LinkedFieldsLayout> = {};
  for (const [sourcePath, layout] of Object.entries(raw)) {
    if (sourcePath.trim() !== "" && (layout === "inline" || layout === "table")) {
      normalized[sourcePath] = layout;
    }
  }
  return normalized;
}

export function layoutForNote(sourcePath: string, layouts: NoteLayouts): LinkedFieldsLayout {
  return layouts[sourcePath] ?? "inline";
}

export function renameNoteLayout(
  layouts: Record<string, LinkedFieldsLayout>,
  oldPath: string,
  newPath: string
): boolean {
  const layout = layouts[oldPath];
  if (layout === undefined || oldPath === newPath) {
    return false;
  }
  layouts[newPath] = layout;
  delete layouts[oldPath];
  return true;
}
