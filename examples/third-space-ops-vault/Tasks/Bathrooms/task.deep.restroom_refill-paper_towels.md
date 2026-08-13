---
third_space_type: third-space-task
task_id: task.deep.restroom_refill::paper_towels
title: Restock paper towels (3 dispensers)
node_kind: subtask
parent_task_id: task.deep.restroom_refill
order_key: '000000001024'
node_version: 1
archived: false
category: Bathrooms
priority: P3
counts_toward_progress: true
hands_on_minutes: 1
elapsed_minutes: null
season_start: null
season_end: null
manager_notes: ''
assignments:
  weekday_opening:
    included: false
    order: null
  monday_opening:
    included: false
    order: null
  tuesday_opening:
    included: false
    order: null
  wednesday_opening:
    included: false
    order: null
  thursday_opening:
    included: false
    order: null
  friday_opening:
    included: false
    order: null
  weekend_opening:
    included: false
    order: null
  saturday_opening:
    included: false
    order: null
  sunday_opening:
    included: false
    order: null
  weekday_7_9:
    included: false
    order: null
  monday_7_9:
    included: false
    order: null
  tuesday_7_9:
    included: false
    order: null
  wednesday_7_9:
    included: false
    order: null
  thursday_7_9:
    included: false
    order: null
  friday_7_9:
    included: false
    order: null
  weekday_cleaning:
    included: false
    order: null
  monday_cleaning:
    included: false
    order: null
  tuesday_cleaning:
    included: true
    order: 351
  wednesday_cleaning:
    included: false
    order: null
  thursday_cleaning:
    included: false
    order: null
  friday_cleaning:
    included: true
    order: 351
  weekday_reopen:
    included: false
    order: null
  monday_reopen:
    included: false
    order: null
  tuesday_reopen:
    included: false
    order: null
  wednesday_reopen:
    included: false
    order: null
  thursday_reopen:
    included: false
    order: null
  friday_reopen:
    included: false
    order: null
  daily_midday:
    included: false
    order: null
  monday_midday:
    included: false
    order: null
  tuesday_midday:
    included: false
    order: null
  wednesday_midday:
    included: false
    order: null
  thursday_midday:
    included: false
    order: null
  friday_midday:
    included: false
    order: null
  saturday_midday:
    included: false
    order: null
  sunday_midday:
    included: false
    order: null
  closing:
    included: false
    order: null
  monday_closing:
    included: false
    order: null
  tuesday_closing:
    included: false
    order: null
  wednesday_closing:
    included: false
    order: null
  thursday_closing:
    included: false
    order: null
  friday_closing:
    included: false
    order: null
  saturday_closing:
    included: false
    order: null
  sunday_closing:
    included: false
    order: null
occurrence_schedules:
  tuesday_cleaning:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 1
    elapsed_minutes: 1
    dependency_occurrence_keys: []
  friday_cleaning:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 1
    elapsed_minutes: 1
    dependency_occurrence_keys: []
dependencies: []
canonical_task_id: task.deep.restroom_refill
subtask_path: paper_towels
action_kind: action.refill
target_ids:
  - fixture.big_bathroom.paper_towels
  - fixture.hallway_sink.paper_towels
  - fixture.unresolved.paper_towel_dispenser_3
object_ids: []
tool_ids: []
supply_ids: []
sop_ids: []
condition_ids: []
identity_status: resolved
protected_source: {}
ops_revision: 10
ops_source_checksum: bcb4ed9b097df2ba17ff03ab4dfb84cd57418113480df5018e3b4580ab7ae690
---
# Restock paper towels (3 dispensers)

> [!info] Third Space Ops task
> Stable identity: `task.deep.restroom_refill::paper_towels`. Operational fields live in frontmatter and are guarded by the vault sync preview.

## Context

- Category: Bathrooms
- Action: action.refill
- Canonical targets: `fixture.big_bathroom.paper_towels`, `fixture.hallway_sink.paper_towels`, `fixture.unresolved.paper_towel_dispenser_3`
- Parent: [[Tasks/Bathrooms/task.deep.restroom_refill|task.deep.restroom_refill]]
