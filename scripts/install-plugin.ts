import { access, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { THIRD_SPACE_PROFILES } from "../src/third-space-profiles.ts";

function argument(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index < 0 ? undefined : process.argv[index + 1];
}

const vault = resolve(argument("--vault") ?? "examples/third-space-ops-vault");
const root = resolve(import.meta.dir, "..");
const destination = join(vault, ".obsidian/plugins/tree-editor-linked-properties");
const bundleCss = await readFile(join(root, "dist/obsidian-tree-editor.css"), "utf8");
const productCss = await readFile(join(root, "styles.css"), "utf8");

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

await mkdir(destination, { recursive: true });
await Promise.all([
  copyFile(join(root, "dist/main.js"), join(destination, "main.js")),
  copyFile(join(root, "manifest.json"), join(destination, "manifest.json")),
  writeFile(
    join(destination, "styles.css"),
    `/* Bundled React Flow foundation. */\n${bundleCss}\n\n/* Tree Editor product styles. */\n${productCss}\n`,
    "utf8",
  ),
]);

const pluginData = join(destination, "data.json");
if (await exists(join(vault, ".third-space/manifest.json")) && !(await exists(pluginData))) {
  await writeFile(pluginData, `${JSON.stringify({
    schemas: [
      { key: "category", label: "Category", kind: "text", allowUnset: true },
      {
        key: "priority",
        label: "Priority",
        kind: "enum",
        allowUnset: true,
        options: ["P0", "P1", "P2", "P3"].map((value) => ({ value, label: value })),
      },
      { key: "hands_on_minutes", label: "🤙 Hands-on", kind: "number", allowUnset: true },
      { key: "elapsed_minutes", label: "🟰 Elapsed", kind: "number", allowUnset: true },
      { key: "season_start", label: "Season start", kind: "text", allowUnset: true },
      { key: "season_end", label: "Season end", kind: "text", allowUnset: true },
      { key: "action_kind", label: "Action", kind: "text", allowUnset: true },
      {
        key: "identity_status",
        label: "Identity",
        kind: "enum",
        allowUnset: false,
        options: ["resolved", "proposal"].map((value) => ({ value, label: value })),
      },
    ],
    noteFields: {},
    noteLayouts: Object.fromEntries(THIRD_SPACE_PROFILES.map((profile) => [profile.path, "table"])),
    defaultFields: ["category", "priority", "hands_on_minutes", "elapsed_minutes"],
  }, null, 2)}\n`, "utf8");
}

console.log(`Installed Tree Editor into ${destination}`);
