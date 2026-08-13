import { describe, expect, it, vi } from "vitest";
import type { LinkedPropertyWriter } from "./contracts.ts";
import { MemoryLinkedPropertyStore } from "./memory-store.ts";
import { PropertyMutationCoordinator } from "./mutation-controller.ts";

describe("PropertyMutationCoordinator", () => {
  it("serializes rapid writes per file and makes the last accepted edit revertible", async () => {
    const store = new MemoryLinkedPropertyStore({
      "Task.md": { status: "todo" },
    });
    const writes: string[] = [];
    const writer: LinkedPropertyWriter = {
      async write(path, key, value) {
        writes.push(`start:${String(value)}`);
        await Promise.resolve();
        await store.write(path, key, value);
        writes.push(`end:${String(value)}`);
      },
    };
    const coordinator = new PropertyMutationCoordinator({
      reader: store,
      writer,
    });

    await Promise.all([
      coordinator.commit({
        targetPath: "Task.md",
        propertyKey: "status",
        value: "doing",
      }),
      coordinator.commit({
        targetPath: "Task.md",
        propertyKey: "status",
        value: "done",
      }),
    ]);

    expect(writes).toEqual([
      "start:doing",
      "end:doing",
      "start:done",
      "end:done",
    ]);
    expect(store.read("Task.md", "status")).toBe("done");
    expect(coordinator.status("Task.md", "status")).toEqual({ state: "saved" });
    expect(await coordinator.undoLast()).toBe(true);
    expect(store.read("Task.md", "status")).toBe("doing");
    expect(await coordinator.undoLast()).toBe(false);
  });

  it("deletes unset values and restores the previous raw value on undo", async () => {
    const store = new MemoryLinkedPropertyStore({
      "Task.md": { status: "todo" },
    });
    const coordinator = new PropertyMutationCoordinator({
      reader: store,
      writer: store,
    });
    await coordinator.commit({
      targetPath: "Task.md",
      propertyKey: "status",
      value: undefined,
    });
    expect(store.read("Task.md", "status")).toBeUndefined();
    await coordinator.undoLast();
    expect(store.read("Task.md", "status")).toBe("todo");
  });
});

describe("automatic and failed property mutations", () => {
  it("does not replace user undo history with an automatic write", async () => {
    const store = new MemoryLinkedPropertyStore({
      "Task.md": { status: "todo", total: 1 },
    });
    const coordinator = new PropertyMutationCoordinator({
      reader: store,
      writer: store,
    });

    await coordinator.commit({
      targetPath: "Task.md",
      propertyKey: "status",
      value: "done",
    });
    await coordinator.commit(
      { targetPath: "Task.md", propertyKey: "total", value: 2 },
      false,
    );

    expect(await coordinator.undoLast()).toBe(true);
    expect(store.read("Task.md", "status")).toBe("todo");
    expect(store.read("Task.md", "total")).toBe(2);
  });

  it("surfaces failures, keeps the previous value, and notifies observers", async () => {
    const store = new MemoryLinkedPropertyStore({
      "Task.md": { status: "todo" },
    });
    const changed = vi.fn();
    const coordinator = new PropertyMutationCoordinator({
      reader: store,
      writer: {
        async write() {
          throw new Error("YAML is malformed");
        },
      },
      onStateChanged: changed,
    });

    await expect(
      coordinator.commit({
        targetPath: "Task.md",
        propertyKey: "status",
        value: "done",
      }),
    ).rejects.toThrow("YAML is malformed");
    expect(store.read("Task.md", "status")).toBe("todo");
    expect(coordinator.status("Task.md", "status")).toEqual({
      state: "error",
      message: "YAML is malformed",
    });
    expect(changed).toHaveBeenCalled();
    coordinator.clearTargetStatuses("Task.md");
    expect(coordinator.status("Task.md", "status")).toEqual({ state: "idle" });
  });
});
