import type { PropertySchema, PropertyValue } from "./contracts.ts";
import { parsePropertyValue } from "./schema.ts";

export type ControlValueResult =
  | { ok: true; value: PropertyValue | undefined }
  | { ok: false; message: string };

export function controlValue(
  schema: PropertySchema,
  raw: string | boolean | readonly string[]
): ControlValueResult {
  if (Array.isArray(raw)) {
    if (schema.kind !== "multi-enum") {
      return { ok: false, message: `${schema.label} does not accept multiple values` };
    }
    if (raw.length === 0 && schema.allowUnset !== false) {
      return { ok: true, value: undefined };
    }
    const parsed = parsePropertyValue(schema, raw);
    return parsed.status === "invalid"
      ? { ok: false, message: parsed.reason }
      : { ok: true, value: parsed.status === "unset" ? undefined : parsed.value };
  }

  if (typeof raw === "boolean") {
    return schema.kind === "boolean"
      ? { ok: true, value: raw }
      : { ok: false, message: `${schema.label} does not accept a checkbox value` };
  }

  if (raw === "" && schema.allowUnset !== false) {
    return { ok: true, value: undefined };
  }

  const candidate: unknown = schema.kind === "number" ? Number(raw) : raw;
  const parsed = parsePropertyValue(schema, candidate);
  return parsed.status === "invalid"
    ? { ok: false, message: parsed.reason }
    : { ok: true, value: parsed.status === "unset" ? undefined : parsed.value };
}
