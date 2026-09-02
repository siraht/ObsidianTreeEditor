import { TFile, TFolder } from "obsidian";

export function markdownFilesBelow(root: TFolder): TFile[] {
  const files: TFile[] = [];
  collect(root, files);
  return files;
}

function collect(folder: TFolder, files: TFile[]): void {
  for (const child of folder.children) {
    if (child instanceof TFolder) collect(child, files);
    else if (child instanceof TFile && child.extension === "md") files.push(child);
  }
}
