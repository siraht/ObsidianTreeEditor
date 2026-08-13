import type { PropertyKind, PropertySchema } from "./contracts.ts";

export type NoteFieldSelections = Readonly<Record<string, readonly string[]>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeNoteFieldSelections(raw: unknown): Record<string, string[]> {
  if (!isRecord(raw)) {
    return {};
  }
  const normalized: Record<string, string[]> = {};
  for (const [sourcePath, value] of Object.entries(raw)) {
    if (sourcePath.trim() === "" || !Array.isArray(value)) {
      continue;
    }
    normalized[sourcePath] = [
      ...new Set(
        value.filter(
          (entry): entry is string => typeof entry === "string" && entry.trim() !== ""
        )
      )
    ];
  }
  return normalized;
}

export function schemasForNote(
  sourcePath: string,
  schemas: readonly PropertySchema[],
  selections: NoteFieldSelections,
  defaultKeys: readonly string[]
): PropertySchema[] {
  const selected = selections[sourcePath] ?? defaultKeys;
  const byKey = new Map(schemas.map((schema) => [schema.key, schema]));
  return selected.flatMap((key) => {
    const schema = byKey.get(key);
    return schema === undefined ? [] : [schema];
  });
}

export function renameNoteFieldSelection(
  selections: Record<string, string[]>,
  oldPath: string,
  newPath: string
): boolean {
  const fields = selections[oldPath];
  if (fields === undefined || oldPath === newPath) {
    return false;
  }
  selections[newPath] = fields;
  delete selections[oldPath];
  return true;
}

export function inferPropertySchema(key: string, values: readonly unknown[]): PropertySchema {
  const present = values.filter((value) => value !== undefined && value !== null && value !== "");
  let kind: PropertyKind = "text";
  if (present.length > 0 && present.every((value) => typeof value === "boolean")) {
    kind = "boolean";
  } else if (present.length > 0 && present.every((value) => typeof value === "number")) {
    kind = "number";
  } else if (
    present.length > 0 &&
    present.every(
      (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    )
  ) {
    kind = "date";
  } else if (
    present.length > 0 &&
    present.every(
      (value) => Array.isArray(value) && value.every((entry) => typeof entry === "string")
    )
  ) {
    kind = "multi-enum";
  }

  const schema: PropertySchema = {
    key,
    label: key,
    kind,
    allowUnset: true
  };
  if (kind === "multi-enum") {
    schema.options = [...new Set(present.flatMap((value) => value as string[]))].map(
      (value) => ({ value, label: value })
    );
  }
  return schema;
}
