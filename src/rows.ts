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

const LIST_MARKER = /^(\s*(?:>\s*)*)(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;
const WIKILINK = /(!?)\[\[([^\]\n]+)\]\]/g;
const MARKDOWN_LINK = /(!?)\[[^\]\n]*\]\(([^)\n]+)\)/g;
const EXTERNAL_SCHEME = /^[a-z][a-z\d+.-]*:/i;

function stripSubpath(linkText: string): string {
  const hash = linkText.indexOf("#");
  const block = linkText.indexOf("^");
  const boundaries = [hash, block].filter((position) => position >= 0);
  const end = boundaries.length === 0 ? linkText.length : Math.min(...boundaries);
  return linkText.slice(0, end).trim();
}

function decodeLinkPath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function markdownDestination(raw: string): string | null {
  const trimmed = raw.trim();
  const destination = trimmed.startsWith("<")
    ? trimmed.slice(1, trimmed.indexOf(">") >= 0 ? trimmed.indexOf(">") : undefined)
    : (trimmed.match(/^\S+/)?.[0] ?? "");
  if (
    destination === "" ||
    destination.startsWith("#") ||
    destination.startsWith("/") ||
    EXTERNAL_SCHEME.test(destination)
  ) {
    return null;
  }
  const path = stripSubpath(decodeLinkPath(destination));
  return path === "" ? null : path;
}

function inlineCodeRanges(line: string): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = [];
  const matcher = /(`+)(.*?)\1/g;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(line)) !== null) {
    ranges.push({ from: match.index, to: match.index + match[0].length });
  }
  return ranges;
}

function insideRange(position: number, ranges: readonly { from: number; to: number }[]): boolean {
  return ranges.some((range) => position >= range.from && position < range.to);
}

export function parseListRow(line: string, lineFrom = 0): ListRowLinks | null {
  const marker = LIST_MARKER.exec(line);
  if (marker === null) {
    return null;
  }

  const codeRanges = inlineCodeRanges(line);
  const links: LinkSpan[] = [];
  let match: RegExpExecArray | null;

  WIKILINK.lastIndex = marker[0].length;
  while ((match = WIKILINK.exec(line)) !== null) {
    if (match[1] === "!" || insideRange(match.index, codeRanges)) {
      continue;
    }
    const linkText = (match[2] ?? "").split("|", 1)[0]?.trim() ?? "";
    const linkPath = stripSubpath(linkText);
    if (linkPath !== "") {
      links.push({
        linkPath,
        from: lineFrom + match.index,
        to: lineFrom + match.index + match[0].length,
        syntax: "wikilink"
      });
    }
  }

  MARKDOWN_LINK.lastIndex = marker[0].length;
  while ((match = MARKDOWN_LINK.exec(line)) !== null) {
    if (match[1] === "!" || insideRange(match.index, codeRanges)) {
      continue;
    }
    const linkPath = markdownDestination(match[2] ?? "");
    if (linkPath !== null) {
      links.push({
        linkPath,
        from: lineFrom + match.index,
        to: lineFrom + match.index + match[0].length,
        syntax: "markdown"
      });
    }
  }

  links.sort((left, right) => left.from - right.from);
  return {
    lineFrom,
    lineTo: lineFrom + line.length,
    markerFrom: lineFrom,
    markerTo: lineFrom + marker[0].length,
    links
  };
}
