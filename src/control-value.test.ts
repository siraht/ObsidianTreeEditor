import { describe, expect, it } from "vitest";
import type { PropertySchema } from "./contracts.ts";
import { controlValue } from "./control-value.ts";

const schema = (
  kind: PropertySchema["kind"],
  extra: Partial<PropertySchema> = {}
): PropertySchema => ({ key: "value", label: "Value", kind, allowUnset: true, ...extra });

describe("controlValue", () => {
  it("coerces scalar controls into typed frontmatter values", () => {
    expect(controlValue(schema("text"), "hello")).toEqual({ ok: true, value: "hello" });
    expect(controlValue(schema("number"), "4.5")).toEqual({ ok: true, value: 4.5 });
    expect(controlValue(schema("boolean"), true)).toEqual({ ok: true, value: true });
    expect(controlValue(schema("date"), "2026-08-13")).toEqual({
      ok: true,
      value: "2026-08-13"
    });
  });

  it("maps an allowed empty control to property deletion", () => {
    expect(controlValue(schema("text"), "")).toEqual({ ok: true, value: undefined });
    expect(controlValue(schema("multi-enum", { options: [] }), [])).toEqual({
      ok: true,
      value: undefined
    });
  });

  it("reports invalid values before a write", () => {
    expect(controlValue(schema("number"), "four")).toMatchObject({ ok: false });
    expect(controlValue(schema("date"), "2026-02-31")).toMatchObject({ ok: false });
    expect(controlValue(schema("text", { allowUnset: false }), "")).toMatchObject({ ok: false });
    expect(controlValue(schema("enum", { options: [{ value: "a", label: "A" }] }), true)).toMatchObject({
      ok: false
    });
  });
});
