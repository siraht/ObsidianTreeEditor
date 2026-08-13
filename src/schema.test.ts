import { describe, expect, it } from "vitest";
import type { PropertySchema } from "./contracts.ts";
import {
  formatPropertyValue,
  normalizePropertySchemas,
  parsePropertyOptions,
  parsePropertyValue,
} from "./schema.ts";

describe("normalizePropertySchemas", () => {
  it("normalizes labels, unset behavior, enum options, and duplicate values", () => {
    const result = normalizePropertySchemas([
      { key: " title ", label: " ", kind: "text" },
      {
        key: "status",
        label: "State",
        kind: "enum",
        allowUnset: false,
        options: [
          { value: " todo ", label: " To do " },
          { value: "todo", label: "Duplicate" },
          { value: "done" },
          { nope: true },
        ],
      },
    ]);

    expect(result.issues).toEqual([]);
    expect(result.schemas).toEqual([
      { key: "title", label: "title", kind: "text", allowUnset: true },
      {
        key: "status",
        label: "State",
        kind: "enum",
        allowUnset: false,
        options: [
          { value: "todo", label: "To do" },
          { value: "done", label: "done" },
        ],
      },
    ]);
  });

  it("reports invalid entries without discarding valid independent schemas", () => {
    const result = normalizePropertySchemas([
      { key: "priority", kind: "enum", options: [] },
      { key: "owner", kind: "person" },
      { key: "title", kind: "text" },
      { key: "title", kind: "text" },
      null,
    ]);

    expect(result.schemas).toEqual([
      { key: "title", label: "title", kind: "text", allowUnset: true },
    ]);
    expect(result.issues.map((entry) => entry.message)).toEqual([
      "Enum schemas require at least one valid option",
      "Unsupported property kind",
      "Duplicate schema key",
      "Schema must be an object",
    ]);
  });

  it("rejects a non-array root", () => {
    expect(normalizePropertySchemas({}).issues).toEqual([
      { index: -1, message: "Property schemas must be an array" },
    ]);
  });
});

describe("normalize calculated property schemas", () => {
  it("normalizes virtual and materialized calculation definitions", () => {
    const result = normalizePropertySchemas([
      {
        key: "score",
        kind: "number",
        calculation: { formula: "points / possible * 100", mode: "virtual" },
      },
      {
        key: "summary",
        kind: "text",
        calculation: {
          formula: "concat(name, ' — ', status)",
          mode: "materialized",
        },
      },
      {
        key: "bad",
        kind: "enum",
        options: [{ value: "x" }],
        calculation: { formula: "x", mode: "virtual" },
      },
    ]);
    expect(result.schemas).toEqual([
      {
        key: "score",
        label: "score",
        kind: "number",
        allowUnset: true,
        calculation: { formula: "points / possible * 100", mode: "virtual" },
      },
      {
        key: "summary",
        label: "summary",
        kind: "text",
        allowUnset: true,
        calculation: {
          formula: "concat(name, ' — ', status)",
          mode: "materialized",
        },
      },
    ]);
    expect(result.issues.at(-1)?.message).toBe(
      "Calculated fields support text, number, boolean, or date results",
    );
  });
});

describe("parsePropertyOptions", () => {
  it("parses one option per line with optional labels and stable deduplication", () => {
    expect(
      parsePropertyOptions(
        "todo | To do\ndoing\ntodo | duplicate\n\ndone | Done",
      ),
    ).toEqual([
      { value: "todo", label: "To do" },
      { value: "doing", label: "doing" },
      { value: "done", label: "Done" },
    ]);
  });
});

describe("parsePropertyValue", () => {
  const schema = (
    kind: PropertySchema["kind"],
    extra: Partial<PropertySchema> = {},
  ): PropertySchema => ({
    key: "value",
    label: "Value",
    kind,
    ...extra,
  });

  it("parses scalar frontmatter types and validates calendar dates", () => {
    expect(parsePropertyValue(schema("text"), "hello")).toMatchObject({
      status: "valid",
      value: "hello",
    });
    expect(parsePropertyValue(schema("number"), "4.5")).toMatchObject({
      status: "valid",
      value: 4.5,
    });
    expect(parsePropertyValue(schema("boolean"), "false")).toMatchObject({
      status: "valid",
      value: false,
    });
    expect(parsePropertyValue(schema("date"), "2024-02-29")).toMatchObject({
      status: "valid",
    });
    expect(parsePropertyValue(schema("date"), "2023-02-29")).toMatchObject({
      status: "invalid",
    });
    expect(
      parsePropertyValue(schema("number"), Number.POSITIVE_INFINITY),
    ).toMatchObject({ status: "invalid" });
  });

  it("preserves unknown enum values visibly instead of rejecting them", () => {
    const enumSchema = schema("enum", {
      options: [{ value: "todo", label: "Todo" }],
    });
    expect(parsePropertyValue(enumSchema, "blocked")).toEqual({
      status: "valid",
      value: "blocked",
      knownOption: false,
    });
    expect(formatPropertyValue(parsePropertyValue(enumSchema, "blocked"))).toBe(
      "blocked",
    );
  });

  it("deduplicates multi-enum values and identifies unknown options", () => {
    const multiSchema = schema("multi-enum", {
      options: [
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ],
    });
    expect(parsePropertyValue(multiSchema, ["a", "a", "c"])).toEqual({
      status: "valid",
      value: ["a", "c"],
      knownOption: false,
    });
  });

  it("distinguishes allowed and forbidden unset values", () => {
    expect(parsePropertyValue(schema("text"), undefined)).toEqual({
      status: "unset",
    });
    expect(
      parsePropertyValue(schema("text", { allowUnset: false }), null),
    ).toMatchObject({
      status: "invalid",
    });
  });
});
