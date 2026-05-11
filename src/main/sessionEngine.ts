import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AgentDefinition,
  AppConfig,
  AuditArtifact,
  CouncilAgent,
  CouncilMessage,
  CouncilSession,
  StartAuditInput
} from "../shared/types.js";
import { docsPath, workspaceRoot } from "./paths.js";
import { generateReview } from "./llm.js";
import { isConsensusSignal, parseStatusMarker } from "./statusMarkers.js";

export function createAgents(config?: AppConfig): CouncilAgent[] {
  const configuredAgents = config?.agentDefinitions?.filter((agent) => agent.enabled) ?? defaultAgentDefinitions();
  return [
    { id: "pm", role: "Project Manager", enabled: true, latestStatus: "missing" },
    ...configuredAgents.map((agent) => ({
      id: agent.id,
      role: agent.role,
      enabled: agent.enabled,
      providerId: agent.providerId,
      ...(agent.model ? { model: agent.model } : {}),
      systemPrompt: agent.systemPrompt,
      ...(agent.isDevilAdvocate ? { isDevilAdvocate: agent.isDevilAdvocate } : {}),
      latestStatus: "missing" as const
    }))
  ];
}

export async function createAuditSession(input: StartAuditInput, config?: AppConfig): Promise<CouncilSession> {
  const now = new Date().toISOString();
  const slug = slugify(input.title || path.basename(input.targetPath) || `audit-${Date.now()}`);
  const artifact: AuditArtifact = {
    id: crypto.randomUUID(),
    targetPath: input.targetPath,
    title: input.title || "Antigravity audit target",
    summary: input.summary || "Manual audit target created in Agents Council.",
    log: input.log || "",
    diff: input.diff || "",
    createdAt: now
  };

  const sessionId = crypto.randomUUID();
  const kickoff: CouncilMessage = {
    id: crypto.randomUUID(),
    sessionId,
    agentId: "pm",
    role: "Project Manager",
    round: 0,
    content: `Agents Council, Antigravity produced "${artifact.title}". Review the output from your own role. AUDIT mode is active, so approval requires every member to explicitly clear their concerns and the final PM consensus marker.`,
    statusMarker: "missing",
    createdAt: now
  };

  return {
    id: sessionId,
    slug: uniqueSlug(slug),
    mode: "audit",
    state: "pm_kickoff",
    auditTarget: artifact.targetPath,
    roundNumber: 0,
    createdAt: now,
    updatedAt: now,
    artifact,
    messages: [kickoff],
    agents: createAgents(config),
    warnings: []
  };
}

export async function runCouncilRound(session: CouncilSession, config: AppConfig): Promise<CouncilSession> {
  if (!session.artifact) {
    return { ...session, warnings: [...session.warnings, "No audit artifact is attached."] };
  }

  const memberAgents = session.agents.filter((agent) => agent.role !== "Project Manager" && agent.enabled);
  if (memberAgents.length === 0) {
    return { ...session, warnings: [...session.warnings, "No enabled audit agents are configured."] };
  }

  const fallbackProvider = config.llmProviders.find((item) => item.enabled) ?? config.llmProviders[0];
  if (!fallbackProvider) {
    return { ...session, warnings: [...session.warnings, "No LLM provider is configured."] };
  }

  const round = session.roundNumber + 1;
  let nextSession: CouncilSession = {
    ...session,
    roundNumber: round,
    state: "member_review",
    updatedAt: new Date().toISOString()
  };

  for (const agent of memberAgents) {
    const provider = resolveAgentProvider(agent, config, fallbackProvider);
    const content = await generateReview({
      provider,
      role: agent.role,
      ...(agent.systemPrompt ? { systemPrompt: agent.systemPrompt } : {}),
      round,
      artifact: session.artifact,
      previousMessages: nextSession.messages
    });

    const marker = parseStatusMarker(content);
    const message: CouncilMessage = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      agentId: agent.id,
      role: agent.role,
      round,
      content,
      statusMarker: marker.status,
      ...(marker.reason ? { statusReason: marker.reason } : {}),
      createdAt: new Date().toISOString()
    };

    nextSession = {
      ...nextSession,
      messages: [...nextSession.messages, message],
      agents: nextSession.agents.map((agent) =>
        agent.id === message.agentId
          ? {
              ...agent,
              latestStatus: marker.status,
              ...(marker.reason ? { latestReason: marker.reason } : {})
            }
          : agent
      )
    };
  }

  return synthesizePm(nextSession);
}

export async function writeApproval(session: CouncilSession): Promise<CouncilSession> {
  const dir = docsPath("sessions", session.slug);
  await fs.mkdir(dir, { recursive: true });
  const approvedPath = path.join(dir, "APPROVED.md");
  await fs.writeFile(
    approvedPath,
    `# Agents Council Approval

Mode: ${session.mode}
Audit target: ${session.auditTarget ?? "unknown"}
Approved at: ${new Date().toISOString()}

Agents Council approved Antigravity's work.
`,
    "utf8"
  );

  return {
    ...session,
    state: "approved",
    approvedPath,
    updatedAt: new Date().toISOString()
  };
}

export async function writeDirective(session: CouncilSession): Promise<CouncilSession> {
  const dir = docsPath("sessions", session.slug);
  await fs.mkdir(dir, { recursive: true });
  const directivePath = path.join(dir, "directive.md");
  const concerns = session.messages.filter((message) => message.statusMarker === "concern");
  const questions = session.messages.filter((message) => message.statusMarker === "question");
  const requiredFixes = concerns.length > 0 ? concerns : questions;

  await fs.writeFile(
    directivePath,
    `# Agents Council Directive

Mode: ${session.mode}
Audit target: ${session.auditTarget ?? "unknown"}
Created at: ${new Date().toISOString()}

## Required Fixes

${requiredFixes.map((message, index) => `${index + 1}. ${message.role}: ${message.statusReason ?? firstLine(message.content)}`).join("\n")}

## Evidence Required In Antigravity Response

1. Summarize the exact code changes made in response to each point.
2. Attach or cite the tests that prove the correction.
3. Call out any remaining limitation or follow-up explicitly.
`,
    "utf8"
  );

  return {
    ...session,
    state: "issue_directive",
    directivePath,
    updatedAt: new Date().toISOString()
  };
}

export async function loadArtifactFromPath(targetPath: string): Promise<Partial<StartAuditInput>> {
  try {
    const stat = await fs.stat(targetPath);
    if (stat.isDirectory()) {
      const files = await fs.readdir(targetPath);
      const markdown = files.find((file) => file.endsWith(".md"));
      if (!markdown) return {};
      const fullPath = path.join(targetPath, markdown);
      const log = await fs.readFile(fullPath, "utf8");
      return { title: path.basename(targetPath), log, summary: firstLine(log) };
    }

    const log = await fs.readFile(targetPath, "utf8");
    return { title: path.basename(targetPath), log, summary: firstLine(log) };
  } catch {
    return {};
  }
}

function synthesizePm(session: CouncilSession): CouncilSession {
  const latestMembers = session.agents.filter((agent) => agent.role !== "Project Manager" && agent.enabled);
  const concerns = latestMembers.filter((agent) => agent.latestStatus === "concern");
  const questions = latestMembers.filter((agent) => agent.latestStatus === "question" || agent.latestStatus === "missing");
  const allGreen = latestMembers.every((agent) => agent.latestStatus === "no_concern");

  let content = "";
  let state: CouncilSession["state"] = "pm_synthesize";

  if (concerns.length > 0) {
    state = "issue_directive";
    content = `I see ${concerns.length} blocking concern(s). I will prepare a correction directive for Antigravity instead of approving this audit.\n\n${concerns.map((agent) => `- ${agent.role}: ${agent.latestReason ?? "Concern requires action"}`).join("\n")}`;
  } else if (questions.length > 0) {
    state = "member_followup";
    content = `We are not ready to approve. I need follow-up from: ${questions.map((agent) => agent.role).join(", ")}. Round ${session.roundNumber + 1} should resolve these questions or turn them into a directive.`;
  } else if (allGreen && session.roundNumber < 2) {
    state = "member_followup";
    content = "Round 1 has no blockers, but approval requires a minimum of 2 rounds. Agents Council, review each other's notes and explicitly say whether anything remains.";
  } else {
    state = "consensus_pending";
    content = `Everyone has explicitly cleared their role-specific concerns after ${session.roundNumber} rounds. I asked for remaining objections and none remain. The audit is approved.\n.`;
  }

  const marker = isConsensusSignal(content) ? "no_concern" : "missing";
  const pmMessage: CouncilMessage = {
    id: crypto.randomUUID(),
    sessionId: session.id,
    agentId: "pm",
    role: "Project Manager",
    round: session.roundNumber,
    content,
    statusMarker: marker,
    createdAt: new Date().toISOString()
  };

  return {
    ...session,
    state,
    updatedAt: new Date().toISOString(),
    messages: [...session.messages, pmMessage],
    warnings: diversityWarnings(session)
  };
}

function diversityWarnings(session: CouncilSession): string[] {
  const warning = session.agents.some((agent) => agent.role === "Devil's Advocate" && agent.enabled)
    ? []
    : ["No enabled Devil's Advocate agent is configured."];
  return [...new Set([...session.warnings, ...warning])];
}

function resolveAgentProvider(
  agent: CouncilAgent,
  config: AppConfig,
  fallbackProvider: AppConfig["llmProviders"][number]
): AppConfig["llmProviders"][number] {
  const configured = config.llmProviders.find((provider) => provider.id === agent.providerId && provider.enabled) ?? fallbackProvider;
  return {
    ...configured,
    model: agent.model?.trim() || configured.model
  };
}

function defaultAgentDefinitions(): AgentDefinition[] {
  return [
    {
      id: "architect",
      name: "Architect",
      role: "Architect",
      enabled: true,
      providerId: "anthropic",
      systemPrompt:
        "You are the Architect. Review architecture, boundaries, maintainability, ADR needs, abstractions, and integration shape. Be concrete and evidence-driven."
    },
    {
      id: "security-reviewer",
      name: "Security Reviewer",
      role: "Security Reviewer",
      enabled: true,
      providerId: "anthropic",
      systemPrompt:
        "You are the Security Reviewer. Review secrets, auth, permissions, injection risks, data exposure, and wire-level proof. Block approval when security evidence is weak."
    },
    {
      id: "tester",
      name: "Tester",
      role: "Tester",
      enabled: true,
      providerId: "anthropic",
      systemPrompt:
        "You are the Tester. Review test coverage, regression risk, edge cases, isolation, fixtures, and whether the evidence proves the claimed behavior."
    },
    {
      id: "ux-critic",
      name: "UX Critic",
      role: "UX Critic",
      enabled: true,
      providerId: "anthropic",
      systemPrompt:
        "You are the UX Critic. Review workflow clarity, information hierarchy, empty states, error recovery, and whether a user can understand what to do next."
    },
    {
      id: "devils-advocate",
      name: "Devil's Advocate",
      role: "Devil's Advocate",
      enabled: true,
      providerId: "anthropic",
      isDevilAdvocate: true,
      systemPrompt:
        "You are the devil's advocate. Even if everything looks fine, find at least one potential weakness or edge case. Only give no concern after you confirm the concern is unfounded."
    }
  ];
}

function firstLine(text: string): string {
  return text.trim().split(/\r?\n/).find(Boolean)?.slice(0, 180) ?? "No summary provided.";
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "session";
}

function uniqueSlug(base: string): string {
  return `${base}-${new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)}`;
}
