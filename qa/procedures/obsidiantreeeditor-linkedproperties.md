# QA procedure: ObsidianTreeEditor.LinkedProperties

## Procedure metadata

- **Procedure ID:** `QA-OTE-LP-001`
- **Version:** 1
- **Status:** active method; execution result recorded separately
- **Owner:** `@siraht`
- **Independent reviewer:** required for this high-assurance audit
- **Feature specification:** `ObsidianTreeEditor.LinkedProperties`
- **Risk profile:** high assurance
- **Cadence:** candidate changes affecting production code, tests, dependencies, or release behavior
- **Last method review:** 2026-08-13

## Purpose

Detect integration failures that jsdom cannot: CodeMirror placement, native editor interference,
Obsidian frontmatter mutation, metadata redraw, focus, scroll geometry, accessibility semantics,
restart persistence, and rollback to ordinary readable Markdown.

## Controlled environment

Use a fresh official Obsidian 1.13.7 or newer desktop package, Xvfb display, isolated user-data
directory, and disposable vault. Install the exact candidate `dist/main.js`, `manifest.json`, and
`styles.css`. The fixture contains a source note with valid, missing, ambiguous, long, fenced, and
inline-code rows plus linked notes covering every supported field kind. Use no real vault data.

Missing binaries, plugin-load failures, blocked browser automation, or unavailable evidence are
**blocked**, never passed. Stop on any source-note rewrite, unrelated frontmatter change, malformed
output, uncaught console error, or inability to restore the fixture.

## Cases

| ID     | Action                                                                                  | Exact expected result                                                                                                                              |
| ------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| QA-001 | Open the fixture in Live Preview.                                                       | Only rows with one resolvable target receive one rail; native Markdown remains editable.                                                           |
| QA-002 | Exercise text, number, boolean, date, enum, and multi-enum controls.                    | Only the requested target key changes and every repeated reference refreshes.                                                                      |
| QA-003 | Trigger invalid input, malformed YAML, an unknown enum option, and target deletion.     | Protected files stay unchanged where the write fails; errors remain visible and recoverable.                                                       |
| QA-004 | Issue rapid same-target writes, then invoke plugin undo.                                | Writes settle in request order and undo restores the exact previous value.                                                                         |
| QA-005 | Choose zero fields, reorder fields, configure an enum, and restore defaults.            | Configuration applies only to the source note and remains reachable with zero fields.                                                              |
| QA-006 | Switch after-text/aligned layouts and narrow the viewport.                              | Columns share coordinates and scroll offset; overflow remains keyboard and touch reachable.                                                        |
| QA-007 | Type, undo, indent, fold, drag, navigate links/Vim, and compose IME text.               | Native editor behavior works and rails retain correct row/target association.                                                                      |
| QA-008 | Edit a focused property, then move focus to Markdown before redraw.                     | Redraw preserves active control focus only while appropriate and never steals Markdown focus.                                                      |
| QA-009 | Rename/delete source and target notes and edit frontmatter externally.                  | Configuration and rails refresh according to `OTE-LP-007`; source Markdown is not rewritten.                                                       |
| QA-010 | Cold-restart Obsidian, inspect accessibility tree and console, then disable the plugin. | Configuration persists, controls have names/roles/states, no plugin errors appear, and all notes remain ordinary readable Markdown after rollback. |
| QA-011 | Create virtual and saved calculations, then change their input frontmatter.             | Both displays recompute; the virtual output key stays absent; only the saved output key synchronizes; invalid formulas never write.                 |

## Evidence and cleanup

Record candidate revision, Obsidian/plugin versions, structured DOM/geometry assertions, console and
page errors, exact before/after Markdown, restart result, accessibility findings, and rollback
result under `.aqg/manual/`. Delete the disposable application, user-data directory, and vault
after evidence is copied. Never retain real secrets or personal data.

Allowed results are `pass`, `fail`, `blocked`, and `inapplicable`; any missing expected result or
contradictory evidence is `fail`. This procedure is inapplicable only to documentation-only changes
that cannot affect source, tests, dependencies, build output, or runtime styling.
