import { evaluateCalculation } from "./calculations.ts";
import type { PropertySchema } from "./contracts.ts";

export function withVirtualCalculations(
  values: Readonly<Record<string, unknown>>,
  schemas: readonly PropertySchema[],
): Readonly<Record<string, unknown>> {
  const result: Record<string, unknown> = { ...values };
  const remaining = schemas.filter((schema) => schema.calculation !== undefined);
  for (let pass = 0; pass < remaining.length; pass += 1) {
    let changed = false;
    for (const schema of remaining) {
      const calculation = schema.calculation;
      if (calculation === undefined) continue;
      const evaluated = evaluateCalculation(calculation.formula, result);
      if (!evaluated.ok || Object.is(result[schema.key], evaluated.value)) continue;
      result[schema.key] = evaluated.value;
      changed = true;
    }
    if (!changed) break;
  }
  return result;
}
