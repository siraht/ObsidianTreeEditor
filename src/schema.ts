import type {
  ParsedPropertyValue,
  PropertyKind,
  PropertyOption,
  PropertySchema,
  SchemaIssue,
  SchemaNormalizationResult
} from "./contracts.ts";

const PROPERTY_KINDS = new Set<PropertyKind>([
  "text",
  "number",
  "boolean",
  "date",
  "enum",
  "multi-enum"
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeOptions(raw: unknown): PropertyOption[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const options: PropertyOption[] = [];
  const seen = new Set<string>();
  for (const candidate of raw) {
    if (!isRecord(candidate) || typeof candidate.value !== "string") {
      continue;
    }
    const value = candidate.value.trim();
    if (value === "" || seen.has(value)) {
      continue;
    }
    seen.add(value);
    const label =
      typeof candidate.label === "string" && candidate.label.trim() !== ""
        ? candidate.label.trim()
        : value;
    options.push({ value, label });
  }
  return options;
}

function issue(index: number, message: string, key?: string): SchemaIssue {
  return key === undefined ? { index, message } : { index, key, message };
}

export function normalizePropertySchemas(raw: unknown): SchemaNormalizationResult {
  if (!Array.isArray(raw)) {
    return {
      schemas: [],
      issues: [issue(-1, "Property schemas must be an array")]
    };
  }

  const schemas: PropertySchema[] = [];
  const issues: SchemaIssue[] = [];
  const seenKeys = new Set<string>();

  raw.forEach((candidate, index) => {
    if (!isRecord(candidate)) {
      issues.push(issue(index, "Schema must be an object"));
      return;
    }

    const key = typeof candidate.key === "string" ? candidate.key.trim() : "";
    if (key === "") {
      issues.push(issue(index, "Schema key must be a non-empty string"));
      return;
    }
    if (seenKeys.has(key)) {
      issues.push(issue(index, "Duplicate schema key", key));
      return;
    }

    const kind = candidate.kind;
    if (typeof kind !== "string" || !PROPERTY_KINDS.has(kind as PropertyKind)) {
      issues.push(issue(index, "Unsupported property kind", key));
      return;
    }

    const normalizedKind = kind as PropertyKind;
    const label =
      typeof candidate.label === "string" && candidate.label.trim() !== ""
        ? candidate.label.trim()
        : key;
    const options = normalizeOptions(candidate.options);
    if ((normalizedKind === "enum" || normalizedKind === "multi-enum") && options.length === 0) {
      issues.push(issue(index, "Enum schemas require at least one valid option", key));
      return;
    }

    const schema: PropertySchema = {
      key,
      label,
      kind: normalizedKind,
      allowUnset: candidate.allowUnset !== false
    };
    if (normalizedKind === "enum" || normalizedKind === "multi-enum") {
      schema.options = options;
    }
    if (candidate.calculation !== undefined) {
      if (!isRecord(candidate.calculation)) {
        issues.push(issue(index, "Calculation must be an object", key));
        return;
      }
      const formula = typeof candidate.calculation.formula === "string"
        ? candidate.calculation.formula.trim()
        : "";
      const mode = candidate.calculation.mode;
      if (formula === "" || (mode !== "virtual" && mode !== "materialized")) {
        issues.push(issue(index, "Calculation requires a formula and valid storage mode", key));
        return;
      }
      if (normalizedKind === "enum" || normalizedKind === "multi-enum") {
        issues.push(issue(index, "Calculated fields support text, number, boolean, or date results", key));
        return;
      }
      schema.calculation = { formula, mode };
    }
    seenKeys.add(key);
    schemas.push(schema);
  });

  return { schemas, issues };
}

function isUnset(raw: unknown): boolean {
  return raw === undefined || raw === null || raw === "";
}

function invalid(raw: unknown, reason: string): ParsedPropertyValue {
  return { status: "invalid", raw, reason };
}

function knownValues(schema: PropertySchema): Set<string> {
  return new Set((schema.options ?? []).map((option) => option.value));
}

export function parsePropertyValue(schema: PropertySchema, raw: unknown): ParsedPropertyValue {
  if (isUnset(raw)) {
    return schema.allowUnset === false
      ? invalid(raw, `${schema.label} may not be unset`)
      : { status: "unset" };
  }

  switch (schema.kind) {
    case "text":
      return typeof raw === "string"
        ? { status: "valid", value: raw, knownOption: true }
        : invalid(raw, `${schema.label} must be text`);
    case "number": {
      const value =
        typeof raw === "number"
          ? raw
          : typeof raw === "string" && raw.trim() !== ""
            ? Number(raw)
            : Number.NaN;
      return Number.isFinite(value)
        ? { status: "valid", value, knownOption: true }
        : invalid(raw, `${schema.label} must be a finite number`);
    }
    case "boolean":
      if (typeof raw === "boolean") {
        return { status: "valid", value: raw, knownOption: true };
      }
      if (raw === "true" || raw === "false") {
        return { status: "valid", value: raw === "true", knownOption: true };
      }
      return invalid(raw, `${schema.label} must be true or false`);
    case "date": {
      if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        return invalid(raw, `${schema.label} must use YYYY-MM-DD`);
      }
      const [yearText, monthText, dayText] = raw.split("-");
      const year = Number(yearText);
      const month = Number(monthText);
      const day = Number(dayText);
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
        ? { status: "valid", value: raw, knownOption: true }
        : invalid(raw, `${schema.label} is not a calendar date`);
    }
    case "enum": {
      if (typeof raw !== "string") {
        return invalid(raw, `${schema.label} must be a single option`);
      }
      return { status: "valid", value: raw, knownOption: knownValues(schema).has(raw) };
    }
    case "multi-enum": {
      if (!Array.isArray(raw) || !raw.every((value) => typeof value === "string")) {
        return invalid(raw, `${schema.label} must be a list of options`);
      }
      const values = [...new Set(raw)];
      const known = knownValues(schema);
      return {
        status: "valid",
        value: values,
        knownOption: values.every((value) => known.has(value))
      };
    }
  }
}

export function formatPropertyValue(value: ParsedPropertyValue): string {
  if (value.status === "unset") {
    return "Unset";
  }
  if (value.status === "invalid") {
    return "Invalid value";
  }
  if (Array.isArray(value.value)) {
    return value.value.join(", ");
  }
  if (typeof value.value === "boolean") {
    return value.value ? "Yes" : "No";
  }
  return String(value.value);
}

export function parsePropertyOptions(text: string): PropertyOption[] {
  const seen = new Set<string>();
  const options: PropertyOption[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "") {
      continue;
    }
    const separator = trimmed.indexOf("|");
    const value = (separator < 0 ? trimmed : trimmed.slice(0, separator)).trim();
    const label = (separator < 0 ? value : trimmed.slice(separator + 1)).trim() || value;
    if (value === "" || seen.has(value)) {
      continue;
    }
    seen.add(value);
    options.push({ value, label });
  }
  return options;
}
