# Third Space Ops ↔ Obsidian synchronization

## What is authoritative

Third Space Ops remains the published operational system of record. The Obsidian vault is a
complete editable working projection: it is allowed to become the proposed new truth, but only
after its changes survive local validation, an authenticated live Ops preview, and an explicit
publish command. Canvas coordinates and display preferences never leave Obsidian.

The checked-in reference vault currently represents Ops schema 11, revision 10:

- 164 canonical task/subtask notes;
- 43 aggregate and day-specific checklist notes;
- 634 concrete task/checklist occurrences;
- 16 task or occurrence dependency edges;
- zero local semantic changes from the retained Ops-synchronized base.

## Markdown contract

Every task is one note beneath `Tasks/`. Its YAML holds the stable task and row identities,
hierarchy, display order, version, archive state, category, priority, progress behavior, hands-on
and elapsed estimates, seasonal limits, manager notes, all 43 tri-state checklist assignments,
all concrete occurrence schedules, dependencies, action/target/object/tool/supply/SOP/condition
references, identity status, and untouched forward-compatible source fields.

There are two dependency scopes. Occurrence dependencies live inside a concrete checklist
schedule and publish to Ops. Task-level dependencies are useful cross-checklist planning links,
remain vault-local until Ops gains a matching canonical field, and are deliberately preserved by
subsequent pulls. Both scopes are validated for missing IDs, self-links, and cycles.

Every checklist is one note beneath `Checklists/`. Its body is a human-editable linked outline;
its YAML identifies the exact profile, family, days, inheritance, and configuration role. The
plugin's linked fields modify the referenced task note, so a value edited beside a checklist row is
the same value seen on the canvas and in every other checklist containing that task.

The files in `.third-space/` are synchronization metadata, not working notes:

- `base-document.json` is the immutable three-way-merge base from the last pull;
- `manifest.json` records schema/revision/checksum/provenance and cardinalities.

## Safe workflow

From the plugin repository:

```sh
# 1. Check the vault and show semantic changes without writing anywhere.
bun run vault:verify -- --vault /absolute/path/to/vault
bun run vault:preview -- --vault /absolute/path/to/vault

# 2. Ask live Ops to validate the publication. This still does not publish.
THIRD_SPACE_OPS_URL=https://ops.example \
THIRD_SPACE_OPS_TOKEN=machine-token \
bun run vault:publish -- --vault /absolute/path/to/vault --actor staff.owner

# 3. Make the audited canonical write only after reviewing both previews.
THIRD_SPACE_OPS_URL=https://ops.example \
THIRD_SPACE_OPS_TOKEN=machine-token \
bun run vault:publish -- --vault /absolute/path/to/vault \
  --actor staff.owner --publish

# 4. Pull a newer exported Tree/Ops source. Dry-run is the default.
bun run vault:pull -- --vault /absolute/path/to/vault --source /path/to/state.json
bun run vault:pull -- --vault /absolute/path/to/vault --source /path/to/state.json --apply
```

Pull refuses to overwrite any local semantic changes. Publish first reads the live Ops revision,
rejects stale bases, then calls Ops preview. Duplicate/missing/unresolved identities, missing
parents or dependencies, cycles, unknown occurrence profiles, a blocked preview, missing machine
credentials, network failure, or a failed publish all stop without a canonical write. Publish uses
a deterministic idempotency key so retrying the same accepted content cannot duplicate it.

New notes made with **+ Task note** start as red `proposal` identities. They participate in the
canvas immediately, while verify and publish reject them until a stable canonical identity is
assigned. This is intentional: titles are editable labels and cannot safely identify whether two
similar instructions refer to the same task, a shared action, or different physical targets.

## Synchronization foundation and next layer

The current implementation establishes the hard parts needed by an eventual automatic service:
stable identity, lossless serialization, immutable merge bases, deterministic diffs, guarded
transport, occurrence-aware dependencies, and plugin mutations that write plain Markdown. A
background synchronizer can now be added without changing note format or canvas semantics.

Recommended progression:

1. Add an authenticated Ops change-feed cursor and local file watcher that only schedules
   previews; keep canonical publication an explicit staff action initially.
2. Store per-note base hashes in the manifest and perform a true three-way merge for independent
   field changes. Any same-field conflict becomes a review note rather than last-write-wins.
3. Add an identity-resolution inbox using action + canonical target + physical object as the
   primary match, with title similarity as evidence only. Staff must approve ambiguous matches.
4. Let Ops emit a signed publication receipt containing revision and audit event ID. Apply that
   receipt atomically to the vault base/manifest, then regenerate derived checklist bodies.
5. Package the CLI as a local companion process or platform job. Obsidian should communicate with
   it over a narrow localhost API so machine tokens never enter plugin data or Markdown.
6. Extend the same contract adapters to Sheets and Tree Editor; do not create independent field
   mappings in each UI. All clients should compile the same versioned Ops publication schema.

This design permits Markdown and Obsidian plugins to be a rich planning environment without
silently forking Third Space's operational state.
