import assert from "node:assert/strict";
import test from "node:test";
import type { CouncilTask } from "../shared/types.js";
import { fillMissingTaskFields } from "./taskAutofill.js";

const baseTask: CouncilTask = {
  id: "task-1",
  title: "Provider health tracking",
  status: "waiting",
  markdown: "",
  acceptanceCriteria: "",
  definitionOfDone: "",
  images: [],
  createdAt: "2026-05-10T00:00:00.000Z",
  updatedAt: "2026-05-10T00:00:00.000Z"
};

test("fillMissingTaskFields adds acceptance criteria and definition of done", () => {
  const filled = fillMissingTaskFields(baseTask);

  assert.match(filled.acceptanceCriteria, /Provider health tracking/);
  assert.match(filled.definitionOfDone, /Provider health tracking/);
  assert.match(filled.markdown, /## Context/);
});

test("fillMissingTaskFields preserves user-written fields", () => {
  const filled = fillMissingTaskFields({
    ...baseTask,
    markdown: "custom md",
    acceptanceCriteria: "- user criterion",
    definitionOfDone: "- user done"
  });

  assert.equal(filled.markdown, "custom md");
  assert.equal(filled.acceptanceCriteria, "- user criterion");
  assert.equal(filled.definitionOfDone, "- user done");
});
