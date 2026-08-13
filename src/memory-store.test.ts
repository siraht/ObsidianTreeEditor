import { describe, expect, it } from "vitest";
import { MemoryLinkedPropertyStore } from "./memory-store.ts";

describe("MemoryLinkedPropertyStore", () => {
  it("supports isolated test reads, updates, and target deletion", () => {
    const store = new MemoryLinkedPropertyStore({
      "notes/A.md": { status: "todo", count: 2 }
    });
    expect(store.read("notes/A.md", "status")).toBe("todo");
    store.set("notes/A.md", "status", "done");
    expect(store.read("notes/A.md", "status")).toBe("done");
    expect(store.read("notes/A.md", "count")).toBe(2);
    expect(store.delete("notes/A.md")).toBe(true);
    expect(store.read("notes/A.md", "status")).toBeUndefined();
  });
});
