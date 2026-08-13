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

function stripSubpath(linkText: string): string {
  const hash = linkText.indexOf("#");
  const block = linkText.indexOf("^");
  const boundaries = [hash, block].filter((position) => position >= 0);
  const end = Math.min(linkText.length, ...boundaries);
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
    return trimmed.split(/\s/u, 1)[0] as string;
  }
  return trimmed.slice(1).split(">", 1)[0] as string;
}

function isLocalDestination(destination: string): boolean {
  return !destination.startsWith("/") && !EXTERNAL_SCHEME.test(destination);
}

function markdownDestination(raw: string): string | null {
  const destination = rawMarkdownDestination(raw);
  if (!isLocalDestination(destination)) {
    return null;
  }
  const path = stripSubpath(decodeLinkPath(destination));
  return path === "" ? null : path;
}

function maskInlineCode(line: string): string {
  return line.replace(/(`+)(.*?)\1/g, (code) => "\0".repeat(code.length));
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

function isEligibleMatch(match: RegExpMatchArray, codeMask: string): boolean {
  const index = match.index as number;
  return match[1] !== "!" && codeMask[index] !== "\0";
}

function linkSpan(
  match: RegExpMatchArray,
  lineFrom: number,
  linkPath: string,
  syntax: LinkSpan["syntax"],
): LinkSpan {
  const index = match.index as number;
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
  codeMask: string,
): LinkSpan[] {
  const links: LinkSpan[] = [];
  for (const match of line.matchAll(WIKILINK)) {
    if (!isEligibleMatch(match, codeMask)) {
      continue;
    }
    const linkText = (match[2] as string).split("|", 1)[0] as string;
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
  codeMask: string,
): LinkSpan[] {
  const links: LinkSpan[] = [];
  for (const match of line.matchAll(MARKDOWN_LINK)) {
    if (!isEligibleMatch(match, codeMask)) {
      continue;
    }
    const linkPath = markdownDestination(match[2] as string);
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

  const codeMask = maskInlineCode(line);
  const links = [
    ...wikilinks(line, lineFrom, codeMask),
    ...markdownLinks(line, lineFrom, codeMask),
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
