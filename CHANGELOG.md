# Changelog

## 0.7.0 — 2026-09-02

- Add native `tree-dashboard` Markdown blocks with folder-scoped frontmatter filtering, grouping,
  explicit group order, and stable multi-key sorting. Dataview is not required.
- Add an exact Third Space Monday–Sunday projection with checklist inheritance, exclusions,
  hierarchy, day phases, configuration order, and optional local live-run ordering.
- Make visible dashboard fields immediately editable with the existing text, number, boolean,
  date, enum, multi-select, and calculation schemas; every occurrence refreshes together.
- Add an immediate in-dashboard configuration chooser, one-command weekly setup, empty-phase
  control, explicit inherited day overrides, and guarded earlier/later actions.
- Keep dashboard reads scoped to the configured folder or `Tasks`/`Checklists` plus one explicit
  vault-relative run-state path. The plugin remains offline and credential-free.
- Validate the production bundle in Obsidian 1.13.7 against the 164-task Third Space reference
  vault in Reading view, Live Preview, light/dark themes, a narrow pane, and repeated plugin reloads.

## 0.6.0 — 2026-08-13

- Add Task Canvas dependency, hierarchy, timeline, and manual layouts over canonical task notes.
- Add guarded Markdown-backed dependency editing, cycle prevention, persistent node positions,
  checklist/search filters, and configurable node indicators.
- Add the explicit preview/verify/publish workflow and reference Third Space operations vault.

## 0.5.1 — 2026-08-13

- Limit automatic property discovery to notes linked from the open source note instead of
  enumerating every Markdown file in the vault.
- Use Obsidian's document-aware element helpers throughout CodeMirror widgets.
- Replace broad `:has()` selectors with explicit state classes.
- Publish only Obsidian-supported release assets and attach GitHub build-provenance attestations.

## 0.5.0 — 2026-08-13

- Make field visibility, ordering, defaults, and alignment save immediately without Apply or
  Cancel buttons.
- Add safe, typed calculations over linked-note frontmatter with arithmetic, comparisons,
  boolean logic, aggregation, fallback, rounding, and text functions.
- Add virtual calculated fields that recompute live without writing any output to the note.
- Add saved calculated fields that automatically synchronize their output key in frontmatter.
- Add an accessible in-note calculation editor, dependency-cycle protection, visible formula
  errors, and write suppression for invalid results.
- Add community-plugin documentation, licensing, official Obsidian linting, and guarded release
  packaging.

## 0.4.0 — 2026-08-13

- Add per-note **After text** and **Aligned columns** field layouts to the in-note chooser.
- Add fixed spreadsheet-style columns pinned to the row end with synchronized horizontal overflow.
- Add keyboard-focusable rails, native scrollbars, Shift+wheel support, and layout toggle commands.
- Persist layout choices across restarts and source-note renames.
- Make the plugin subtree independently buildable with public CI and release workflows.

## 0.3.0 — 2026-08-13

- Add in-note field definition editing for labels, control types, enum options, and unset rules.
- Add searchable, ordered, note-scoped field visibility with row, command, and context-menu access.
- Add editable text, number, boolean, date, enum, and multi-enum controls.
- Add serialized frontmatter writes, live cross-view refresh, visible failure states, and one-step revert.
- Preserve control focus across metadata redraws without stealing focus after the user leaves.
- Add top-layer multi-select popovers, responsive/theme-native styling, and WCAG contrast fixes.
- Suppress false positives in YAML frontmatter and fenced code blocks.
- Validate against Obsidian 1.13.7, Outliner 4.10.2, Meta Bind 1.5.1, Vim mode, split panes,
  drag-and-drop, IME composition, touch emulation, dark mode, RTL, and the 1,000-line fixture.

## 0.2.0 — 2026-08-13

- Add the editable-control and mutation architecture.

## 0.1.0 — 2026-08-13

- Add the read-only linked-property rail spike.
