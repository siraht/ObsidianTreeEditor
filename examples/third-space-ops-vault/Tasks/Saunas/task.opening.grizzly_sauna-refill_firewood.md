---
third_space_type: third-space-task
task_id: task.opening.grizzly_sauna::refill_firewood
title: Grab firewood from the far end of the parking lot and refill firewood shelf by Grizzly sauna
node_kind: subtask
parent_task_id: task.opening.grizzly_sauna
order_key: '000000003072'
node_version: 1
archived: false
category: Saunas
priority: P3
counts_toward_progress: false
hands_on_minutes: 10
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
    included: true
    order: 209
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
    included: false
    order: null
  wednesday_cleaning:
    included: false
    order: null
  thursday_cleaning:
    included: false
    order: null
  friday_cleaning:
    included: false
    order: null
  weekday_reopen:
    included: true
    order: 109
  monday_reopen:
    included: false
    order: null
  tuesday_reopen:
    included: false
    order: null
  wednesday_reopen:
    included: true
    order: 106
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
  saturday_opening:
    available_local_time: '07:00'
    target_local_time: '09:00'
    hard_deadline_local_time: null
    hands_on_minutes: 10
    elapsed_minutes: 10
    dependency_occurrence_keys: []
  sunday_opening:
    available_local_time: '07:00'
    target_local_time: '09:00'
    hard_deadline_local_time: null
    hands_on_minutes: 10
    elapsed_minutes: 10
    dependency_occurrence_keys: []
  monday_reopen:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 10
    elapsed_minutes: 10
    dependency_occurrence_keys: []
  tuesday_reopen:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 10
    elapsed_minutes: 10
    dependency_occurrence_keys: []
  wednesday_reopen:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 10
    elapsed_minutes: 10
    dependency_occurrence_keys: []
  thursday_reopen:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 10
    elapsed_minutes: 10
    dependency_occurrence_keys: []
  friday_reopen:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 10
    elapsed_minutes: 10
    dependency_occurrence_keys: []
dependencies: []
canonical_task_id: task.opening.grizzly_sauna
subtask_path: refill_firewood
action_kind: action.restock_firewood
target_ids:
  - fixture.outdoor_sauna.firewood_shelf
  - area.parking_lot_far_end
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
# Grab firewood from the far end of the parking lot and refill firewood shelf by Grizzly sauna

> [!info] Third Space Ops task
> Stable identity: `task.opening.grizzly_sauna::refill_firewood`. Operational fields live in frontmatter and are guarded by the vault sync preview.

## Context

- Category: Saunas
- Action: action.restock_firewood
- Canonical targets: `fixture.outdoor_sauna.firewood_shelf`, `area.parking_lot_far_end`
- Parent: [[Tasks/Saunas/task.opening.grizzly_sauna|task.opening.grizzly_sauna]]
