import assert from "node:assert/strict";
import test from "node:test";
import type { AgentDefinition, CouncilTask } from "../shared/types.js";
import {
  appendAntigravityOutbound,
  appendAntigravityReply,
  compactTaskConversation,
  createTaskConversation,
  latestAntigravityDirective,
  runAutonomousProgressReview,
  runTaskConversationRound,
  stopTaskConversation
} from "./taskConversation.js";

const task: CouncilTask = {
  id: "task-1",
  title: "Provider health tracking",
  status: "waiting",
  markdown: "Track provider health.",
  acceptanceCriteria: "- health state is visible",
  definitionOfDone: "- tests pass",
  images: [],
  createdAt: "2026-05-10T00:00:00.000Z",
  updatedAt: "2026-05-10T00:00:00.000Z"
};

const agents: AgentDefinition[] = [
  {
    id: "architect",
    name: "Architect",
    role: "Architecture",
    enabled: true,
    providerId: "anthropic",
    systemPrompt: "Review architecture."
  }
];

test("runTaskConversationRound records human prompt, pm message, and Antigravity directive", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "Start this");

  assert.equal(conversation.status, "running");
  assert.ok(conversation.messages.some((message) => message.actor === "human" && message.content === "Start this"));
  assert.ok(conversation.messages.some((message) => message.actor === "pm"));
  assert.match(latestAntigravityDirective(conversation) ?? "", /Track provider health/);
  assert.match(latestAntigravityDirective(conversation) ?? "", /Start this/);
});

test("appendAntigravityOutbound records only the raw prompt", () => {
  const conversation = createTaskConversation(task.id);
  const rawPrompt = "## Audit now\n\nOnly this markdown should be sent.";
  const next = appendAntigravityOutbound(conversation, rawPrompt);

  assert.equal(next.status, "running");
  assert.equal(next.messages.at(-1)?.actor, "antigravity_out");
  assert.equal(next.messages.at(-1)?.content, rawPrompt);
  assert.doesNotMatch(next.messages.at(-1)?.content ?? "", /Provider health tracking/);
});

test("stopTaskConversation marks conversation stopped and preserves messages", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const stopped = stopTaskConversation(conversation);

  assert.equal(stopped.status, "stopped");
  assert.ok(stopped.messages.length > conversation.messages.length);
});

test("appendAntigravityReply does not duplicate unchanged snapshots", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const first = appendAntigravityReply(conversation, "Antigravity is working.");
  const second = appendAntigravityReply(first, "Antigravity is working.");

  assert.equal(second.messages.length, first.messages.length);
});

test("appendAntigravityReply updates the latest Antigravity bubble while streaming", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const first = appendAntigravityReply(conversation, "Antigravity is working.");
  const second = appendAntigravityReply(first, "Antigravity is working.\n\nFiles modified.");

  assert.equal(second.messages.length, first.messages.length);
  assert.match(second.messages.at(-1)?.content ?? "", /Files modified/);
});

test("appendAntigravityReply ignores capture timestamp changes when deduplicating", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const first = appendAntigravityReply(conversation, "## Antigravity update\n\n**Captured:** first\n\nWorking.");
  const second = appendAntigravityReply(first, "## Antigravity update\n\n**Captured:** second\n\nWorking.");

  assert.equal(second.messages.length, first.messages.length);
  assert.equal(second.messages.at(-1)?.content, first.messages.at(-1)?.content);
});

test("appendAntigravityReply ignores source-only changes when content is unchanged", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const first = appendAntigravityReply(conversation, "## Antigravity update\n\n**Source:** Project — file A\n**Captured:** first\n\nDone.");
  const second = appendAntigravityReply(first, "## Antigravity update\n\n**Source:** Project — file B\n**Captured:** second\n\nDone.");

  assert.equal(second.messages.length, first.messages.length);
  assert.equal(second.messages.at(-1)?.content, first.messages.at(-1)?.content);
});

test("compactTaskConversation removes adjacent duplicate Antigravity snapshots", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const first = appendAntigravityReply(conversation, "## Antigravity update\n\n**Source:** Project\n**Captured:** first\n\nDone.");
  const duplicate = {
    ...first,
    messages: [
      ...first.messages,
      {
        ...first.messages.at(-1)!,
        id: "duplicate-message",
        content: "## Antigravity update\n\n**Source:** Project\n**Captured:** second\n\nDone."
      }
    ]
  };

  const compacted = compactTaskConversation(duplicate);

  assert.equal(compacted.messages.length, first.messages.length);
});

test("compactTaskConversation removes legacy human approval state", () => {
  const conversation = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const legacy = {
    ...conversation,
    humanInLoop: true,
    messages: [
      ...conversation.messages,
      {
        id: "legacy-human-loop",
        taskId: task.id,
        actor: "system" as const,
        label: "Human-in-loop",
        content: "Paused: human approval is required before sending to Antigravity.",
        createdAt: "2026-05-10T00:00:00.000Z"
      }
    ]
  };

  const compacted = compactTaskConversation(legacy);

  assert.equal("humanInLoop" in compacted, false);
  assert.equal(compacted.messages.some((message) => message.label === "Human-in-loop"), false);
});

test("runAutonomousProgressReview marks task done when Antigravity gives completion evidence", async () => {
  const conversation = appendAntigravityReply(
    runTaskConversationRound(createTaskConversation(task.id), task, agents, ""),
    "Done. Summary: implemented provider health tracking. Tests pass with npm test."
  );

  const mockProviders = [{ id: "mock-1", label: "Mock", provider: "mock", model: "mock", temperature: 0 }] as any[];
  const reviewed = await runAutonomousProgressReview(conversation, task, agents, mockProviders, 10);

  assert.equal(reviewed.status, "done");
  assert.ok(reviewed.messages.some((message) => message.content.includes("task is done")));
});

test("runAutonomousProgressReview pauses when max autonomous rounds is reached", async () => {
  const first = runTaskConversationRound(createTaskConversation(task.id), task, agents, "");
  const second = runTaskConversationRound(first, task, agents, "Follow up");
  const withReply = appendAntigravityReply(second, "Still working on it.");

  const mockProviders = [{ id: "mock-1", label: "Mock", provider: "mock", model: "mock", temperature: 0 }] as any[];
  const reviewed = await runAutonomousProgressReview(withReply, task, agents, mockProviders, 2);

  assert.equal(reviewed.status, "paused");
  assert.ok(reviewed.messages.some((message) => message.content.includes("round limit")));
});
