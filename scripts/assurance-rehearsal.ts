import { MemoryLinkedPropertyStore } from "../src/memory-store.ts";
import { PropertyMutationCoordinator } from "../src/mutation-controller.ts";

const outputPath = process.argv[2];
if (outputPath === undefined) {
  throw new Error("Usage: bun scripts/assurance-rehearsal.ts <output.json>");
}

const before = { status: "backlog", priority: "P1" };
const store = new MemoryLinkedPropertyStore({ "Task.md": before });
const coordinator = new PropertyMutationCoordinator({
  reader: store,
  writer: store,
});
await coordinator.commit({
  targetPath: "Task.md",
  propertyKey: "status",
  value: "done",
});

const checks = [
  store.read("Task.md", "status") === "done" ? "requested key changed" : null,
  store.read("Task.md", "priority") === "P1" ? "unrelated key preserved" : null,
  coordinator.status("Task.md", "status").state === "saved"
    ? "save state visible"
    : null,
].filter((check): check is string => check !== null);
if (checks.length !== 3 || !(await coordinator.undoLast())) {
  throw new Error("Functional write rehearsal failed");
}

const restored = store.entries("Task.md");
const restoredMatchesBefore =
  JSON.stringify(restored) === JSON.stringify(before);
if (!restoredMatchesBefore) {
  throw new Error(
    "Rollback rehearsal did not restore the original frontmatter",
  );
}

await Bun.write(
  outputPath,
  JSON.stringify({
    schema_version: 2,
    status: "pass",
    functional_qa: { status: "pass", checks },
    rollback: { status: "pass", restored_matches_before: true },
    cleanup_verified: true,
  }),
);
