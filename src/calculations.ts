export type CalculationValue = string | number | boolean | readonly unknown[] | null | undefined;

type TokenKind = "number" | "string" | "field" | "identifier" | "operator" | "punctuation" | "eof";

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
const ONE_CHARACTER_OPERATORS = new Set(["+", "-", "*", "/", "%", "!", ">", "<"]);

function syntaxError(message: string, position: number): Error {
  return new Error(`${message} at character ${position + 1}`);
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const character = source[cursor] as string;
    if (/\s/u.test(character)) {
      cursor += 1;
      continue;
    }
    if (character === "{") {
      const end = source.indexOf("}", cursor + 1);
      if (end < 0) {
        throw syntaxError("Unclosed frontmatter reference", cursor);
      }
      const key = source.slice(cursor + 1, end).trim();
      if (key === "") {
        throw syntaxError("Frontmatter reference may not be empty", cursor);
      }
      tokens.push({ kind: "field", text: key, position: cursor });
      cursor = end + 1;
      continue;
    }
    if (character === '"' || character === "'") {
      const quote = character;
      const start = cursor;
      cursor += 1;
      let value = "";
      let closed = false;
      while (cursor < source.length) {
        const next = source[cursor] as string;
        if (next === quote) {
          cursor += 1;
          closed = true;
          break;
        }
        if (next === "\\") {
          const escaped = source[cursor + 1];
          if (escaped === undefined) {
            throw syntaxError("Unclosed string", start);
          }
          const escapes: Record<string, string> = { n: "\n", r: "\r", t: "\t" };
          value += escapes[escaped] ?? escaped;
          cursor += 2;
          continue;
        }
        value += next;
        cursor += 1;
      }
      if (!closed) {
        throw syntaxError("Unclosed string", start);
      }
      tokens.push({ kind: "string", text: value, position: start });
      continue;
    }
    const number = source.slice(cursor).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/iu)?.[0];
    if (number !== undefined) {
      tokens.push({ kind: "number", text: number, position: cursor });
      cursor += number.length;
      continue;
    }
    const identifier = source.slice(cursor).match(/^[A-Za-z_][A-Za-z0-9_]*/u)?.[0];
    if (identifier !== undefined) {
      tokens.push({ kind: "identifier", text: identifier, position: cursor });
      cursor += identifier.length;
      continue;
    }
    const pair = source.slice(cursor, cursor + 2);
    if (TWO_CHARACTER_OPERATORS.has(pair)) {
      tokens.push({ kind: "operator", text: pair, position: cursor });
      cursor += 2;
      continue;
    }
    if (ONE_CHARACTER_OPERATORS.has(character)) {
      tokens.push({ kind: "operator", text: character, position: cursor });
      cursor += 1;
      continue;
    }
    if (character === "(" || character === ")" || character === ",") {
      tokens.push({ kind: "punctuation", text: character, position: cursor });
      cursor += 1;
      continue;
    }
    throw syntaxError(`Unexpected ${JSON.stringify(character)}`, cursor);
  }
  tokens.push({ kind: "eof", text: "", position: source.length });
  return tokens;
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
      throw syntaxError(`Unexpected ${JSON.stringify(next.text)}`, next.position);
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
      "%": 6
    };
    while (true) {
      const token = this.#peek();
      const tokenPrecedence = token.kind === "operator" ? precedence[token.text] : undefined;
      if (tokenPrecedence === undefined || tokenPrecedence < minimumPrecedence) {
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
    if (token.kind === "number") {
      return { type: "literal", value: Number(token.text) };
    }
    if (token.kind === "string") {
      return { type: "literal", value: token.text };
    }
    if (token.kind === "field") {
      this.dependencies.add(token.text);
      return { type: "field", key: token.text };
    }
    if (token.kind === "identifier") {
      if (token.text === "true" || token.text === "false" || token.text === "null") {
        return {
          type: "literal",
          value: token.text === "null" ? null : token.text === "true"
        };
      }
      if (this.#peek().text === "(") {
        this.#cursor += 1;
        const args: Expression[] = [];
        if (this.#peek().text !== ")") {
          while (true) {
            args.push(this.#binary(0));
            if (this.#peek().text !== ",") {
              break;
            }
            this.#cursor += 1;
          }
        }
        this.#expect(")");
        return { type: "call", name: token.text.toLocaleLowerCase(), arguments: args };
      }
      this.dependencies.add(token.text);
      return { type: "field", key: token.text };
    }
    if (token.text === "(") {
      const expression = this.#binary(0);
      this.#expect(")");
      return expression;
    }
    throw syntaxError("Expected a value", token.position);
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

function flattenedNumbers(values: readonly CalculationValue[], context: string): number[] {
  return values.flatMap((value) =>
    Array.isArray(value)
      ? value.map((item) => finiteNumber(item as CalculationValue, context))
      : [finiteNumber(value, context)]
  );
}

function callFunction(name: string, values: readonly CalculationValue[]): CalculationValue {
  switch (name) {
    case "if":
      if (values.length !== 3) throw new Error("if() requires condition, true value, false value");
      return values[0] ? values[1] : values[2];
    case "coalesce":
      return values.find((value) => value !== undefined && value !== null && value !== "");
    case "round": {
      const value = finiteNumber(values[0], "round()");
      const digits = values[1] === undefined ? 0 : finiteNumber(values[1], "round()");
      if (!Number.isInteger(digits) || digits < 0 || digits > 12) {
        throw new Error("round() digits must be an integer from 0 through 12");
      }
      const factor = 10 ** digits;
      return Math.round(value * factor) / factor;
    }
    case "min":
    case "max": {
      const numbers = flattenedNumbers(values, `${name}()`);
      if (numbers.length === 0) throw new Error(`${name}() requires at least one value`);
      return name === "min" ? Math.min(...numbers) : Math.max(...numbers);
    }
    case "sum":
      return flattenedNumbers(values, "sum()").reduce((total, value) => total + value, 0);
    case "average": {
      const numbers = flattenedNumbers(values, "average()");
      if (numbers.length === 0) throw new Error("average() requires at least one value");
      return numbers.reduce((total, value) => total + value, 0) / numbers.length;
    }
    case "abs":
      return Math.abs(finiteNumber(values[0], "abs()"));
    case "ceil":
      return Math.ceil(finiteNumber(values[0], "ceil()"));
    case "floor":
      return Math.floor(finiteNumber(values[0], "floor()"));
    case "length": {
      const value = values[0];
      if (typeof value === "string" || Array.isArray(value)) return value.length;
      throw new Error("length() requires text or a list");
    }
    case "concat":
      return values.map((value) => value ?? "").join("");
    case "lower":
      return String(values[0] ?? "").toLocaleLowerCase();
    case "upper":
      return String(values[0] ?? "").toLocaleUpperCase();
    default:
      throw new Error(`Unknown function: ${name}()`);
  }
}

function evaluateExpression(expression: Expression, values: Readonly<Record<string, unknown>>): CalculationValue {
  switch (expression.type) {
    case "literal":
      return expression.value;
    case "field":
      return Object.hasOwn(values, expression.key)
        ? values[expression.key] as CalculationValue
        : undefined;
    case "unary": {
      const operand = evaluateExpression(expression.operand, values);
      if (expression.operator === "!") return !operand;
      const number = finiteNumber(operand, `Operator ${expression.operator}`);
      return expression.operator === "-" ? -number : number;
    }
    case "binary": {
      if (expression.operator === "&&") {
        const left = evaluateExpression(expression.left, values);
        return left ? evaluateExpression(expression.right, values) : left;
      }
      if (expression.operator === "||") {
        const left = evaluateExpression(expression.left, values);
        return left ? left : evaluateExpression(expression.right, values);
      }
      const left = evaluateExpression(expression.left, values);
      const right = evaluateExpression(expression.right, values);
      switch (expression.operator) {
        case "+":
          return typeof left === "string" || typeof right === "string"
            ? String(left ?? "") + String(right ?? "")
            : finiteNumber(left, "Operator +") + finiteNumber(right, "Operator +");
        case "-": return finiteNumber(left, "Operator -") - finiteNumber(right, "Operator -");
        case "*": return finiteNumber(left, "Operator *") * finiteNumber(right, "Operator *");
        case "/": {
          const divisor = finiteNumber(right, "Operator /");
          if (divisor === 0) throw new Error("Division by zero");
          return finiteNumber(left, "Operator /") / divisor;
        }
        case "%": return finiteNumber(left, "Operator %") % finiteNumber(right, "Operator %");
        case "==": return left === right;
        case "!=": return left !== right;
        case ">": return finiteNumber(left, "Operator >") > finiteNumber(right, "Operator >");
        case ">=": return finiteNumber(left, "Operator >=") >= finiteNumber(right, "Operator >=");
        case "<": return finiteNumber(left, "Operator <") < finiteNumber(right, "Operator <");
        case "<=": return finiteNumber(left, "Operator <=") <= finiteNumber(right, "Operator <=");
      }
      throw new Error(`Unsupported operator: ${expression.operator}`);
    }
    case "call": {
      if (expression.name === "if") {
        if (expression.arguments.length !== 3) {
          throw new Error("if() requires condition, true value, false value");
        }
        return evaluateExpression(expression.arguments[0] as Expression, values)
          ? evaluateExpression(expression.arguments[1] as Expression, values)
          : evaluateExpression(expression.arguments[2] as Expression, values);
      }
      if (expression.name === "coalesce") {
        for (const argument of expression.arguments) {
          const value = evaluateExpression(argument, values);
          if (value !== undefined && value !== null && value !== "") return value;
        }
        return undefined;
      }
      return callFunction(
        expression.name,
        expression.arguments.map((argument) => evaluateExpression(argument, values))
      );
    }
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
    evaluate: (values) => evaluateExpression(expression, values)
  };
}

export function evaluateCalculation(
  formula: string,
  values: Readonly<Record<string, unknown>>
): CalculationResult {
  let compiled: CompiledCalculation;
  try {
    compiled = compileCalculation(formula);
  } catch (error) {
    return { ok: false, error: String(error), dependencies: [] };
  }
  try {
    return { ok: true, value: compiled.evaluate(values), dependencies: compiled.dependencies };
  } catch (error) {
    return { ok: false, error: String(error), dependencies: compiled.dependencies };
  }
}

/** Returns the closed path of the first calculated-field dependency cycle, if any. */
export function findCalculationCycle(
  calculations: readonly { key: string; formula: string }[]
): readonly string[] | null {
  const keys = new Set(calculations.map((calculation) => calculation.key));
  const dependencies = new Map<string, readonly string[]>();
  for (const calculation of calculations) {
    try {
      dependencies.set(
        calculation.key,
        compileCalculation(calculation.formula).dependencies.filter((key) => keys.has(key))
      );
    } catch {
      // Invalid persisted formulas render as errors; they cannot participate in a live cycle.
      dependencies.set(calculation.key, []);
    }
  }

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
