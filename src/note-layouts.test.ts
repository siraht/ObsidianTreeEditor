import { describe, expect, it } from "vitest";
import {
  layoutForNote,
  normalizeNoteLayouts,
  renameNoteLayout
} from "./note-layouts.ts";

describe("per-note linked field layouts", () => {
  it("normalizes only supported layouts and defaults to inline", () => {
    const layouts = normalizeNoteLayouts({
      "Board.md": "table",
      "Notes.md": "inline",
      "": "table",
      broken: "grid"
    });
    expect(layouts).toEqual({ "Board.md": "table", "Notes.md": "inline" });
    expect(layoutForNote("Board.md", layouts)).toBe("table");
    expect(layoutForNote("Unconfigured.md", layouts)).toBe("inline");
  });

  it("moves a note-specific layout when its source file is renamed", () => {
    const layouts = { "Old.md": "table" as const };
    expect(renameNoteLayout(layouts, "Old.md", "Folder/New.md")).toBe(true);
    expect(layouts).toEqual({ "Folder/New.md": "table" });
  });
});
