export type PropertyKind =
  "text" | "number" | "boolean" | "date" | "enum" | "multi-enum";

export interface PropertyOption {
  value: string;
  label: string;
}

export interface PropertySchema {
  key: string;
  label: string;
  kind: PropertyKind;
  options?: readonly PropertyOption[];
  allowUnset?: boolean;
  calculation?: CalculationDefinition;
}

export interface CalculationDefinition {
  formula: string;
  mode: "virtual" | "materialized";
}

export interface LinkedPropertyTarget {
  sourcePath: string;
  targetPath: string;
  linkFrom: number;
  linkTo: number;
  lineFrom: number;
  lineTo: number;
}

export interface ResolvedLinkedTarget {
  path: string;
  name: string;
}

export interface LinkResolver {
  resolve(linkPath: string, sourcePath: string): ResolvedLinkedTarget | null;
}

export interface LinkedPropertyReader {
  read(targetPath: string, propertyKey: string): unknown;
}

export interface LinkedPropertyWriter {
  write(targetPath: string, propertyKey: string, value: unknown): Promise<void>;
}

export interface LinkedPropertyCatalog {
  entries(targetPath: string): Readonly<Record<string, unknown>>;
}

export type PropertyValue = string | number | boolean | readonly string[];

export type PropertyMutationStatus =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved" }
  | { state: "error"; message: string };

export interface PropertyMutationRequest {
  targetPath: string;
  propertyKey: string;
  value: PropertyValue | undefined;
}

export type ParsedPropertyValue =
  | { status: "unset" }
  | { status: "valid"; value: PropertyValue; knownOption: boolean }
  | { status: "invalid"; raw: unknown; reason: string };

export interface SchemaIssue {
  index: number;
  key?: string;
  message: string;
}

export interface SchemaNormalizationResult {
  schemas: PropertySchema[];
  issues: SchemaIssue[];
}
