# Tree Editor Linked Properties

An Obsidian plugin that keeps the native Markdown editor intact while adding typed controls for
frontmatter in notes linked from list rows. It uses only published Obsidian APIs and open
CodeMirror 6 APIs; it contains no extracted Obsidian application code.

On a row containing exactly one resolvable wikilink or internal Markdown link, the plugin shows
the linked note and the fields selected for the current source note. Text, number, boolean,
date, enum, and multi-enum values are editable in place. Writes use
`FileManager.processFrontMatter()`, serialize per linked file, refresh every visible reference,
surface failures, and support a one-step plugin-level revert.

Choose visible fields without opening Obsidian Settings:

- click the subtle **Fields** button on any property rail;
- run **Tree Editor Linked Properties: Choose linked fields for this note**;
- or use **Choose linked fields for this note** in the editor context menu.

The searchable chooser is scoped to the current source note, detects frontmatter used by its
linked notes, supports keyboard-accessible ordering, and remains reachable when zero fields are
selected.

The same chooser also controls field alignment per source note:

- **After text** keeps the compact field rail immediately after each list item.
- **Aligned columns** reserves the right side of every eligible row, gives each selected field a
  consistent column, and synchronizes horizontal scrolling across rows when the columns overflow.

You can switch the active note immediately with **Toggle linked fields alignment for this note**
in the command palette or editor context menu. Aligned rails are keyboard-focusable, expose a
native horizontal scrollbar, and also support Shift+wheel scrolling.

Each field also has an **Edit** action in that chooser. It opens a compact in-note definition
editor for the display label, control type, whether the value may be cleared, and enumerated
options. Dropdown options use one line per stored value, optionally followed by `| Visible label`.
No Obsidian Settings navigation or manual JSON editing is required.

## Build and install

Install dependencies with `bun install`, then run `bun run typecheck`, `bun run test`, and
`bun run build`. Copy
`manifest.json`, `styles.css`, and `dist/main.js` into:

```text
<vault>/.obsidian/plugins/tree-editor-linked-properties/
```

Enable community plugins and then enable **Tree Editor Linked Properties**.

The built-in `status`, `priority`, `due`, `estimate`, and `done` definitions cover common task
frontmatter. Additional existing keys are discovered and conservatively typed from cached
frontmatter. Definitions created in the in-note editor are persisted in `data.json`; configured
types and enum options always take precedence over inference.
