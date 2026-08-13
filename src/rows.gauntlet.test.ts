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

  it("keeps list and task markers anchored and consumes all marker whitespace", () => {
    expect(parseListRow("prefix - [[Task]]")).toBeNull();
    expect(parseListRow("-  [[Task]]")?.markerTo).toBe(3);
    expect(parseListRow("- [ ]   [[Task]]")?.markerTo).toBe(8);
    expect(parseListRow("- prefix [ ] [[Task]]")?.markerTo).toBe(2);
  });

  it("accepts local Markdown destinations while rejecting empty, rooted, and external ones", () => {
    const row = parseListRow(
      "- [empty]( ) [heading](#Part) [root](/Task.md) [web](http://example.com) " +
        "[punctuation](a!:Task.md) [nested](folder/http:Task.md)",
    );
    expect(row?.links.map((link) => link.linkPath)).toEqual([
      "a!:Task.md",
      "folder/http:Task.md",
    ]);
  });

  it("normalizes angle-bracket, titled, spaced, and subpath destinations", () => {
    const row = parseListRow(
      '- [angle](<Folder/One.md> "title") [spaced](   Folder/Two.md "title") ' +
        "[loose](<Folder/Loose.md) [[ Alpha #Section ]] [[#Only-a-heading]]",
    );
    expect(row?.links.map((link) => link.linkPath)).toEqual([
      "Folder/One.md",
      "Folder/Two.md",
      "Folder/Loose.md",
      "Alpha",
    ]);
  });

  it("preserves source order and the exact boundaries around inline code", () => {
    const row = parseListRow(
      "- `[[Hidden]]`[First](First.md)[[Second]] `tail`[[Third]]",
    );
    expect(row?.links.map((link) => link.linkPath)).toEqual([
      "First.md",
      "Second",
      "Third",
    ]);
  });
});
