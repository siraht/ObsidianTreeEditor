---
third_space_type: third-space-task
task_id: task.opening.grizzly_sauna::getting_to_temp/temperature_180_by_furnace
title: Grizzly heated to 180* by furnace
node_kind: subtask
parent_task_id: task.opening.grizzly_sauna::getting_to_temp
order_key: '000000004096'
node_version: 1
archived: false
category: Saunas
priority: P3
counts_toward_progress: false
hands_on_minutes: null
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
    order: 204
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
    order: 104
  monday_reopen:
    included: false
    order: null
  tuesday_reopen:
    included: false
    order: null
  wednesday_reopen:
    included: true
    order: 105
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
    available_local_time: '08:30'
    target_local_time: '09:00'
    hard_deadline_local_time: '09:00'
    hands_on_minutes: null
    elapsed_minutes: null
    dependency_occurrence_keys:
      - saturday_opening:task.opening.grizzly_sauna::getting_to_temp/start_fire
  sunday_opening:
    available_local_time: '08:30'
    target_local_time: '09:00'
    hard_deadline_local_time: '09:00'
    hands_on_minutes: null
    elapsed_minutes: null
    dependency_occurrence_keys:
      - sunday_opening:task.opening.grizzly_sauna::getting_to_temp/start_fire
  monday_reopen:
    available_local_time: '11:30'
    target_local_time: '12:00'
    hard_deadline_local_time: '12:00'
    hands_on_minutes: null
    elapsed_minutes: null
    dependency_occurrence_keys:
      - monday_reopen:task.opening.grizzly_sauna::getting_to_temp/start_fire
  tuesday_reopen:
    available_local_time: '11:30'
    target_local_time: '12:00'
    hard_deadline_local_time: '12:00'
    hands_on_minutes: null
    elapsed_minutes: null
    dependency_occurrence_keys:
      - tuesday_reopen:task.opening.grizzly_sauna::getting_to_temp/start_fire
  wednesday_reopen:
    available_local_time: '11:30'
    target_local_time: '12:00'
    hard_deadline_local_time: '12:00'
    hands_on_minutes: null
    elapsed_minutes: null
    dependency_occurrence_keys:
      - wednesday_reopen:task.opening.grizzly_sauna::getting_to_temp/start_fire
  thursday_reopen:
    available_local_time: '11:30'
    target_local_time: '12:00'
    hard_deadline_local_time: '12:00'
    hands_on_minutes: null
    elapsed_minutes: null
    dependency_occurrence_keys:
      - thursday_reopen:task.opening.grizzly_sauna::getting_to_temp/start_fire
  friday_reopen:
    available_local_time: '11:30'
    target_local_time: '12:00'
    hard_deadline_local_time: '12:00'
    hands_on_minutes: null
    elapsed_minutes: null
    dependency_occurrence_keys:
      - friday_reopen:task.opening.grizzly_sauna::getting_to_temp/start_fire
dependencies: []
canonical_task_id: task.opening.grizzly_sauna
subtask_path: getting_to_temp/temperature_180_by_furnace
action_kind: action.verify_temperature
target_ids:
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
# Grizzly heated to 180* by furnace

> [!info] Third Space Ops task
> Stable identity: `task.opening.grizzly_sauna::getting_to_temp/temperature_180_by_furnace`. Operational fields live in frontmatter and are guarded by the vault sync preview.

## Context

- Category: Saunas
- Action: action.verify_temperature
- Canonical target: `component.outdoor_sauna.temp_point`
- Parent: [[Tasks/Saunas/task.opening.grizzly_sauna-getting_to_temp|task.opening.grizzly_sauna::getting_to_temp]]
