import { describe, expect, it } from "vitest";
import type { LinkResolver } from "./contracts.ts";
import { resolveSingleRowTarget } from "./link-target.ts";
import { parseListRow } from "./rows.ts";

describe("parseListRow", () => {
  it.each([
    "- [[Alpha]]",
    "  * [ ] [[Alpha|Alias]]",
    "1. [[Alpha#Heading]]",
    "12) [x] [[Alpha#^block]]",
    "> - [[Alpha]]"
  ])("recognizes list/checklist syntax in %s", (line) => {
    expect(parseListRow(line)?.links[0]?.linkPath).toBe("Alpha");
  });

  it("returns absolute row and link offsets", () => {
    const row = parseListRow("- before [[Target]] after", 100);
    expect(row).toMatchObject({ lineFrom: 100, lineTo: 125, markerFrom: 100, markerTo: 102 });
    expect(row?.links).toEqual([
      { linkPath: "Target", from: 109, to: 119, syntax: "wikilink" }
    ]);
  });

  it("recognizes relative Markdown note links and ignores external links, images, and embeds", () => {
    const row = parseListRow(
      "- [Local](../notes/Target%20Note.md#Part) [web](https://example.com) ![img](pic.png) ![[Embed]]"
    );
    expect(row?.links.map((link) => [link.syntax, link.linkPath])).toEqual([
      ["markdown", "../notes/Target Note.md"]
    ]);
  });

  it("does not treat links inside inline code as row targets", () => {
    const row = parseListRow("- `[[Example]]` then [[Real]]");
    expect(row?.links.map((link) => link.linkPath)).toEqual(["Real"]);
  });

  it.each(["paragraph [[Note]]", "# Heading [[Note]]", "-not a list [[Note]]"])(
    "rejects non-list line %s",
    (line) => expect(parseListRow(line)).toBeNull()
  );
});

describe("resolveSingleRowTarget", () => {
  const targets: Record<string, string> = {
    Alpha: "notes/Alpha.md",
    Beta: "notes/Beta.md"
  };
  const resolver: LinkResolver = {
    resolve(linkPath, sourcePath) {
      const path = targets[linkPath];
      return path === undefined ? null : { path, name: `${linkPath} from ${sourcePath}` };
    }
  };

  it("returns the source, target, line, and exact link association", () => {
    const row = parseListRow("- work on [[Alpha]]", 50);
    expect(row).not.toBeNull();
    expect(resolveSingleRowTarget(row!, "projects/Plan.md", resolver)).toEqual({
      association: {
        sourcePath: "projects/Plan.md",
        targetPath: "notes/Alpha.md",
        linkFrom: 60,
        linkTo: 69,
        lineFrom: 50,
        lineTo: 69
      },
      target: { path: "notes/Alpha.md", name: "Alpha from projects/Plan.md" }
    });
  });

  it("accepts exactly one resolvable link and rejects zero or multiple resolvable links", () => {
    const one = parseListRow("- [[Missing]] and [[Alpha]]")!;
    const none = parseListRow("- [[Missing]]")!;
    const multiple = parseListRow("- [[Alpha]] and [[Beta]]")!;
    expect(resolveSingleRowTarget(one, "Plan.md", resolver)?.target.path).toBe("notes/Alpha.md");
    expect(resolveSingleRowTarget(none, "Plan.md", resolver)).toBeNull();
    expect(resolveSingleRowTarget(multiple, "Plan.md", resolver)).toBeNull();
  });
});
