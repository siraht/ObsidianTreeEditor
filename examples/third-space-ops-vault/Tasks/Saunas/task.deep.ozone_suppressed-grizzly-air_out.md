---
third_space_type: third-space-task
task_id: task.deep.ozone_suppressed::grizzly/air_out
title: Open the Grizzly Sauna door and vents and air it out from 8:30am to 9:00am before entry
node_kind: subtask
parent_task_id: task.deep.ozone_suppressed::grizzly
order_key: '000000003072'
node_version: 1
archived: false
category: Saunas
priority: P3
counts_toward_progress: false
hands_on_minutes: 2
elapsed_minutes: 30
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
    included: true
    order: 208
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
  wednesday_7_9:
    available_local_time: '08:30'
    target_local_time: '09:00'
    hard_deadline_local_time: null
    hands_on_minutes: 2
    elapsed_minutes: 30
    dependency_occurrence_keys:
      - wednesday_7_9:task.deep.ozone_suppressed::grizzly/run
dependencies: []
canonical_task_id: task.deep.ozone_suppressed
subtask_path: grizzly/air_out
action_kind: action.toggle_control
target_ids:
  - component.outdoor_sauna.door
  - component.outdoor_sauna.vents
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
# Open the Grizzly Sauna door and vents and air it out from 8:30am to 9:00am before entry

> [!info] Third Space Ops task
> Stable identity: `task.deep.ozone_suppressed::grizzly/air_out`. Operational fields live in frontmatter and are guarded by the vault sync preview.

## Context

- Category: Saunas
- Action: action.toggle_control
- Canonical targets: `component.outdoor_sauna.door`, `component.outdoor_sauna.vents`
- Parent: [[Tasks/Saunas/task.deep.ozone_suppressed-grizzly|task.deep.ozone_suppressed::grizzly]]
