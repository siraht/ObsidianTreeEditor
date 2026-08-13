import type {
  ParsedPropertyValue,
  PropertyKind,
  PropertyOption,
  PropertySchema,
  SchemaIssue,
  SchemaNormalizationResult,
} from "./contracts.ts";

const PROPERTY_KINDS = new Set<PropertyKind>([
  "text",
  "number",
  "boolean",
  "date",
  "enum",
  "multi-enum",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizedOption(candidate: unknown): PropertyOption | null {
  if (!isRecord(candidate) || typeof candidate.value !== "string") return null;
  const value = candidate.value.trim();
  if (value === "") return null;
  const label =
    typeof candidate.label === "string" && candidate.label.trim() !== ""
      ? candidate.label.trim()
      : value;
  return { value, label };
}

function normalizeOptions(raw: unknown): PropertyOption[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const options: PropertyOption[] = [];
  const seen = new Set<string>();
  for (const candidate of raw) {
    const option = normalizedOption(candidate);
    if (option === null || seen.has(option.value)) continue;
    seen.add(option.value);
    options.push(option);
  }
  return options;
}

function issue(index: number, message: string, key?: string): SchemaIssue {
  return key === undefined ? { index, message } : { index, key, message };
}

type NormalizedSchema = { schema: PropertySchema } | { issue: SchemaIssue };

function isCalculationMode(
  value: unknown,
): value is "virtual" | "materialized" {
  return value === "virtual" || value === "materialized";
}

function supportsCalculation(kind: PropertyKind): boolean {
  return kind !== "enum" && kind !== "multi-enum";
}

function normalizeCalculation(
  raw: unknown,
  schema: PropertySchema,
  index: number,
): SchemaIssue | null {
  if (raw === undefined) return null;
  if (!isRecord(raw))
    return issue(index, "Calculation must be an object", schema.key);
  const formula = typeof raw.formula === "string" ? raw.formula.trim() : "";
  const mode = raw.mode;
  if (formula === "" || !isCalculationMode(mode)) {
    return issue(
      index,
      "Calculation requires a formula and valid storage mode",
      schema.key,
    );
  }
  if (!supportsCalculation(schema.kind)) {
    return issue(
      index,
      "Calculated fields support text, number, boolean, or date results",
      schema.key,
    );
  }
  schema.calculation = { formula, mode };
  return null;
}

function schemaIdentity(
  candidate: Record<string, unknown>,
  index: number,
  seenKeys: ReadonlySet<string>,
): { key: string; kind: PropertyKind } | SchemaIssue {
  const key = typeof candidate.key === "string" ? candidate.key.trim() : "";
  if (key === "") return issue(index, "Schema key must be a non-empty string");
  if (seenKeys.has(key)) return issue(index, "Duplicate schema key", key);
  const kind = candidate.kind;
  if (typeof kind !== "string" || !PROPERTY_KINDS.has(kind as PropertyKind)) {
    return issue(index, "Unsupported property kind", key);
  }
  return { key, kind: kind as PropertyKind };
}

function normalizedLabel(raw: unknown, fallback: string): string {
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : fallback;
}

function usesOptions(kind: PropertyKind): boolean {
  return kind === "enum" || kind === "multi-enum";
}

function normalizeSchema(
  candidate: unknown,
  index: number,
  seenKeys: ReadonlySet<string>,
): NormalizedSchema {
  if (!isRecord(candidate))
    return { issue: issue(index, "Schema must be an object") };
  const identity = schemaIdentity(candidate, index, seenKeys);
  if ("message" in identity) return { issue: identity };
  const { key, kind } = identity;
  const options = normalizeOptions(candidate.options);
  if (usesOptions(kind) && options.length === 0) {
    return {
      issue: issue(
        index,
        "Enum schemas require at least one valid option",
        key,
      ),
    };
  }
  const schema: PropertySchema = {
    key,
    label: normalizedLabel(candidate.label, key),
    kind,
    allowUnset: candidate.allowUnset !== false,
  };
  if (usesOptions(kind)) schema.options = options;
  const calculationIssue = normalizeCalculation(
    candidate.calculation,
    schema,
    index,
  );
  return calculationIssue === null ? { schema } : { issue: calculationIssue };
}

export function normalizePropertySchemas(
  raw: unknown,
): SchemaNormalizationResult {
  if (!Array.isArray(raw)) {
    return {
      schemas: [],
      issues: [issue(-1, "Property schemas must be an array")],
    };
  }

  const schemas: PropertySchema[] = [];
  const issues: SchemaIssue[] = [];
  const seenKeys = new Set<string>();

  raw.forEach((candidate, index) => {
    const normalized = normalizeSchema(candidate, index, seenKeys);
    if ("issue" in normalized) return issues.push(normalized.issue);
    seenKeys.add(normalized.schema.key);
    schemas.push(normalized.schema);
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

export function parsePropertyValue(
  schema: PropertySchema,
  raw: unknown,
): ParsedPropertyValue {
  if (isUnset(raw)) {
    return schema.allowUnset === false
      ? invalid(raw, `${schema.label} may not be unset`)
      : { status: "unset" };
  }

  return PROPERTY_PARSERS[schema.kind](schema, raw);
}

type PropertyParser = (
  schema: PropertySchema,
  raw: unknown,
) => ParsedPropertyValue;
const valid = (
  value: string | number | boolean | readonly string[],
  knownOption = true,
) => ({ status: "valid", value, knownOption }) as const;

function parseDate(schema: PropertySchema, raw: unknown): ParsedPropertyValue {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return invalid(raw, `${schema.label} must use YYYY-MM-DD`);
  }
  const [year, month, day] = raw.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? valid(raw)
    : invalid(raw, `${schema.label} is not a calendar date`);
}

const PROPERTY_PARSERS: Readonly<Record<PropertyKind, PropertyParser>> = {
  text: (schema, raw) =>
    typeof raw === "string"
      ? valid(raw)
      : invalid(raw, `${schema.label} must be text`),
  number: (schema, raw) => {
    const value = typeof raw === "number" ? raw : Number(raw);
    return (typeof raw === "number" ||
      (typeof raw === "string" && raw.trim() !== "")) &&
      Number.isFinite(value)
      ? valid(value)
      : invalid(raw, `${schema.label} must be a finite number`);
  },
  boolean: (schema, raw) => {
    if (typeof raw === "boolean") return valid(raw);
    if (raw === "true" || raw === "false") return valid(raw === "true");
    return invalid(raw, `${schema.label} must be true or false`);
  },
  date: parseDate,
  enum: (schema, raw) =>
    typeof raw === "string"
      ? valid(raw, knownValues(schema).has(raw))
      : invalid(raw, `${schema.label} must be a single option`),
  "multi-enum": (schema, raw) => {
    if (
      !Array.isArray(raw) ||
      !raw.every((value) => typeof value === "string")
    ) {
      return invalid(raw, `${schema.label} must be a list of options`);
    }
    const values = [...new Set(raw)] as string[];
    const known = knownValues(schema);
    return valid(
      values,
      values.every((value) => known.has(value)),
    );
  },
};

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
    const value = (
      separator < 0 ? trimmed : trimmed.slice(0, separator)
    ).trim();
    const label =
      (separator < 0 ? value : trimmed.slice(separator + 1)).trim() || value;
    if (value === "" || seen.has(value)) {
      continue;
    }
    seen.add(value);
    options.push({ value, label });
  }
  return options;
}
