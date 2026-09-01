---
third_space_type: third-space-task
task_id: task.deep.sinks_sanitize
title: Clean and sanitize restroom sinks and countertops.
node_kind: task
parent_task_id: null
order_key: '000000058368'
node_version: 1
archived: false
category: Bathrooms
priority: P3
counts_toward_progress: true
hands_on_minutes: 5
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
    order: 310
  wednesday_cleaning:
    included: false
    order: null
  thursday_cleaning:
    included: false
    order: null
  friday_cleaning:
    included: true
    order: 310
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
    hands_on_minutes: 5
    elapsed_minutes: 5
    dependency_occurrence_keys: []
  friday_cleaning:
    available_local_time: '09:00'
    target_local_time: '11:00'
    hard_deadline_local_time: null
    hands_on_minutes: 5
    elapsed_minutes: 5
    dependency_occurrence_keys: []
dependencies: []
canonical_task_id: task.deep.sinks_sanitize
subtask_path: ''
action_kind: action.sanitize
target_ids:
  - collection.restroom_sinks_counters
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
# Clean and sanitize restroom sinks and countertops.

> [!info] Third Space Ops task
> Stable identity: `task.deep.sinks_sanitize`. Operational fields live in frontmatter and are guarded by the vault sync preview.

## Context

- Category: Bathrooms
- Action: action.sanitize
- Canonical target: `collection.restroom_sinks_counters`
