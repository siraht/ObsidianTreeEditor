// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-001
// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-008

import { describe, expect, it } from "vitest";
import { parseListRow } from "./rows.ts";

describe("Gauntlet row parser regressions", () => {
  it("is deterministic across repeated calls with global link patterns", () => {
    const line = "- [[Alpha]] and [Beta](Beta.md)";
    const first = parseListRow(line);
    const second = parseListRow(line);
    expect(second).toEqual(first);
    expect(first?.links.map((link) => link.linkPath)).toEqual([
      "Alpha",
      "Beta.md",
    ]);
  });

  it("ignores multiple inline-code spans without hiding real links between them", () => {
    const row = parseListRow(
      "- `[[Hidden]]` [[Visible]] ``[also hidden](No.md)``",
    );
    expect(row?.links.map((link) => link.linkPath)).toEqual(["Visible"]);
  });

  it("keeps malformed encoded destinations visible to the resolver instead of throwing", () => {
    const row = parseListRow("- [damaged](Bad%ZZNote.md)");
    expect(row?.links.map((link) => link.linkPath)).toEqual(["Bad%ZZNote.md"]);
  });

  it("scans nested blockquote and checklist markers without a nested regular expression", () => {
    const row = parseListRow(" \t> > 12) [X] [[Task]]", 20);
    expect(row?.markerTo).toBe(34);
    expect(row?.links[0]).toMatchObject({ linkPath: "Task", from: 34 });
  });
});
