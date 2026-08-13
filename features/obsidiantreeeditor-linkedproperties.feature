# Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-001 OTE-LP-003 OTE-LP-004 OTE-LP-006 OTE-LP-013
Feature: Edit linked-note properties without replacing native Markdown editing

  Scenario Outline: Only unambiguous linked list rows receive a rail
    Given a Markdown list row has <resolvable_links> resolvable internal note links in <context>
    When the row is rendered in Live Preview
    Then linked property rail visibility is <visibility>

    Examples:
      | resolvable_links | context          | visibility |
      | 1                | ordinary text    | visible    |
      | 0                | ordinary text    | hidden     |
      | 2                | ordinary text    | hidden     |
      | 1                | fenced code      | hidden     |
      | 1                | YAML frontmatter | hidden     |
      | 0                | inline code      | hidden     |
      | 0                | embed            | hidden     |
      | 0                | external link    | hidden     |
      | 0                | unresolved link  | hidden     |

  Scenario Outline: A typed edit has one key-scoped and recoverable outcome
    Given linked note Alpha stores status backlog and priority P1
    When the user changes status to <requested_value> with write result <write_result>
    Then Alpha status is <resulting_status>
    And Alpha priority remains P1
    And the property control state is <control_state>

    Examples:
      | requested_value | write_result | resulting_status | control_state |
      | doing           | success      | doing            | saved         |
      | done            | file-error   | backlog          | error         |

  Scenario Outline: Per-note layouts preserve field access
    Given the source note displays six linked fields using <layout>
    When the available row width is <row_width>
    Then every field remains <access_method>
    And ordinary Markdown text remains editable

    Examples:
      | layout          | row_width | access_method                |
      | after-text      | wide      | directly visible             |
      | aligned-columns | wide      | aligned at the logical end   |
      | aligned-columns | narrow    | reachable by horizontal scroll |

  Scenario Outline: Failed and concurrent writes remain recoverable
    Given linked note Alpha stores status backlog and priority P1
    When the user performs <operation>
    Then Alpha status is <resulting_status>
    And Alpha priority remains P1
    And the final mutation state is <control_state>

    Examples:
      | operation              | resulting_status | control_state |
      | retry after file error | done             | saved         |
      | concurrent then undo   | doing            | saved         |

  Scenario Outline: Calculated fields have explicit storage behavior
    Given linked note Alpha has frontmatter inputs hours 4 and rate 40
    When total is calculated as hours times rate using <storage_mode>
    Then the displayed total is 160
    And the total frontmatter key is <frontmatter_result>

    Examples:
      | storage_mode | frontmatter_result |
      | virtual      | absent             |
      | saved        | 160                |
