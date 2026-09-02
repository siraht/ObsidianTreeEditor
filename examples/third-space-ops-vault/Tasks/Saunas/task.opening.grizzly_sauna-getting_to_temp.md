---
third_space_type: third-space-task
task_id: task.opening.grizzly_sauna::getting_to_temp
title: Grizzly up to temp
node_kind: subtask_group
parent_task_id: task.opening.grizzly_sauna
order_key: '000000001024'
node_version: 1
archived: false
category: Saunas
priority: P3
counts_toward_progress: false
hands_on_minutes: null
elapsed_minutes: 120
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
    order: 201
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
    order: 101
  monday_reopen:
    included: false
    order: null
  tuesday_reopen:
    included: false
    order: null
  wednesday_reopen:
    included: true
    order: 101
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
    available_local_time: '06:30'
    target_local_time: '09:00'
    hard_deadline_local_time: null
    hands_on_minutes: null
    elapsed_minutes: 120
    dependency_occurrence_keys: []
  sunday_opening:
    available_local_time: '06:30'
    target_local_time: '09:00'
    hard_deadline_local_time: null
    hands_on_minutes: null
    elapsed_minutes: 120
    dependency_occurrence_keys: []
  monday_reopen:
    available_local_time: '09:00'
    target_local_time: '12:00'
    hard_deadline_local_time: null
    hands_on_minutes: null
    elapsed_minutes: 120
    dependency_occurrence_keys: []
  tuesday_reopen:
    available_local_time: '09:00'
    target_local_time: '12:00'
    hard_deadline_local_time: null
    hands_on_minutes: null
    elapsed_minutes: 120
    dependency_occurrence_keys: []
  wednesday_reopen:
    available_local_time: '09:00'
    target_local_time: '12:00'
    hard_deadline_local_time: null
    hands_on_minutes: null
    elapsed_minutes: 120
    dependency_occurrence_keys: []
  thursday_reopen:
    available_local_time: '09:00'
    target_local_time: '12:00'
    hard_deadline_local_time: null
    hands_on_minutes: null
    elapsed_minutes: 120
    dependency_occurrence_keys: []
  friday_reopen:
    available_local_time: '09:00'
    target_local_time: '12:00'
    hard_deadline_local_time: null
    hands_on_minutes: null
    elapsed_minutes: 120
    dependency_occurrence_keys: []
dependencies: []
canonical_task_id: task.opening.grizzly_sauna
subtask_path: getting_to_temp
action_kind: action.group
target_ids:
  - asset.outdoor_stove
  - component.outdoor_sauna.temp_point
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
# Grizzly up to temp

> [!info] Third Space Ops task
> Stable identity: `task.opening.grizzly_sauna::getting_to_temp`. Operational fields live in frontmatter and are guarded by the vault sync preview.

## Context

- Category: Saunas
- Action: action.group
- Canonical targets: `asset.outdoor_stove`, `component.outdoor_sauna.temp_point`
- Parent: [[Tasks/Saunas/task.opening.grizzly_sauna|task.opening.grizzly_sauna]]
