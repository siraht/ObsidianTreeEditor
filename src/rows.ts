export interface LinkSpan {
  linkPath: string;
  from: number;
  to: number;
  syntax: "wikilink" | "markdown";
}

export interface ListRowLinks {
  lineFrom: number;
  lineTo: number;
  markerFrom: number;
  markerTo: number;
  links: LinkSpan[];
}

const WIKILINK = /(!?)\[\[([^\]\n]+)\]\]/g;
const MARKDOWN_LINK = /(!?)\[[^\]\n]*\]\(([^)\n]+)\)/g;
const EXTERNAL_SCHEME = /^[a-z][a-z\d+.-]*:/i;
const LIST_TOKEN = /^(?:[-+*]|\d+[.)])[ \t]+/;
const TASK_TOKEN = /^\[[ xX]\][ \t]+/;

interface Range {
  from: number;
  to: number;
}

function stripSubpath(linkText: string): string {
  const hash = linkText.indexOf("#");
  const block = linkText.indexOf("^");
  const boundaries = [hash, block].filter((position) => position >= 0);
  const end =
    boundaries.length === 0 ? linkText.length : Math.min(...boundaries);
  return linkText.slice(0, end).trim();
}

function decodeLinkPath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function rawMarkdownDestination(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("<")) {
    return trimmed.match(/^\S+/)?.[0] ?? "";
  }
  const closingBracket = trimmed.indexOf(">");
  return trimmed.slice(1, closingBracket >= 0 ? closingBracket : undefined);
}

function isLocalDestination(destination: string): boolean {
  return (
    destination !== "" &&
    !destination.startsWith("#") &&
    !destination.startsWith("/") &&
    !EXTERNAL_SCHEME.test(destination)
  );
}

function markdownDestination(raw: string): string | null {
  const destination = rawMarkdownDestination(raw);
  if (!isLocalDestination(destination)) {
    return null;
  }
  const path = stripSubpath(decodeLinkPath(destination));
  return path === "" ? null : path;
}

function inlineCodeRanges(line: string): Range[] {
  const ranges: Range[] = [];
  for (const match of line.matchAll(/(`+)(.*?)\1/g)) {
    ranges.push({ from: match.index, to: match.index + match[0].length });
  }
  return ranges;
}

function insideRange(position: number, ranges: readonly Range[]): boolean {
  return ranges.some((range) => position >= range.from && position < range.to);
}

function skipWhitespace(line: string, start: number): number {
  let cursor = start;
  while (line[cursor] === " " || line[cursor] === "\t") {
    cursor += 1;
  }
  return cursor;
}

function listMarkerLength(line: string): number | null {
  let cursor = skipWhitespace(line, 0);
  while (line[cursor] === ">") {
    cursor = skipWhitespace(line, cursor + 1);
  }
  const listToken = line.slice(cursor).match(LIST_TOKEN)?.[0];
  if (listToken === undefined) {
    return null;
  }
  cursor += listToken.length;
  return cursor + (line.slice(cursor).match(TASK_TOKEN)?.[0].length ?? 0);
}

function isEligibleMatch(
  match: RegExpMatchArray,
  markerLength: number,
  codeRanges: readonly Range[],
): boolean {
  const index = match.index ?? 0;
  return (
    index >= markerLength && match[1] !== "!" && !insideRange(index, codeRanges)
  );
}

function linkSpan(
  match: RegExpMatchArray,
  lineFrom: number,
  linkPath: string,
  syntax: LinkSpan["syntax"],
): LinkSpan {
  const index = match.index ?? 0;
  return {
    linkPath,
    from: lineFrom + index,
    to: lineFrom + index + match[0].length,
    syntax,
  };
}

function wikilinks(
  line: string,
  lineFrom: number,
  markerLength: number,
  codeRanges: readonly Range[],
): LinkSpan[] {
  const links: LinkSpan[] = [];
  for (const match of line.matchAll(WIKILINK)) {
    if (!isEligibleMatch(match, markerLength, codeRanges)) {
      continue;
    }
    const linkText = (match[2] ?? "").split("|", 1)[0]?.trim() ?? "";
    const linkPath = stripSubpath(linkText);
    if (linkPath !== "") {
      links.push(linkSpan(match, lineFrom, linkPath, "wikilink"));
    }
  }
  return links;
}

function markdownLinks(
  line: string,
  lineFrom: number,
  markerLength: number,
  codeRanges: readonly Range[],
): LinkSpan[] {
  const links: LinkSpan[] = [];
  for (const match of line.matchAll(MARKDOWN_LINK)) {
    if (!isEligibleMatch(match, markerLength, codeRanges)) {
      continue;
    }
    const linkPath = markdownDestination(match[2] ?? "");
    if (linkPath !== null) {
      links.push(linkSpan(match, lineFrom, linkPath, "markdown"));
    }
  }
  return links;
}

export function parseListRow(line: string, lineFrom = 0): ListRowLinks | null {
  const markerLength = listMarkerLength(line);
  if (markerLength === null) {
    return null;
  }

  const codeRanges = inlineCodeRanges(line);
  const links = [
    ...wikilinks(line, lineFrom, markerLength, codeRanges),
    ...markdownLinks(line, lineFrom, markerLength, codeRanges),
  ];
  links.sort((left, right) => left.from - right.from);
  return {
    lineFrom,
    lineTo: lineFrom + line.length,
    markerFrom: lineFrom,
    markerTo: lineFrom + markerLength,
    links,
  };
}
