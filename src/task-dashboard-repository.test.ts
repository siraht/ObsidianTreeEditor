import { describe, expect, it } from "vitest";
import { withVirtualCalculations } from "./task-dashboard-values.ts";
import type { PropertySchema } from "./contracts.ts";

describe("dashboard calculated values", () => {
  it("exposes chained virtual and materialized calculation outputs to grouping and sorting", () => {
    const schemas: PropertySchema[] = [
      {
        key: "subtotal",
        label: "Subtotal",
        kind: "number",
        calculation: { formula: "hours * rate", mode: "virtual" },
      },
      {
        key: "total",
        label: "Total",
        kind: "number",
        calculation: { formula: "subtotal + fee", mode: "materialized" },
      },
    ];
    expect(withVirtualCalculations({ hours: 2, rate: 5, fee: 3 }, schemas)).toMatchObject({
      subtotal: 10,
      total: 13,
    });
  });

  it("does not replace an existing value with an invalid calculation result", () => {
    const schemas: PropertySchema[] = [{
      key: "total",
      label: "Total",
      kind: "number",
      calculation: { formula: "missing + 1", mode: "virtual" },
    }];
    expect(withVirtualCalculations({ total: 7 }, schemas).total).toBe(7);
  });
});
