export type CalculationValue =
  string | number | boolean | readonly unknown[] | null | undefined;

type TokenKind =
  | "number"
  | "string"
  | "field"
  | "identifier"
  | "operator"
  | "punctuation"
  | "eof";

interface Token {
  kind: TokenKind;
  text: string;
  position: number;
}

type Expression =
  | { type: "literal"; value: CalculationValue }
  | { type: "field"; key: string }
  | { type: "unary"; operator: string; operand: Expression }
  | { type: "binary"; operator: string; left: Expression; right: Expression }
  | { type: "call"; name: string; arguments: Expression[] };

export interface CompiledCalculation {
  dependencies: readonly string[];
  evaluate(values: Readonly<Record<string, unknown>>): CalculationValue;
}

export type CalculationResult =
  | { ok: true; value: CalculationValue; dependencies: readonly string[] }
  | { ok: false; error: string; dependencies: readonly string[] };

const TWO_CHARACTER_OPERATORS = new Set(["&&", "||", "==", "!=", ">=", "<="]);
const ONE_CHARACTER_OPERATORS = new Set([
  "+",
  "-",
  "*",
  "/",
  "%",
  "!",
  ">",
  "<",
]);
const PUNCTUATION = new Set(["(", ")", ","]);

function syntaxError(message: string, position: number): Error {
  return new Error(`${message} at character ${position + 1}`);
}

function isDigit(character: string | undefined): boolean {
  return character !== undefined && character >= "0" && character <= "9";
}

function isIdentifierStart(character: string | undefined): boolean {
  return (
    character === "_" ||
    (character !== undefined &&
      ((character >= "A" && character <= "Z") ||
        (character >= "a" && character <= "z")))
  );
}

function isIdentifierPart(character: string | undefined): boolean {
  return isIdentifierStart(character) || isDigit(character);
}

function isWhitespace(character: string): boolean {
  return /\s/u.test(character);
}

function startsNumber(
  character: string,
  following: string | undefined,
): boolean {
  return isDigit(character) || (character === "." && isDigit(following));
}

class Tokenizer {
  readonly #source: string;
  #cursor = 0;

  constructor(source: string) {
    this.#source = source;
  }

  tokenize(): Token[] {
    const tokens: Token[] = [];
    while (this.#cursor < this.#source.length) {
      const token = this.#next();
      if (token) tokens.push(token);
    }
    tokens.push({ kind: "eof", text: "", position: this.#source.length });
    return tokens;
  }

  #next(): Token | null {
    const character = this.#source[this.#cursor] as string;
    if (isWhitespace(character)) {
      this.#cursor += 1;
      return null;
    }
    if (character === "{") return this.#field();
    if (['"', "'"].includes(character)) return this.#string(character);
    if (startsNumber(character, this.#peek(1))) return this.#number();
    if (isIdentifierStart(character)) return this.#identifier();
    return this.#symbol(character);
  }

  #field(): Token {
    const start = this.#cursor;
    const end = this.#source.indexOf("}", start + 1);
    if (end < 0) throw syntaxError("Unclosed frontmatter reference", start);
    const key = this.#source.slice(start + 1, end).trim();
    if (key === "")
      throw syntaxError("Frontmatter reference may not be empty", start);
    this.#cursor = end + 1;
    return { kind: "field", text: key, position: start };
  }

  #string(quote: string): Token {
    const start = this.#cursor;
    const closingQuote = new Set([quote]);
    this.#cursor += 1;
    let value = "";
    while (this.#cursor < this.#source.length) {
      const next = this.#source[this.#cursor] as string;
      if (closingQuote.has(next)) {
        this.#cursor += 1;
        return { kind: "string", text: value, position: start };
      }
      value += next === "\\" ? this.#escape(start) : next;
      if (next !== "\\") this.#cursor += 1;
    }
    throw syntaxError("Unclosed string", start);
  }

  #escape(start: number): string {
    const escaped = this.#source[this.#cursor + 1];
    if (escaped === undefined) throw syntaxError("Unclosed string", start);
    this.#cursor += 2;
    return { n: "\n", r: "\r", t: "\t" }[escaped] ?? escaped;
  }

  #number(): Token {
    const start = this.#cursor;
    const startsWithDecimalPoint = this.#peek() === ".";
    if (startsWithDecimalPoint) this.#cursor += 1;
    this.#consumeDigits();
    if (!startsWithDecimalPoint && this.#peek() === ".") {
      this.#cursor += 1;
      this.#consumeDigits();
    }
    this.#consumeExponent();
    return {
      kind: "number",
      text: this.#source.slice(start, this.#cursor),
      position: start,
    };
  }

  #consumeExponent(): void {
    const exponentStart = this.#cursor;
    const marker = this.#peek();
    if (marker !== "e" && marker !== "E") return;
    this.#cursor += 1;
    if (this.#peek() === "+" || this.#peek() === "-") this.#cursor += 1;
    const digitsStart = this.#cursor;
    this.#consumeDigits();
    if (digitsStart === this.#cursor) this.#cursor = exponentStart;
  }

  #consumeDigits(): void {
    while (isDigit(this.#peek())) this.#cursor += 1;
  }

  #identifier(): Token {
    const start = this.#cursor;
    while (isIdentifierPart(this.#peek())) this.#cursor += 1;
    return {
      kind: "identifier",
      text: this.#source.slice(start, this.#cursor),
      position: start,
    };
  }

  #symbol(character: string): Token {
    const position = this.#cursor;
    const pair = this.#source.slice(position, position + 2);
    if (TWO_CHARACTER_OPERATORS.has(pair)) {
      this.#cursor += 2;
      return { kind: "operator", text: pair, position };
    }
    this.#cursor += 1;
    if (ONE_CHARACTER_OPERATORS.has(character)) {
      return { kind: "operator", text: character, position };
    }
    if (PUNCTUATION.has(character)) {
      return { kind: "punctuation", text: character, position };
    }
    throw syntaxError(`Unexpected ${JSON.stringify(character)}`, position);
  }

  #peek(offset = 0): string | undefined {
    return this.#source[this.#cursor + offset];
  }
}

function tokenize(source: string): Token[] {
  return new Tokenizer(source).tokenize();
}

class Parser {
  readonly #tokens: readonly Token[];
  readonly dependencies = new Set<string>();
  #cursor = 0;

  constructor(tokens: readonly Token[]) {
    this.#tokens = tokens;
  }

  parse(): Expression {
    const expression = this.#binary(0);
    const next = this.#peek();
    if (next.kind !== "eof") {
      throw syntaxError(
        `Unexpected ${JSON.stringify(next.text)}`,
        next.position,
      );
    }
    return expression;
  }

  #binary(minimumPrecedence: number): Expression {
    let left = this.#unary();
    const precedence: Record<string, number> = {
      "||": 1,
      "&&": 2,
      "==": 3,
      "!=": 3,
      ">": 4,
      ">=": 4,
      "<": 4,
      "<=": 4,
      "+": 5,
      "-": 5,
      "*": 6,
      "/": 6,
      "%": 6,
    };
    while (true) {
      const token = this.#peek();
      const tokenPrecedence =
        token.kind === "operator" ? precedence[token.text] : undefined;
      if (
        tokenPrecedence === undefined ||
        tokenPrecedence < minimumPrecedence
      ) {
        return left;
      }
      this.#cursor += 1;
      const right = this.#binary(tokenPrecedence + 1);
      left = { type: "binary", operator: token.text, left, right };
    }
  }

  #unary(): Expression {
    const token = this.#peek();
    if (token.kind === "operator" && ["!", "+", "-"].includes(token.text)) {
      this.#cursor += 1;
      return { type: "unary", operator: token.text, operand: this.#unary() };
    }
    return this.#primary();
  }

  #primary(): Expression {
    const token = this.#take();
    if (token.kind === "number")
      return { type: "literal", value: Number(token.text) };
    if (token.kind === "string") return { type: "literal", value: token.text };
    if (token.kind === "field") return this.#field(token.text);
    if (token.kind === "identifier") return this.#identifier(token.text);
    if (token.text === "(") {
      const expression = this.#binary(0);
      this.#expect(")");
      return expression;
    }
    throw syntaxError("Expected a value", token.position);
  }

  #identifier(text: string): Expression {
    if (text === "true" || text === "false" || text === "null") {
      return {
        type: "literal",
        value: text === "null" ? null : text === "true",
      };
    }
    if (this.#peek().text !== "(") return this.#field(text);
    this.#cursor += 1;
    const arguments_ = this.#arguments();
    this.#expect(")");
    return {
      type: "call",
      name: text.toLocaleLowerCase(),
      arguments: arguments_,
    };
  }

  #arguments(): Expression[] {
    const arguments_: Expression[] = [];
    while (this.#peek().text !== ")") {
      arguments_.push(this.#binary(0));
      if (this.#peek().text !== ",") break;
      this.#cursor += 1;
    }
    return arguments_;
  }

  #field(key: string): Expression {
    this.dependencies.add(key);
    return { type: "field", key };
  }

  #expect(text: string): void {
    const token = this.#take();
    if (token.text !== text) {
      throw syntaxError(`Expected ${JSON.stringify(text)}`, token.position);
    }
  }

  #peek(): Token {
    return this.#tokens[this.#cursor] as Token;
  }

  #take(): Token {
    const token = this.#peek();
    this.#cursor += 1;
    return token;
  }
}

function finiteNumber(value: CalculationValue, context: string): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    throw new Error(`${context} requires a number`);
  }
  return number;
}

function flattenedNumbers(
  values: readonly CalculationValue[],
  context: string,
): number[] {
  return values.flatMap((value) =>
    Array.isArray(value)
      ? value.map((item) => finiteNumber(item as CalculationValue, context))
      : [finiteNumber(value, context)],
  );
}

type CalculationFunction = (
  values: readonly CalculationValue[],
) => CalculationValue;

function roundFunction(values: readonly CalculationValue[]): number {
  const value = finiteNumber(values[0], "round()");
  const digits =
    values[1] === undefined ? 0 : finiteNumber(values[1], "round()");
  if (!Number.isInteger(digits) || digits < 0 || digits > 12) {
    throw new Error("round() digits must be an integer from 0 through 12");
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function extremaFunction(
  name: "min" | "max",
  values: readonly CalculationValue[],
): number {
  const numbers = flattenedNumbers(values, `${name}()`);
  if (numbers.length === 0)
    throw new Error(`${name}() requires at least one value`);
  return name === "min" ? Math.min(...numbers) : Math.max(...numbers);
}

function averageFunction(values: readonly CalculationValue[]): number {
  const numbers = flattenedNumbers(values, "average()");
  if (numbers.length === 0)
    throw new Error("average() requires at least one value");
  return numbers.reduce((total, value) => total + value, 0) / numbers.length;
}

function lengthFunction(values: readonly CalculationValue[]): number {
  const value = values[0];
  if (typeof value === "string" || Array.isArray(value)) return value.length;
  throw new Error("length() requires text or a list");
}

const CALCULATION_FUNCTIONS: Readonly<Record<string, CalculationFunction>> = {
  round: roundFunction,
  min: (values) => extremaFunction("min", values),
  max: (values) => extremaFunction("max", values),
  sum: (values) =>
    flattenedNumbers(values, "sum()").reduce(
      (total, value) => total + value,
      0,
    ),
  average: averageFunction,
  abs: (values) => Math.abs(finiteNumber(values[0], "abs()")),
  ceil: (values) => Math.ceil(finiteNumber(values[0], "ceil()")),
  floor: (values) => Math.floor(finiteNumber(values[0], "floor()")),
  length: lengthFunction,
  concat: (values) => values.map((value) => value ?? "").join(""),
  lower: (values) => String(values[0] ?? "").toLocaleLowerCase(),
  upper: (values) => String(values[0] ?? "").toLocaleUpperCase(),
};

function callFunction(
  name: string,
  values: readonly CalculationValue[],
): CalculationValue {
  const calculationFunction = CALCULATION_FUNCTIONS[name];
  if (calculationFunction === undefined)
    throw new Error(`Unknown function: ${name}()`);
  return calculationFunction(values);
}

type NumericOperator = (left: number, right: number) => number | boolean;

function divide(left: number, right: number): number {
  if (right === 0) throw new Error("Division by zero");
  return left / right;
}

function modulo(left: number, right: number): number {
  if (right === 0) throw new Error("Division by zero");
  return left % right;
}

const NUMERIC_OPERATORS: Readonly<Record<string, NumericOperator>> = {
  "-": (left, right) => left - right,
  "*": (left, right) => left * right,
  "/": divide,
  "%": modulo,
  ">": (left, right) => left > right,
  ">=": (left, right) => left >= right,
  "<": (left, right) => left < right,
  "<=": (left, right) => left <= right,
};

const EQUALITY_OPERATORS: Readonly<
  Record<string, (left: CalculationValue, right: CalculationValue) => boolean>
> = {
  "==": (left, right) => left === right,
  "!=": (left, right) => left !== right,
};

function addition(
  left: CalculationValue,
  right: CalculationValue,
): CalculationValue {
  return typeof left === "string" || typeof right === "string"
    ? String(left ?? "") + String(right ?? "")
    : finiteNumber(left, "Operator +") + finiteNumber(right, "Operator +");
}

function applyBinary(
  operator: string,
  left: CalculationValue,
  right: CalculationValue,
): CalculationValue {
  if (operator === "+") return addition(left, right);
  const equality = EQUALITY_OPERATORS[operator];
  if (equality !== undefined) return equality(left, right);
  const numericOperator = NUMERIC_OPERATORS[operator];
  if (numericOperator === undefined)
    throw new Error(`Unsupported operator: ${operator}`);
  return numericOperator(
    finiteNumber(left, `Operator ${operator}`),
    finiteNumber(right, `Operator ${operator}`),
  );
}

function evaluateBinary(
  expression: Extract<Expression, { type: "binary" }>,
  values: Readonly<Record<string, unknown>>,
): CalculationValue {
  const left = evaluateExpression(expression.left, values);
  if (expression.operator === "&&") {
    return left ? evaluateExpression(expression.right, values) : left;
  }
  if (expression.operator === "||") {
    return left ? left : evaluateExpression(expression.right, values);
  }
  return applyBinary(
    expression.operator,
    left,
    evaluateExpression(expression.right, values),
  );
}

function evaluateCall(
  expression: Extract<Expression, { type: "call" }>,
  values: Readonly<Record<string, unknown>>,
): CalculationValue {
  if (expression.name === "if") return evaluateIf(expression.arguments, values);
  if (expression.name === "coalesce")
    return evaluateCoalesce(expression.arguments, values);
  return callFunction(
    expression.name,
    expression.arguments.map((argument) =>
      evaluateExpression(argument, values),
    ),
  );
}

function evaluateIf(
  arguments_: readonly Expression[],
  values: Readonly<Record<string, unknown>>,
): CalculationValue {
  if (arguments_.length !== 3) {
    throw new Error("if() requires condition, true value, false value");
  }
  return evaluateExpression(arguments_[0] as Expression, values)
    ? evaluateExpression(arguments_[1] as Expression, values)
    : evaluateExpression(arguments_[2] as Expression, values);
}

function evaluateCoalesce(
  arguments_: readonly Expression[],
  values: Readonly<Record<string, unknown>>,
): CalculationValue {
  for (const argument of arguments_) {
    const value = evaluateExpression(argument, values);
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function evaluateUnary(
  expression: Extract<Expression, { type: "unary" }>,
  values: Readonly<Record<string, unknown>>,
): CalculationValue {
  const operand = evaluateExpression(expression.operand, values);
  if (expression.operator === "!") return !operand;
  const number = finiteNumber(operand, `Operator ${expression.operator}`);
  return expression.operator === "-" ? -number : number;
}

function fieldValue(
  expression: Extract<Expression, { type: "field" }>,
  values: Readonly<Record<string, unknown>>,
): CalculationValue {
  return Object.hasOwn(values, expression.key)
    ? (values[expression.key] as CalculationValue)
    : undefined;
}

function evaluateExpression(
  expression: Expression,
  values: Readonly<Record<string, unknown>>,
): CalculationValue {
  switch (expression.type) {
    case "literal":
      return expression.value;
    case "field":
      return fieldValue(expression, values);
    case "unary":
      return evaluateUnary(expression, values);
    case "binary":
      return evaluateBinary(expression, values);
    case "call":
      return evaluateCall(expression, values);
  }
}

export function compileCalculation(formula: string): CompiledCalculation {
  if (formula.trim() === "") {
    throw new Error("Formula may not be empty");
  }
  const parser = new Parser(tokenize(formula));
  const expression = parser.parse();
  const dependencies = [...parser.dependencies];
  return {
    dependencies,
    evaluate: (values) => evaluateExpression(expression, values),
  };
}

export function evaluateCalculation(
  formula: string,
  values: Readonly<Record<string, unknown>>,
): CalculationResult {
  let compiled: CompiledCalculation;
  try {
    compiled = compileCalculation(formula);
  } catch (error) {
    return { ok: false, error: String(error), dependencies: [] };
  }
  try {
    return {
      ok: true,
      value: compiled.evaluate(values),
      dependencies: compiled.dependencies,
    };
  } catch (error) {
    return {
      ok: false,
      error: String(error),
      dependencies: compiled.dependencies,
    };
  }
}

/** Returns the closed path of the first calculated-field dependency cycle, if any. */
function calculationDependencies(
  calculations: readonly { key: string; formula: string }[],
): Map<string, readonly string[]> {
  const keys = new Set(calculations.map((calculation) => calculation.key));
  const dependencies = new Map<string, readonly string[]>();
  for (const calculation of calculations) {
    try {
      const referenced = compileCalculation(calculation.formula).dependencies;
      dependencies.set(
        calculation.key,
        referenced.filter((key) => keys.has(key)),
      );
    } catch {
      dependencies.set(calculation.key, []);
    }
  }
  return dependencies;
}

export function findCalculationCycle(
  calculations: readonly { key: string; formula: string }[],
): readonly string[] | null {
  const dependencies = calculationDependencies(calculations);
  const complete = new Set<string>();
  const active = new Set<string>();
  const path: string[] = [];
  const visit = (key: string): readonly string[] | null => {
    if (complete.has(key)) return null;
    if (active.has(key)) {
      const start = path.indexOf(key);
      return [...path.slice(start), key];
    }
    active.add(key);
    path.push(key);
    for (const dependency of dependencies.get(key) ?? []) {
      const cycle = visit(dependency);
      if (cycle !== null) return cycle;
    }
    path.pop();
    active.delete(key);
    complete.add(key);
    return null;
  };

  for (const calculation of calculations) {
    const cycle = visit(calculation.key);
    if (cycle !== null) return cycle;
  }
  return null;
}
