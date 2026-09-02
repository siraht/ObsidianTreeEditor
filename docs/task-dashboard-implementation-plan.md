# Task Dashboard implementation plan

Status: complete

Started: 2026-09-01

Branch: `agent/task-dashboard`

## Outcome

Add a native Obsidian dashboard that can gather task notes, group them by frontmatter or Third Space checklist phase, sort them deterministically, and edit their source metadata without leaving the dashboard. A change to a task note must immediately move every visible occurrence to its new group and order.

The primary preset reproduces Third Space employees' Monday-through-Sunday checklist structure: Customer-Ready Opening or Full Opening, 7–9am, Cleaning, Ready to Reopen, Midday, and Closing. It uses the same profile inheritance and configured order as the Ops configuration. A separate run-state projection reproduces the live employee ordering when a local execution-state snapshot is present; the plugin does not silently call the Ops service or store credentials.

## Non-goals and boundaries

- [x] Keep Obsidian's native Markdown editor; do not build or extract another editor.
- [x] Do not require Dataview. Dataview remains compatible but is not a runtime dependency.
- [x] Do not enumerate unrelated vault files. Generic dashboards scan only their configured folder; the Third Space preset scans `Tasks`, `Checklists`, and optionally its local run-state file.
- [x] Do not add Apply/Cancel interaction. Dashboard configuration and field edits take effect immediately.
- [x] Do not send network requests from the plugin. Ops publication remains an explicit CLI workflow.
- [x] Do not pretend configuration order is live run order. The UI labels the active projection and explains when live state is unavailable.

## User-facing design

The dashboard is an operations ledger rather than a generic database table: strong day dividers, compact phase bands, nested checklist rows, and quiet but fully accessible metadata controls. It must remain readable in narrow panes, dark themes, and keyboard-only use.

### Creating a dashboard

- [x] Register a `tree-dashboard` Markdown code block processor.
- [x] Add **Insert task dashboard** to the command palette.
- [x] The command inserts a complete Third Space weekly preset at the cursor.
- [x] Provide a compact **Configure** action in each rendered dashboard.
- [x] Configuration changes rewrite the owning code block immediately and rerender; closing the chooser is sufficient.
- [x] Support a generic folder/frontmatter preset as well as the Third Space weekly preset.

### Third Space weekly preset

- [x] Render days Monday through Sunday in an explicit, stable order.
- [x] Render weekday phases in employee order: Customer-Ready Opening, 7–9am, Cleaning, Ready to Reopen, Midday, Closing.
- [x] Render weekend phases: Full Opening, Midday, Closing.
- [x] Resolve aggregate-profile inheritance and day-specific excludes exactly once through `resolveAssignment`.
- [x] Sort tasks by resolved configured order, then stable task order key and task id.
- [x] Preserve parent/subtask hierarchy and indentation.
- [x] Allow one task note to appear in multiple day/phase occurrences.
- [x] Hide empty phases by default, with an immediate toggle to show them.

### Generic dashboards

- [x] Read Markdown notes only below the configured source folder.
- [x] Filter with a small declarative condition set (`equals`, `notEquals`, `contains`, `exists`).
- [x] Group by one real or calculated property.
- [x] Accept explicit group order, with remaining groups sorted naturally.
- [x] Sort by multiple fields, each ascending or descending, with path as the stable final tie-breaker.
- [x] Support ungrouped lists.
- [x] Treat arrays as multi-valued groups when configured, without duplicating a row inside one group.

### Editing and movement

- [x] Open the source task note from its title.
- [x] Render configured visible properties as typed controls using saved field schemas when available.
- [x] Infer safe text, number, boolean, date, and multi-select fallbacks for unconfigured properties; configured enums render selects.
- [x] Save each control immediately through `FileManager.processFrontMatter()`.
- [x] Surface saving, saved, invalid, and failed states without hiding the existing value.
- [x] Make changes reactive across every occurrence of the same task.
- [x] If the grouping field is editable, changing it immediately moves the row to the correct group.
- [x] In Third Space configuration projection, provide earlier/later controls that update the selected day profile's assignment order.
- [x] Explain inherited assignment order and require an explicit day override before day-specific reordering.

### Live employee projection

- [x] Define and validate a versioned local execution-state JSON format.
- [x] Port the Third Space run comparator and phase rules with parity fixtures from `space_todo_mapping`.
- [x] When the configured state file exists, merge run state onto canonical task occurrences and label the dashboard **Live run**.
- [x] When it is absent or invalid, fall back to **Configuration preview** with a visible explanation.
- [x] Never write run completion/blocking state into task frontmatter; that state belongs to the active Ops run.

## Technical implementation

### Phase 0 — consolidate the baseline

- [x] Merge the reviewed 0.5.1 editor work with the unreleased 0.6 Ops/Canvas branch.
- [x] Preserve immediate-save field selection and multi-select behavior.
- [x] Preserve Community Plugins fixes: Obsidian element helpers, no broad `:has`, scoped file access, and clean release assets.
- [x] Scope the task graph repository to `Tasks`, `Checklists`, and `Inbox`.
- [x] Restore and reconcile the user's stashed README work.
- [x] Verify lint, typecheck, 82 tests, and production build.

### Phase 1 — pure query and projection engine

- [x] Add normalized dashboard configuration types and parser.
- [x] Add generic filtering, grouping, multi-key sorting, and stable value comparison.
- [x] Add Third Space day/phase projection and hierarchy reconstruction.
- [x] Add live run-state normalization and exact employee comparator.
- [x] Cover malformed configuration, unknown fields, arrays, nulls, inheritance, excludes, ties, and duplicate occurrences. Missing-folder behavior is covered at the repository boundary in Phase 2.

### Phase 2 — scoped repository and mutations

- [x] Add reusable recursive folder enumeration without `vault.getMarkdownFiles()`.
- [x] Add dashboard note records sourced from `MetadataCache`.
- [x] Add typed property mutation with per-file serialization.
- [x] Add assignment-order override/reorder mutations.
- [x] Add refresh subscriptions that debounce metadata bursts and dispose cleanly.
- [x] Restrict refresh predicates to the configured folder or Third Space operational paths; actual Obsidian verification remains in Phase 5.

### Phase 3 — Markdown renderer and configuration

- [x] Register the code block processor and lifecycle child.
- [x] Render loading, empty, invalid configuration, and populated states.
- [x] Render accessible day sections, phase headings, hierarchy, and metadata controls.
- [x] Implement horizontal property overflow without broad CSS selectors.
- [x] Add immediate dashboard configuration chooser.
- [x] Add preset insertion command and example dashboard note.

### Phase 4 — integration and compatibility

- [x] Ensure linked-row controls, Task Canvas, and dashboards share writes without stale displays.
- [x] Keep pop-out windows document-aware.
- [x] Confirm no production `document.createElement`, broad `:has`, or vault-wide enumeration.
- [x] Confirm no network request is introduced into the plugin bundle.
- [x] Update README, privacy disclosure, examples, and Community Plugins release notes.

### Phase 5 — verification in Obsidian

- [x] Install the production bundle in the isolated Third Space reference vault.
- [x] Open the weekly dashboard in Obsidian Live Preview and Reading view.
- [x] Confirm all seven days and expected phases against profile fixtures.
- [x] Change category/group metadata and confirm the row moves without reload.
- [x] Change a visible field and confirm every repeated occurrence refreshes.
- [x] Change day-specific order and confirm the phase reorders and frontmatter persists.
- [x] Exercise single-select, multi-select, boolean, number, date, and text controls.
- [x] Exercise configuration preview and local live-run projections.
- [x] Exercise keyboard navigation, narrow panes, horizontal overflow, dark mode, and plugin reload.
- [x] Capture screenshots and a written QA record.

### Phase 6 — release readiness

- [x] Run lint with zero warnings.
- [x] Run TypeScript typecheck.
- [x] Run the complete unit/integration suite.
- [x] Build the production bundle.
- [x] Run source-policy scans and `git diff --check`.
- [x] Verify the example vault plugin bundle matches the current build.
- [x] Review bundle size and renderer/query performance on the 164-task reference vault.
- [x] Commit the final plan evidence and merge the feature branch to `main` after all criteria pass.

## Acceptance criteria

- [x] **AC-01 — One-command setup:** From a normal Markdown note, the user can insert a working weekly dashboard without writing a query.
- [x] **AC-02 — Exact configured membership:** Every visible Third Space occurrence matches the resolved day profile membership, including inheritance and explicit exclusions.
- [x] **AC-03 — Exact configured order:** Occurrences match configured profile order with deterministic tie-breaking and preserved hierarchy.
- [x] **AC-04 — Live-order parity:** Given the same execution-state fixture and time, dashboard live order matches Third Space Ops comparator output.
- [x] **AC-05 — Generic grouping:** A dashboard can group by any cached frontmatter field, honor explicit group order, and place missing values predictably.
- [x] **AC-06 — Generic sorting:** Multiple ascending/descending sort keys produce stable output across rerenders.
- [x] **AC-07 — Immediate regrouping:** Editing a grouping property moves the item to its new group without Apply, Cancel, note reload, or plugin reload.
- [x] **AC-08 — Repeated-occurrence consistency:** One edit refreshes all visible occurrences of the same note.
- [x] **AC-09 — Typed editing:** Text, number, boolean, date, select, and multi-select values round-trip to YAML without discarding unknown enum values.
- [x] **AC-10 — Calculations:** Virtual calculated fields can group/sort/display without persistence; materialized calculations continue to synchronize frontmatter.
- [x] **AC-11 — Safe reorder:** Earlier/later actions write only the intended day-profile assignment and cannot silently alter inherited aggregate order.
- [x] **AC-12 — Scoped access:** No dashboard or canvas code calls `getMarkdownFiles()` or reads outside its explicit source folders/state path.
- [x] **AC-13 — Offline plugin:** The production bundle performs no network request and stores no Ops credential.
- [x] **AC-14 — Native editor compatibility:** Dashboard processing does not replace or interfere with ordinary Obsidian Markdown editing.
- [x] **AC-15 — Lifecycle safety:** Closing/reopening notes and reloading the plugin leaves no duplicate listeners, stale renderers, or orphaned React roots.
- [x] **AC-16 — Accessibility:** Controls have labels, status is announced, every action is keyboard reachable, and focus remains usable after reactive movement.
- [x] **AC-17 — Community review:** Production source uses Obsidian element helpers, avoids `:has`, passes lint/typecheck/tests/build, and limits release assets to supported files.
- [x] **AC-18 — Verified in Obsidian:** The production build passes the documented end-to-end checklist in actual Obsidian against the reference vault.

## Decisions

1. **Native code block, not Dataview dependency.** A `tree-dashboard` block provides deterministic rendering, editing, lifecycle control, and a one-command preset. Dataview can still query the same notes independently.
2. **Two truthful projections.** Configuration preview answers “what will future runs contain and in what configured order?” Live run answers “what are employees seeing now?” only when local execution state is supplied.
3. **Local live-state adapter.** The Community Plugin remains offline. A companion sync process may write a versioned state file inside the vault; the plugin only reads it.
4. **Immediate persistence.** Configuration and metadata controls follow the established plugin interaction: clicks save immediately; closing a chooser does not discard work.
5. **Occurrence identity.** Rows are keyed by `profileKey:taskId`, not only task id, because one canonical task can legitimately appear in multiple phases/days.
6. **Frontmatter remains canonical for configuration.** Dashboard edits use Obsidian's file manager. Active-run status is never written back as task configuration.
7. **Folder-scoped indexing.** Performance and privacy both improve when each dashboard declares its source rather than scanning the entire vault.

## Progress log

- 2026-09-01 — Recovered the existing `agent/task-dashboard` consolidation merge instead of discarding it.
- 2026-09-01 — Merged Ops/Canvas into the reviewed editor baseline as `bfb798f`; preserved immediate-save behavior and removed vault-wide task enumeration.
- 2026-09-01 — Reconciled the user's stashed README with the Canvas documentation as `89ddbdd`.
- 2026-09-01 — Baseline evidence: ESLint passed with zero warnings; TypeScript passed; 15 test files/82 tests passed; production Vite build passed.
- 2026-09-01 — Completed the pure dashboard engine: generic filters/groups/multi-key sorts, seven-day Third Space profile projection, hierarchy depth, versioned local execution state, and a comparator ported from the employee app. Eight focused tests pass.
- 2026-09-01 — Added folder-scoped repositories, calculated-value projection/materialization, guarded day-order overrides, lifecycle-safe Markdown rendering, immediate configuration writes, typed inline controls, responsive ledger styling, and a two-mode reference dashboard.
- 2026-09-02 — Installed the production bundle in Obsidian 1.13.7 against the 209-file reference vault. Restricted Mode exited cleanly and all five plugin commands registered.
- 2026-09-02 — Dogfooding exposed that Obsidian does not index dot-folders as `TFile` objects. Changed the explicitly configured `.third-space/current-run.json` adapter to a scoped vault-adapter read and added low-frequency change detection, restoring the truthful **Live run** projection without vault enumeration.
- 2026-09-02 — Dogfooding also exposed a stale-renderer anchor after the first immediate configuration click. Configuration writes now retain the code fence's stable source line, so a chooser can apply any number of changes without Apply/Cancel or a reopen; two regression tests cover expanding and shrinking repeat rewrites.
- 2026-09-02 — Wide and narrow screenshot review caught Obsidian's inherited inline-flex button layout center-clipping long task titles. Dashboard titles now use a constrained inline block, preserving the meaningful beginning plus an end ellipsis.

## Lessons and risks

- The unreleased Ops branch contained valuable domain modeling but predated later interaction and Community Plugins fixes. Feature merges must be selective, not “take theirs.”
- A weekly configuration preview can be exact without a network connection. A current employee timeline cannot be truthful without run state, so the UI must make that distinction obvious.
- A task can occur several times in one dashboard; refresh and focus behavior must operate on task identity plus occurrence identity.
- Reordering inherited assignments is semantically dangerous. The UI must create an explicit day override rather than mutating the aggregate profile behind the user's back.
- React Flow accounts for most of the current 2.28 MB bundle. The dashboard should use lightweight Obsidian DOM primitives and must not add another UI framework.
- Obsidian intentionally hides dot-folders from its metadata file index. Explicit, vault-relative adapter reads are required for local machine-state files; they must never be generalized into directory enumeration.
- A rendered Markdown element is not a durable source anchor: Obsidian replaces it after each code-block rewrite. The opening fence line remains stable while that same block grows or shrinks and is safe to validate before every immediate write.

## Verification evidence

Evidence will be appended here with commit ids, command output summaries, fixture counts, measured render/query times, and actual Obsidian screenshots as each phase completes.

- Phase 1 pre-commit: TypeScript passed; dashboard config and engine linted with zero warnings; 2 focused test files/8 tests passed in 202 ms.
- Phases 2–3 pre-commit: ESLint passed with zero warnings; TypeScript passed; 18 test files/93 tests passed. Production build passed at 2.302 MB (707.77 KB gzip), an increase of 23.89 KB raw/6.75 KB gzip over the consolidated Canvas baseline.
- Phase 5 actual Obsidian: official 1.13.7 loaded the production plugin and five commands against 209 indexed files. Weekly view rendered 634 occurrences over seven days; generic view rendered 164 notes in 11 groups. Text, number, boolean, date, enum, multi-select, regrouping, eight-occurrence refresh, explicit reorder override, linked-row interoperability, Canvas load, Live Preview, Reading view, dark mode, 600 px viewport overflow, keyboard focus, repeated configuration, live-state polling, and plugin reload all passed. Full record: `qa/task-dashboard-obsidian-1.13.7.md`.
- Phase 5 performance: blank-note to 634-row Reading view measured 1,518 ms in headless Electron. Production bundle measured 2,303.24 kB raw / 707.99 kB gzip.
- Phase 6 final gate: release 0.7.0 passed ESLint with zero warnings, TypeScript, 19 test files/95 tests, production Vite build, `git diff --check`, no-`document.createElement`, no-`:has`, no-`getMarkdownFiles`, and no-network source scans. The checked-in example `main.js`, composed `styles.css`, and manifest matched the build inputs byte-for-byte. Obsidian reloaded manifest 0.7.0 with five commands, seven days, 634 rows, and zero dashboard errors.
