// Feature-Spec: ObsidianTreeEditor.LinkedProperties OTE-LP-013

import { describe, expect, it } from "vitest";
import {
  compileCalculation,
  evaluateCalculation,
  findCalculationCycle,
} from "./calculations.ts";

describe("safe frontmatter calculations", () => {
  it("evaluates arithmetic, comparisons, strings, and braced field names", () => {
    expect(
      evaluateCalculation("round({hours worked} * rate, 2)", {
        "hours worked": 3.25,
        rate: 12,
      }),
    ).toMatchObject({
      ok: true,
      value: 39,
      dependencies: ["hours worked", "rate"],
    });
    expect(
      evaluateCalculation('if(done, "Complete", concat(title, " pending"))', {
        done: false,
        title: "Draft",
      }),
    ).toMatchObject({ ok: true, value: "Draft pending" });
  });

  it("supports list aggregates, fallback values, and boolean logic", () => {
    expect(
      evaluateCalculation("sum(scores) / length(scores)", {
        scores: [8, 9, 10],
      }),
    ).toMatchObject({ ok: true, value: 9 });
    expect(
      evaluateCalculation("coalesce(actual, estimate, 0) >= 5 && !done", {
        estimate: 6,
        done: false,
      }),
    ).toMatchObject({ ok: true, value: true });
  });

  it("rejects executable JavaScript and reports invalid operations", () => {
    expect(() => compileCalculation("globalThis.process.exit()")).toThrow(
      /Unexpected/,
    );
    expect(evaluateCalculation("cost / 0", { cost: 4 })).toMatchObject({
      ok: false,
      error: "Error: Division by zero",
    });
    expect(
      evaluateCalculation("unknownFunction(cost)", { cost: 4 }),
    ).toMatchObject({
      ok: false,
      error: "Error: Unknown function: unknownfunction()",
    });
  });

  it("evaluates conditional functions lazily and ignores inherited object keys", () => {
    expect(
      evaluateCalculation("if(done, cost / 0, 0)", { done: false, cost: 4 }),
    ).toMatchObject({ ok: true, value: 0 });
    expect(
      evaluateCalculation("coalesce(actual, cost / 0)", { actual: 3, cost: 4 }),
    ).toMatchObject({ ok: true, value: 3 });
    expect(evaluateCalculation("constructor", {})).toMatchObject({
      ok: true,
      value: undefined,
    });
  });

  it("finds direct and indirect calculated-field cycles", () => {
    expect(
      findCalculationCycle([
        { key: "subtotal", formula: "hours * rate" },
        { key: "tax", formula: "subtotal * tax_rate" },
        { key: "total", formula: "subtotal + tax" },
      ]),
    ).toBeNull();
    expect(
      findCalculationCycle([
        { key: "a", formula: "b + 1" },
        { key: "b", formula: "{c value}" },
        { key: "c value", formula: "a" },
      ]),
    ).toEqual(["a", "b", "c value", "a"]);
    expect(
      findCalculationCycle([{ key: "broken", formula: "window.alert()" }]),
    ).toBeNull();
  });
});
