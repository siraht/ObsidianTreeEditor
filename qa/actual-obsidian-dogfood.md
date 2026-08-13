# Actual Obsidian dogfood — Third Space Ops vault

Run: 2026-08-13 UTC  
Application: Obsidian desktop 1.13.7, extracted official Linux application  
Plugin: Tree Editor Linked Properties 0.6.0 production Vite bundle  
Vault: isolated copy of `examples/third-space-ops-vault`  
Automation: Playwright over the application's Chromium DevTools endpoint

## Data baseline and cleanup

The application indexed the generated vault and plugin without a mock Obsidian API. Canvas counts
were 156 active nodes and 16 edges by default, or all 164 nodes with **Archived** enabled. The
checklist chooser contained all 43 profiles plus **All tasks**. After destructive dogfood actions
were reversed, the isolated vault reported:

```json
{
  "tasks": 164,
  "profiles": 43,
  "edges": 16,
  "localChanges": 0,
  "issueCount": 0,
  "scheduleCount": 634
}
```

The existing Third Space Ops HTTP, platform-service, and server-security suites were also run
against the source/preview/publish boundary: all 47 tests passed, including dedicated machine
credentials, tenant/location isolation, preview-before-publish, revision safety, and applying
current-schema rows without rewriting an active operational run.

## Confirmed application behavior

- Opened Task Canvas from both its ribbon icon and the command palette command.
- Rendered 312 visible edge ports and 1,092 default badges across the 156 active task cards.
- Switched dependency, mind-map, timeline, and manual modes against actual task notes.
- Filtered to Monday Closing (45 tasks), searched task title/category/target text, toggled archived
  tasks, changed visible indicators, reflowed, and fit the graph.
- Rendered 24 hierarchy edges for Monday Closing and 20 time-ruler ticks in timeline mode.
- Confirmed the corrected Monday Closing timeline used 45 distinct x positions where needed and
  had zero intersecting task-card rectangles after lane packing.
- Dragged a node, reloaded Obsidian, and confirmed its exact saved position, pin state, visible
  object indicator, viewport, and manual mode returned from plugin data.
- Focused a card by keyboard, moved it 6 px right and 24 px down with Arrow Right and Shift+Arrow
  Down, and confirmed the pinned position was written. Focused its title and opened the Markdown
  note with Enter.
- Dragged a global dependency from `task.opening.lights_on` to `task.closing.evap_on`; the target
  YAML gained the exact source ID. Restarted Obsidian and confirmed the edge reconstructed. A
  reverse edge was rejected as a cycle. Selected/deleted the original edge and confirmed YAML and
  graph returned to the 16-edge baseline.
- Created and removed a Monday Closing occurrence dependency. The exact
  `monday_closing:task.closing.evap_on` occurrence key round-tripped in the dependent schedule.
- Opened a checklist as native Markdown with aligned linked fields. Confirmed category, priority,
  🤙 hands-on, and 🟰 elapsed controls appeared beside each linked task. Changed a hands-on value,
  confirmed the linked task note changed, then restored null and verified zero semantic drift.
- Created a **+ Task note** proposal in a previously absent Inbox. Confirmed its real Markdown note,
  red unresolved canvas state, and validation issue. Confirmed both verify and preview rejected it,
  then moved it out of the disposable vault and returned to a clean baseline.
- Ran pull first as a dry run and then with `--apply` against the current retained Tree state.
  Confirmed it regenerated all 164 tasks/43 checklists while preserving a vault-local task-level
  dependency, then removed that dogfood edge and returned to the 16-edge canonical baseline.

## Defects found by dogfooding and fixed

1. Untimed occurrence tasks used one fallback x coordinate and visually stacked. Timeline fallback
   now uses operational phase start, inherited checklist order, hands-on duration, and collision
   lanes. Tests cover untimed ordering; desktop geometry confirmed zero overlaps.
2. New-task creation failed when `Inbox/` did not exist. The repository now creates it safely.
3. Verification originally loaded only notes known to the base snapshot, allowing new proposal
   notes to escape identity validation. It now scans every vault Markdown file while excluding
   hidden/plugin data, and reports missing base identities separately.
4. React Flow's wrapper focus did not move nodes in this embedded Obsidian build. Task cards now
   expose explicit arrow-key movement with Shift acceleration and persistent pinning.

Screenshots in this directory are unedited captures from this run.
