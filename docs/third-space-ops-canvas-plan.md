# Third Space Ops canvas and vault plan

Status: active implementation  
Started: 2026-08-13  
Working branch: `agent/gauntlet-improved`

## Outcome

Build one real Obsidian vault that faithfully projects the current Third Space Ops checklist
configuration into Markdown, then add a first-class task canvas to this plugin. The canvas must
support hierarchy, a time-oriented view, editable directed dependencies, selectable task badges,
saved layouts, keyboard operation, and safe round-trip synchronization without turning a renderer
or a local vault into an accidental second operational database.

## Authority and synchronization decision

- Third Space Ops remains the canonical writer for published checklist configuration.
- The vault is a complete, editable working projection. Every task and checklist receives a stable
  Markdown note; stable Ops IDs, all 43 assignments, occurrence timing, object/action references,
  hierarchy, estimates, seasonal limits, and current dependency keys remain machine-readable.
- Visual canvas state (coordinates, zoom, collapsed groups, visible badges) is plugin data and is
  never published as operational semantics.
- A pull records an immutable base snapshot and checksum. A push is preview-first and fails closed
  when the live Ops revision differs, identities are missing/duplicated, dependencies are invalid,
  or the vault changed ambiguously.
- Task-level exploratory links and occurrence-scoped operational prerequisites are distinct. Only
  occurrence-scoped prerequisites are eligible for Ops publication.

## Source baseline

The current baseline is the single retained Tree Editor workspace
`draft.367b687e-b937-456d-a30a-eedadb608b9b`, synchronized from live Platform/Ops revision 10 at
2026-08-13T15:33:27Z. It contains 164 rows and schema-v11 occurrence schedules. This supersedes
the older Tree revision-4 snapshot containing 160 rows.

## Acceptance gates

- [ ] 164 task/subtask notes and 43 checklist-profile notes are generated from the current source.
- [ ] A lossless verifier reconstructs every source field and reports no missing or extra IDs.
- [ ] The actual Obsidian desktop application loads the vault and production plugin bundle.
- [ ] Canvas opens from ribbon and command palette and renders the complete graph.
- [ ] Dependency, timeline, hierarchy, and manual layout modes work on real notes.
- [ ] Left-source to right-target edge creation persists and survives reload; invalid cycles fail.
- [ ] Badge selection, checklist filtering, search, fit-view, pinning, and saved viewport work.
- [ ] Keyboard users can focus nodes/edges, move nodes, open notes, and operate toolbar controls.
- [ ] Pull, diff, preview, and guarded publication transports are tested, including stale revision,
  invalid identity, invalid dependency, network failure, and no-op round trips.
- [ ] Plugin tests, typecheck, build, sync verification, and Obsidian dogfood evidence pass.

## Progress, decisions, and lessons

- 2026-08-13: Audited both product repositories without changing their state. The Ops checkout is
  127 commits ahead of its remote and contains unrelated untracked user files; it will be treated
  as read-only unless an Ops-side contract change becomes unavoidable.
- 2026-08-13: Confirmed the plugin worktree is clean at `9fcf14c` and already includes hardened
  linked properties, multi-select editing, aligned fields, and calculated fields.
- 2026-08-13: Selected React Flow for accessible canvas interactions and ELK for optional DAG
  coordinates. Neither is permitted to become the canonical data representation.
- 2026-08-13: Chose a dense editorial/operations-board visual direction: warm paper, carbon ink,
  schedule-blue structure, and safety-orange actions. It deliberately matches operational work
  rather than a generic whiteboard or neon mind-map aesthetic.

## Remaining implementation sequence

1. Versioned task/checklist Markdown contract and validators.
2. Deterministic Ops-to-vault generator, round-trip comparison, and sync CLI.
3. React Flow `ItemView`, repository, layout worker, interaction and persistence.
4. Complete current vault generation and lossless verification.
5. Actual Obsidian installation, interaction dogfood, screenshots/logs, and release documentation.

