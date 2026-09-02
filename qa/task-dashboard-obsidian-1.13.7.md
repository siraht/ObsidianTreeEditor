# Task dashboard dogfood — Obsidian 1.13.7

Run: 2026-09-02 UTC  
Application: official Obsidian desktop 1.13.7 Linux AppImage  
Plugin: Tree Editor Linked Properties 0.7.0 production Vite bundle  
Vault: isolated copy of `examples/third-space-ops-vault`  
Automation: Chromium DevTools automation against the real Obsidian renderer

## Baseline

- Obsidian indexed 209 visible vault files and loaded `tree-editor-linked-properties` outside Restricted Mode.
- All five plugin commands registered: Task Canvas, Insert task dashboard, choose fields, toggle alignment, and property undo.
- The canonical source contained 164 task notes and 43 checklist profiles.
- The weekly projection rendered 634 task occurrences across seven days. The generic projection rendered the same 164 task notes in 11 frontmatter groups.
- No browser-console or page errors were reported during load, editing, reconfiguration, theme changes, view changes, or plugin reload.

## Weekly membership observed

| Day | Tasks | Visible non-empty phases |
| --- | ---: | --- |
| Monday | 88 | Customer-Ready Opening 17; 7–9am 1; Cleaning 13; Ready to Reopen 12; Closing 45 |
| Tuesday | 97 | Customer-Ready Opening 17; 7–9am 1; Cleaning 22; Ready to Reopen 12; Closing 45 |
| Wednesday | 118 | Customer-Ready Opening 17; 7–9am 20; Cleaning 27; Ready to Reopen 9; Closing 45 |
| Thursday | 84 | Customer-Ready Opening 17; 7–9am 1; Cleaning 9; Ready to Reopen 12; Closing 45 |
| Friday | 96 | Customer-Ready Opening 17; 7–9am 1; Cleaning 21; Ready to Reopen 12; Closing 45 |
| Saturday | 76 | Full Opening 31; Closing 45 |
| Sunday | 75 | Full Opening 30; Closing 45 |

Turning on **Show empty phases** immediately added Midday to all seven days and rendered seven explicit empty-phase messages. Turning it off in the same open chooser returned to the table above.

## Confirmed behavior

- Ran **Insert task dashboard** in a new Markdown note. The command inserted a complete valid Third Space preset at the cursor and Obsidian persisted it.
- Opened the weekly dashboard in Reading view and Live Preview. Both rendered all seven days; ordinary Markdown editing remained CodeMirror-native.
- Confirmed `.third-space/current-run.json` produced **Live run** with its timestamp. Changing the hidden file's timestamp was detected without a reload. Switching order to configured immediately produced **Configuration preview**, and switching back in the same chooser restored **Live run**.
- Opened the manager dashboard and confirmed explicit group order begins General Set Up, Saunas, Cold Plunges, General Cleaning, and Closing Tasks, followed by naturally ordered remaining groups.
- Added `category` through **Configure**. The click rewrote only the owning fence immediately, kept the chooser open, and rendered Category controls. Multiple later field and sort changes in the same chooser also persisted.
- Changed “Vacuum general areas.” from General Set Up to Saunas. Its source YAML changed, the generic row moved groups without a reload, and all seven weekly occurrences plus the generic occurrence showed Saunas. The test then restored General Set Up.
- Changed hands-on minutes from 7 to 8 and priority from P3 to P2. All eight visible occurrences refreshed, YAML preserved the number and enum types, and both values were restored.
- Toggled `archived` true. The task disappeared from all seven operational occurrences while remaining editable in the generic dashboard, then returned after restoring false.
- Seeded a disposable `dependencies: [qa-option]` value, cleared it through the dashboard multi-select, and confirmed the YAML property was removed. The original empty value was restored.
- Added a disposable configured `due` date field, saved `2026-09-15` through an actual date input, confirmed the YAML scalar, then cleared it. Text, number, boolean, date, select, and multi-select controls all round-tripped.
- Changed the same category from the linked-row control in `Checklists/weekday_opening.md`; the generic dashboard moved the row when reopened. Changing it back from the dashboard refreshed the linked source, confirming both surfaces share the serialized mutation path.
- Selected **Override day** for two inherited Monday opening rows, then moved “Vacuum general areas.” later. Only the two `monday_opening` assignments became direct, the displayed order changed, and the source orders persisted. Both disposable overrides were restored to the original inherited state.
- Opened Task Canvas after dashboard edits: 156 active nodes rendered with no error, confirming the consolidated Canvas surface still loaded from the same canonical notes.
- Reloaded the plugin repeatedly. One plugin instance and one active rendered dashboard remained; commands did not duplicate.

## Accessibility and layout

- The visible weekly view exposed 3,287 enabled buttons, inputs, selects, and summaries in Live Preview; the automated label check found zero unlabeled controls.
- Keyboard focus moved from **Configure Third Space weekly operations** to **Open Check the water level of all plunges…** with one Tab press.
- At a 600 × 900 viewport with sidebars collapsed, the active pane was 556 px wide. The dashboard fit the pane; property rails measured 206 px client width and 432 px scroll width, making every overflow field horizontally reachable.
- Light and dark themes both rendered readable controls. Long task names preserve their beginning and use an end ellipsis after the dogfood fix.
- The dashboard uses Obsidian element helpers and no broad `:has` selector.

## Performance

- Opening the production weekly Reading view from a blank note to all 634 rendered occurrences took 1,518 ms in the headless Electron QA session.
- The generic view rendered 164 notes in 11 groups.
- The 0.7.0 production bundle is 2,303.24 kB raw / 707.99 kB gzip. The dashboard added no UI framework; React Flow remains the dominant bundle component for Task Canvas.

## Defects found and fixed during this run

1. Obsidian does not index dot-folders as `TFile` objects, so the valid local run-state fixture incorrectly appeared missing. The repository now performs one scoped vault-adapter read of the configured path and polls its signature at low frequency without enumerating files.
2. After the first immediate configuration click, Obsidian replaced the rendered block element and later clicks retained a stale DOM anchor. Configuration now validates and rewrites from the stable opening-fence source line. Regression tests cover repeated growing and shrinking rewrites.
3. Obsidian's global inline-flex button style center-clipped long task names. Dashboard title buttons now use a constrained inline block, preserving the useful beginning of each title.

All disposable note values, assignment overrides, temporary notes, theme changes, and run-state timestamp changes were restored before the run ended. Screenshots in `qa/evidence` are unedited captures from this run.
