import type {
  LinkedPropertyCatalog,
  LinkedPropertyReader,
  LinkedPropertyWriter,
} from "./contracts.ts";

export class MemoryLinkedPropertyStore
  implements LinkedPropertyReader, LinkedPropertyWriter, LinkedPropertyCatalog
{
  readonly #files = new Map<string, Record<string, unknown>>();

  constructor(seed: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {}) {
    for (const [path, values] of Object.entries(seed)) {
      this.#files.set(path, { ...values });
    }
  }

  read(targetPath: string, propertyKey: string): unknown {
    return this.#files.get(targetPath)?.[propertyKey];
  }

  entries(targetPath: string): Readonly<Record<string, unknown>> {
    return { ...(this.#files.get(targetPath) ?? {}) };
  }

  async write(
    targetPath: string,
    propertyKey: string,
    value: unknown
  ): Promise<void> {
    if (value === undefined) {
      const current = { ...(this.#files.get(targetPath) ?? {}) };
      delete current[propertyKey];
      this.#files.set(targetPath, current);
      return;
    }
    this.set(targetPath, propertyKey, value);
  }

  set(targetPath: string, propertyKey: string, value: unknown): void {
    const current = this.#files.get(targetPath) ?? {};
    this.#files.set(targetPath, { ...current, [propertyKey]: value });
  }

  delete(targetPath: string): boolean {
    return this.#files.delete(targetPath);
  }
}
