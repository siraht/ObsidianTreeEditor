# Weekly Operations Dashboard

This is the employee-order projection of the canonical task notes. Edit a visible property here and every occurrence updates from the same Markdown frontmatter.

```tree-dashboard
preset: third-space-week
fields:
  - category
  - priority
  - hands_on_minutes
sort: timeline
showEmpty: false
executionState: .third-space/current-run.json
```

## Manager category view

This second dashboard demonstrates generic frontmatter grouping and sorting without Dataview.

```tree-dashboard
preset: generic
source: Tasks
groupBy: category
groupOrder:
  - General Set Up
  - Saunas
  - Cold Plunges
  - General Cleaning
  - Closing Tasks
sort:
  - field: priority
    direction: asc
  - field: order_key
    direction: asc
fields:
  - priority
  - hands_on_minutes
  - category
multiValueGroups: false
```
