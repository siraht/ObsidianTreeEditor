# ObsidianTreeEditor.LinkedProperties

This contract describes the currently supported linked-property behavior. It governs the plugin's
Live Preview rails, local configuration, and frontmatter writes; Obsidian continues to govern the
underlying Markdown editor and filesystem permissions.

## Requirements

- `OTE-LP-001` A Markdown list row containing exactly one resolvable internal note link MUST show
  one property rail for that target; YAML frontmatter, fenced code, inline code, embeds, external
  links, unresolved links, and rows with zero or multiple valid targets MUST remain undecorated.
- `OTE-LP-002` The rail MUST expose configured text, finite-number, tri-state boolean, calendar
  date, enum, and multi-enum controls and MUST visibly distinguish unset, invalid, unknown-option,
  saving, saved, and failed states without relying only on color.
- `OTE-LP-003` A successful edit MUST change only the requested key in the linked note's
  frontmatter, MUST serialize writes per target note, MUST refresh every visible reference, and
  MUST be reversible through the plugin's last-change undo command.
- `OTE-LP-004` A rejected parse or failed write MUST leave the linked Markdown file unchanged,
  expose a recoverable error, and permit a later retry after the underlying problem is corrected.
- `OTE-LP-005` Users MUST be able to choose zero or more visible fields, their order, labels,
  types, unset rules, and enum options for the active source note without opening Obsidian Settings.
- `OTE-LP-006` Users MUST be able to place fields immediately after row text or in fixed columns at
  the logical row end. Aligned columns MUST remain keyboard focusable, horizontally scrollable,
  synchronized across visible rows, and stable across metadata-driven redraws.
- `OTE-LP-007` Source-note field/layout configuration MUST persist across restart, move with a
  renamed source note, and be removed when that source note is deleted. Target rename, deletion,
  and external frontmatter edits MUST refresh affected rails without rewriting the source note.
- `OTE-LP-008` Property controls MUST NOT capture ordinary Markdown typing, undo, indentation,
  folding, link navigation, drag behavior, Vim navigation, or IME composition. Focus restoration
  after a property write MUST NOT steal focus after the user has returned to Markdown.
- `OTE-LP-009` Keyboard-only and touch users MUST be able to open the chooser, operate every
  control, cancel or apply configuration, reach horizontally overflowing columns, and perceive
  accessible names, values, state, errors, and save status.
- `OTE-LP-010` On a 1,000-line document with 200 eligible rows, the extension SHOULD mount only
  visible-range rails and SHOULD produce no browser long task of 50 ms or more during ordinary
  typing in the controlled performance fixture.
- `OTE-LP-011` Plugin `data.json` values are untrusted persisted input. Unsupported field keys,
  layouts, schemas, kinds, options, and value shapes MUST be ignored or surfaced safely rather
  than crash the editor or mutate a note.
- `OTE-LP-012` The production bundle MUST use only published Obsidian and CodeMirror APIs, remain
  compatible with Obsidian 1.13.1 or newer, and contain no extracted proprietary Obsidian code.

## Boundaries

The plugin is local-first and has no account, network, privacy, billing, or cross-tenant permission
surface. Empty field selections are valid. Unknown enum values remain visible until explicitly
changed. No guarantee is made for every CommonMark escaping edge case; conservative exclusion is
preferred to attaching a rail to an ambiguous row.

## Verification and traceability

- **Feature identifier:** `ObsidianTreeEditor.LinkedProperties`
- **Gherkin:** `features/obsidiantreeeditor-linkedproperties.feature`
- **Manual QA:** `qa/procedures/obsidiantreeeditor-linkedproperties.md`
- **Automated evidence:** `src/**/*.test.ts`
- **Host evidence:** a disposable official Obsidian vault executed by the QA procedure
- **Rollback:** disable the candidate plugin and reload the prior public `main` bundle

## Related specifications

- None.
