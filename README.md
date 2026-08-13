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

## Calculated fields

Click **Fields**, then **New calculation** to add a read-only field whose value is computed from
the linked note's actual frontmatter. Choose one of two storage modes:

- **Virtual — display only** recalculates whenever the linked note changes and never creates the
  calculated key in its frontmatter.
- **Saved — keep output in frontmatter** displays the live result and automatically keeps the
  calculated field key synchronized in the linked note's YAML.

Formulas can reference simple keys directly (`hours * hourly_rate`) or keys containing spaces in
braces (`{hours worked} * rate`). They support arithmetic, comparisons, boolean operators, and
the functions `if`, `coalesce`, `round`, `min`, `max`, `sum`, `average`, `abs`, `ceil`, `floor`,
`length`, `concat`, `lower`, and `upper`. Formulas use a small purpose-built evaluator: arbitrary
JavaScript and property access are rejected. Invalid results remain visible as errors and are
never written; calculated-field dependency cycles are rejected when the definition is saved.

## Build and install

Install dependencies with `bun install`, then run `bun run typecheck`, `bun run test`, and
`bun run build`. Install the complete bundle, including React Flow's generated stylesheet, with:

```sh
bun run vault:install -- --vault /absolute/path/to/vault
```

This copies `manifest.json`, `dist/main.js`, and the combined generated/product `styles.css` into:

```text
<vault>/.obsidian/plugins/tree-editor-linked-properties/
```

Enable community plugins and then enable **Tree Editor Linked Properties**.

## Third Space Task Canvas

Open **Task Canvas** from the ribbon or command palette. The canvas reads canonical task and
checklist frontmatter directly from the vault and offers four compatible arrangements:

- **Dependency map** uses the guarded task and occurrence prerequisites.
- **Mind map** follows parent/subtask identity.
- **Timeline** places work by checklist target or availability time.
- **Manual canvas** preserves freeform positions.

Each node has a blue input port on the left and orange prerequisite port on the right. Drag from a
prerequisite's right port to a dependent task's left port to write the edge to Markdown. Deleting a
selected edge removes that exact frontmatter reference. Cycles, self-links, and duplicates are
rejected. Dragging a task pins its position; **Indicators** controls which operational fields appear
on every node. Checklist and text filters constrain the surface without changing the underlying
vault.

The built-in `status`, `priority`, `due`, `estimate`, and `done` definitions cover common task
frontmatter. Additional existing keys are discovered and conservatively typed from cached
frontmatter. Definitions created in the in-note editor are persisted in `data.json`; configured
types and enum options always take precedence over inference.

## Multi-select fields

Array-valued frontmatter is automatically detected as a **Multi-select** field. To create or
customize one without opening Obsidian Settings:

1. Click **Fields** on any linked-note property rail.
2. Select the frontmatter key, then click its **Configure** button.
3. Choose **Multi-select** and enter one stored value per line. Use
   `value | Visible label` when the displayed label should differ from the YAML value.
4. Save the control and apply the field selection to the source note.

The row control opens a checkbox picker. Every click saves immediately to the linked note as a YAML
array, and the picker stays open so several options can be changed in succession. Clearing every
checkbox removes the property when clearing is allowed. Existing values that are not in the
configured option list remain visible as unknown choices until explicitly removed.
