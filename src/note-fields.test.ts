import { describe, expect, it } from "vitest";
import type { PropertySchema } from "./contracts.ts";
import {
  inferPropertySchema,
  normalizeNoteFieldSelections,
  renameNoteFieldSelection,
  schemasForNote
} from "./note-fields.ts";

describe("note field selections", () => {
  const schemas: readonly PropertySchema[] = [
    { key: "status", label: "Status", kind: "text" },
    { key: "priority", label: "Priority", kind: "number" }
  ];

  it("normalizes persisted selections without duplicate keys", () => {
    expect(
      normalizeNoteFieldSelections({
        "Board.md": ["status", "status", "priority", 4, ""],
        broken: "status"
      })
    ).toEqual({ "Board.md": ["status", "priority"] });
  });

  it("preserves explicit order and supports an explicit empty selection", () => {
    expect(
      schemasForNote("Board.md", schemas, { "Board.md": ["priority", "status"] }, ["status"])
    ).toEqual([schemas[1], schemas[0]]);
    expect(schemasForNote("Empty.md", schemas, { "Empty.md": [] }, ["status"])).toEqual([]);
    expect(schemasForNote("Default.md", schemas, {}, ["status"])).toEqual([schemas[0]]);
  });

  it("moves a note-specific selection when the source file is renamed", () => {
    const selections = { "Old.md": ["status"] };
    expect(renameNoteFieldSelection(selections, "Old.md", "Folder/New.md")).toBe(true);
    expect(selections).toEqual({ "Folder/New.md": ["status"] });
  });
});

describe("inferPropertySchema", () => {
  it("infers boolean, number, date, list, and conservative text controls", () => {
    expect(inferPropertySchema("done", [true, false]).kind).toBe("boolean");
    expect(inferPropertySchema("estimate", [1, 2]).kind).toBe("number");
    expect(inferPropertySchema("due", ["2026-08-13"]).kind).toBe("date");
    expect(inferPropertySchema("owners", [["Ada"], ["Linus"]])).toMatchObject({
      kind: "multi-enum",
      options: [
        { value: "Ada", label: "Ada" },
        { value: "Linus", label: "Linus" }
      ]
    });
    expect(inferPropertySchema("title", ["one", "two"]).kind).toBe("text");
  });
});
