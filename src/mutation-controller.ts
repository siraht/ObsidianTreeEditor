import type {
  LinkedPropertyReader,
  LinkedPropertyWriter,
  PropertyMutationRequest,
  PropertyMutationStatus,
} from "./contracts.ts";

export interface PropertyMutationCoordinatorOptions {
  reader: LinkedPropertyReader;
  writer: LinkedPropertyWriter;
  onStateChanged?(targetPath: string, propertyKey: string): void;
}

interface AcceptedMutation extends PropertyMutationRequest {
  previous: unknown;
}

function cloneValue(value: unknown): unknown {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

function mutationKey(targetPath: string, propertyKey: string): string {
  return `${targetPath}\u0000${propertyKey}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message.trim() !== ""
    ? error.message
    : "Could not update frontmatter";
}

export class PropertyMutationCoordinator {
  readonly #reader: LinkedPropertyReader;
  readonly #writer: LinkedPropertyWriter;
  readonly #onStateChanged: (targetPath: string, propertyKey: string) => void;
  readonly #queues = new Map<string, Promise<void>>();
  readonly #pending = new Map<string, number>();
  readonly #statuses = new Map<string, PropertyMutationStatus>();
  #lastAccepted: AcceptedMutation | null = null;

  constructor(options: PropertyMutationCoordinatorOptions) {
    this.#reader = options.reader;
    this.#writer = options.writer;
    this.#onStateChanged = options.onStateChanged
      ? (targetPath, propertyKey) =>
          options.onStateChanged?.(targetPath, propertyKey)
      : () => undefined;
  }

  status(targetPath: string, propertyKey: string): PropertyMutationStatus {
    return (
      this.#statuses.get(mutationKey(targetPath, propertyKey)) ?? {
        state: "idle",
      }
    );
  }

  canUndo(): boolean {
    return this.#lastAccepted !== null;
  }

  async commit(
    request: PropertyMutationRequest,
    recordUndo = true,
  ): Promise<void> {
    const key = mutationKey(request.targetPath, request.propertyKey);
    this.#pending.set(key, (this.#pending.get(key) ?? 0) + 1);
    this.#setStatus(request.targetPath, request.propertyKey, {
      state: "saving",
    });

    return this.#enqueue(request.targetPath, async () => {
      const previous = cloneValue(
        this.#reader.read(request.targetPath, request.propertyKey),
      );
      try {
        await this.#writer.write(
          request.targetPath,
          request.propertyKey,
          request.value,
        );
        if (recordUndo) {
          this.#lastAccepted = { ...request, previous };
        }
        const remaining = (this.#pending.get(key) ?? 1) - 1;
        this.#pending.set(key, remaining);
        if (remaining === 0) {
          this.#setStatus(request.targetPath, request.propertyKey, {
            state: "saved",
          });
        }
      } catch (error) {
        const remaining = (this.#pending.get(key) ?? 1) - 1;
        this.#pending.set(key, remaining);
        this.#setStatus(request.targetPath, request.propertyKey, {
          state: "error",
          message: errorMessage(error),
        });
        throw error;
      }
    });
  }

  async undoLast(): Promise<boolean> {
    const accepted = this.#lastAccepted;
    if (accepted === null) {
      return false;
    }
    this.#lastAccepted = null;
    this.#setStatus(accepted.targetPath, accepted.propertyKey, {
      state: "saving",
    });
    try {
      await this.#enqueue(accepted.targetPath, () =>
        this.#writer.write(
          accepted.targetPath,
          accepted.propertyKey,
          accepted.previous,
        ),
      );
      this.#setStatus(accepted.targetPath, accepted.propertyKey, {
        state: "saved",
      });
      return true;
    } catch (error) {
      this.#lastAccepted = accepted;
      this.#setStatus(accepted.targetPath, accepted.propertyKey, {
        state: "error",
        message: errorMessage(error),
      });
      throw error;
    }
  }

  clearStatus(targetPath: string, propertyKey: string): void {
    this.#statuses.delete(mutationKey(targetPath, propertyKey));
    this.#onStateChanged(targetPath, propertyKey);
  }

  clearTargetStatuses(targetPath: string): void {
    const prefix = `${targetPath}\u0000`;
    let changed = false;
    for (const key of this.#statuses.keys()) {
      if (key.startsWith(prefix)) {
        this.#statuses.delete(key);
        changed = true;
      }
    }
    if (changed) {
      this.#onStateChanged(targetPath, "");
    }
  }

  async #enqueue(
    targetPath: string,
    operation: () => Promise<void>,
  ): Promise<void> {
    const previous = this.#queues.get(targetPath) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(operation);
    this.#queues.set(targetPath, current);
    try {
      await current;
    } finally {
      if (this.#queues.get(targetPath) === current) {
        this.#queues.delete(targetPath);
      }
    }
  }

  #setStatus(
    targetPath: string,
    propertyKey: string,
    status: PropertyMutationStatus,
  ): void {
    this.#statuses.set(mutationKey(targetPath, propertyKey), status);
    this.#onStateChanged(targetPath, propertyKey);
  }
}
