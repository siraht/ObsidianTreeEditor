# Obsidian Tree Editor product context

This project keeps durable product intent beside the code. Active specifications under `feature-spec/` describe implemented behavior that must remain true. Files prefixed with `TODO.` describe intended behavior that is not yet active. Before changing behavior, resolve the most specific applicable active specification and its parent requirements. A mismatch between an active specification, tests, and implementation is a defect; do not silently weaken the specification.

## Product and users

Obsidian Tree Editor is a local-first Obsidian community plugin for people who organize work as
Markdown lists. It preserves Obsidian's native Live Preview editor while placing editable controls
for linked notes' frontmatter on the same list rows.

## Surfaces and invariants

- The runtime surface is Obsidian Live Preview on desktop and mobile-compatible builds.
- The data surface is frontmatter in local Markdown notes linked from eligible list rows.
- Native Markdown typing, undo, folding, indentation, navigation, drag behavior, Vim mode, and IME
  composition remain owned by Obsidian.
- A property write changes only the selected linked-note key, reports failure, and remains undoable.
- Per-note fields and inline/table layout remain accessible without opening Obsidian Settings.
- The plugin has no account, network, analytics, or multi-user authorization boundary.

## Feature namespaces

- `ObsidianTreeEditor.LinkedProperties` — row eligibility, controls, safe writes, per-note
  configuration, layouts, refresh, recovery, accessibility, and native-editor compatibility.
