export function replaceDashboardCodeBlock(
  content: string,
  lineStart: number,
  replacement: string,
): string {
  const lines = content.split("\n");
  if (lines[lineStart]?.trim() !== "```tree-dashboard") {
    throw new Error("The dashboard block moved while its configuration window was open.");
  }
  const relativeEnd = lines
    .slice(lineStart + 1)
    .findIndex((line) => line.trim() === "```");
  if (relativeEnd < 0) throw new Error("The dashboard code block is missing its closing fence.");
  const lineEnd = lineStart + 1 + relativeEnd;
  lines.splice(lineStart, lineEnd - lineStart + 1, ...replacement.split("\n"));
  return lines.join("\n");
}
