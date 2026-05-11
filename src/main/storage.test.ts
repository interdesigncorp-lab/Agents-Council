import assert from "node:assert/strict";
import test from "node:test";
import type { CouncilTask } from "../shared/types.js";
import { normalizeTasks } from "./taskOrdering.js";

function task(id: string, status: CouncilTask["status"], order?: number): CouncilTask {
  return {
    id,
    title: id,
    status,
    ...(order !== undefined ? { order } : {}),
    markdown: "",
    acceptanceCriteria: "",
    definitionOfDone: "",
    images: [],
    createdAt: "2026-05-10T00:00:00.000Z",
    updatedAt: "2026-05-10T00:00:00.000Z"
  };
}

test("normalizeTasks preserves explicit ordering", () => {
  const normalized = normalizeTasks([task("third", "waiting", 3), task("first", "waiting", 1), task("second", "waiting", 2)]);

  assert.deepEqual(normalized.map((item) => item.id), ["first", "second", "third"]);
});

test("normalizeTasks allows only one in-progress task", () => {
  const normalized = normalizeTasks([task("one", "in_progress", 1), task("two", "in_progress", 2)]);

  assert.equal(normalized.filter((item) => item.status === "in_progress").length, 1);
  assert.equal(normalized.find((item) => item.id === "two")?.status, "waiting");
});
