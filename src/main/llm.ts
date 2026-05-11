import type { AuditArtifact, CouncilMessage, LlmProviderConfig, AgentRole } from "../shared/types.js";

interface GenerateReviewInput {
  provider: LlmProviderConfig;
  role: Exclude<AgentRole, "Project Manager">;
  systemPrompt?: string;
  round: number;
  artifact: AuditArtifact;
  previousMessages: CouncilMessage[];
}

export interface GenerateTaskReviewInput {
  provider: LlmProviderConfig;
  agentName: string;
  systemPrompt: string;
  taskTitle: string;
  taskDescription: string;
  conversationHistory: string;
}

export async function generateReview(input: GenerateReviewInput): Promise<string> {
  if (input.provider.provider === "openai_compatible") {
    return callOpenAiCompatible(input);
  }

  if (input.provider.provider === "anthropic") {
    return callAnthropic(input);
  }

  return providerFailureReview(input, `Unsupported LLM provider: ${String(input.provider.provider)}.`);
}

export async function generateAgentTaskReview(input: GenerateTaskReviewInput): Promise<string> {
  if (String(input.provider.provider) === "mock") {
    if (input.conversationHistory.includes("Still working on it.")) {
      return `Mock evaluation completed.\n\n🔴 CONCERN`;
    }
    return `Mock evaluation completed.\n\n🟢 NO CONCERN`;
  }

  if (input.provider.provider === "openai_compatible") {
    return callOpenAiCompatibleTask(input);
  }

  if (input.provider.provider === "anthropic") {
    return callAnthropicTask(input);
  }

  return `I could not run the review because the configured LLM provider is not available.\n\nReason: Unsupported LLM provider: ${String(input.provider.provider)}.\n\n🔴 CONCERN — Unsupported provider`;
}

export async function testLlmProviderConnection(provider: LlmProviderConfig): Promise<{ ok: boolean; message: string }> {
  const apiKey = resolveApiKey(provider);
  if (!apiKey) {
    return { ok: false, message: `Missing API key for ${provider.label}.` };
  }

  try {
    const response =
      provider.provider === "anthropic"
        ? await fetch(`${provider.baseUrl ?? "https://api.anthropic.com/v1"}/messages`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": apiKey,
              "anthropic-version": "2023-06-01"
            },
            body: JSON.stringify({
              model: provider.model,
              max_tokens: 24,
              temperature: 0,
              messages: [{ role: "user", content: "Reply with OK." }]
            })
          })
        : await fetch(`${provider.baseUrl ?? "https://api.openai.com/v1"}/chat/completions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
              model: provider.model,
              temperature: 0,
              max_tokens: 24,
              messages: [{ role: "user", content: "Reply with OK." }]
            })
          });

    if (!response.ok) {
      const detail = await response.text();
      return {
        ok: false,
        message: `${provider.label} failed: ${response.status} ${response.statusText}${detail ? ` - ${detail.slice(0, 180)}` : ""}`
      };
    }

    return { ok: true, message: `${provider.label} responded successfully.` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

async function callOpenAiCompatible(input: GenerateReviewInput): Promise<string> {
  const apiKey = resolveApiKey(input.provider);
  if (!apiKey) {
    return providerFailureReview(input, `No API key found for ${input.provider.label}.`);
  }

  const response = await fetch(`${input.provider.baseUrl ?? "https://api.openai.com/v1"}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: input.provider.model,
      temperature: input.provider.temperature,
      messages: [
        { role: "system", content: memberSystemPrompt(input.role, input.systemPrompt) },
        { role: "user", content: reviewUserPrompt(input) }
      ]
    })
  });

  if (!response.ok) {
    return providerFailureReview(input, `Provider error ${response.status} from ${input.provider.label}.`);
  }

  const json = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? providerFailureReview(input, `${input.provider.label} returned no content.`);
}

async function callAnthropic(input: GenerateReviewInput): Promise<string> {
  const apiKey = resolveApiKey(input.provider);
  if (!apiKey) {
    return providerFailureReview(input, `No API key found for ${input.provider.label}.`);
  }

  const response = await fetch(`${input.provider.baseUrl ?? "https://api.anthropic.com/v1"}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: input.provider.model,
      max_tokens: 1400,
      temperature: input.provider.temperature,
      system: memberSystemPrompt(input.role, input.systemPrompt),
      messages: [{ role: "user", content: reviewUserPrompt(input) }]
    })
  });

  if (!response.ok) {
    return providerFailureReview(input, `Provider error ${response.status} from ${input.provider.label}.`);
  }

  const json = (await response.json()) as { content?: Array<{ type: string; text?: string }> };
  return json.content?.find((part) => part.type === "text")?.text ?? providerFailureReview(input, `${input.provider.label} returned no content.`);
}

async function callOpenAiCompatibleTask(input: GenerateTaskReviewInput): Promise<string> {
  const apiKey = resolveApiKey(input.provider);
  if (!apiKey) {
    return `No API key found for ${input.provider.label}.\n\n🔴 CONCERN — Missing API key`;
  }

  const response = await fetch(`${input.provider.baseUrl ?? "https://api.openai.com/v1"}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: input.provider.model,
      temperature: input.provider.temperature,
      messages: [
        { role: "system", content: taskSystemPrompt(input.systemPrompt) },
        { role: "user", content: taskUserPrompt(input) }
      ]
    })
  });

  if (!response.ok) {
    return `Provider error ${response.status} from ${input.provider.label}.\n\n🔴 CONCERN — API Error`;
  }

  const json = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? `No content returned from ${input.provider.label}.\n\n🔴 CONCERN — Empty response`;
}

async function callAnthropicTask(input: GenerateTaskReviewInput): Promise<string> {
  const apiKey = resolveApiKey(input.provider);
  if (!apiKey) {
    return `No API key found for ${input.provider.label}.\n\n🔴 CONCERN — Missing API key`;
  }

  const response = await fetch(`${input.provider.baseUrl ?? "https://api.anthropic.com/v1"}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: input.provider.model,
      max_tokens: 1400,
      temperature: input.provider.temperature,
      system: taskSystemPrompt(input.systemPrompt),
      messages: [{ role: "user", content: taskUserPrompt(input) }]
    })
  });

  if (!response.ok) {
    return `Provider error ${response.status} from ${input.provider.label}.\n\n🔴 CONCERN — API Error`;
  }

  const json = (await response.json()) as { content?: Array<{ type: string; text?: string }> };
  return json.content?.find((part) => part.type === "text")?.text ?? `No content returned from ${input.provider.label}.\n\n🔴 CONCERN — Empty response`;
}

function resolveApiKey(provider: LlmProviderConfig): string | undefined {
  const configured = provider.apiKey?.trim();
  if (configured) return configured;

  if (provider.apiKeyEnv) {
    const fromEnv = process.env[provider.apiKeyEnv]?.trim();
    if (fromEnv) return fromEnv;
  }

  return undefined;
}

function memberSystemPrompt(role: Exclude<AgentRole, "Project Manager">, customPrompt?: string): string {
  const base = customPrompt?.trim() || `You are ${role}, a member of an audit council reviewing Antigravity's completed work.
Review only from your role. Be concrete and evidence-driven.

At the end of EVERY response you give in this audit session, include EXACTLY ONE of these status markers on its own line:
🔴 CONCERN — [if you have a concern that requires action]
🟡 QUESTION — [if you need clarification before deciding]
🟢 NO CONCERN — [if you have nothing to add or block]
The orchestrator parses this marker. It must be on its own line, exactly as shown.`;

  if (base.includes("🔴 CONCERN") && base.includes("🟢 NO CONCERN")) {
    return base;
  }

  return `${base}

At the end of EVERY response you give in this audit session, include EXACTLY ONE of these status markers on its own line:
🔴 CONCERN — [if you have a concern that requires action]
🟡 QUESTION — [if you need clarification before deciding]
🟢 NO CONCERN — [if you have nothing to add or block]
The orchestrator parses this marker. It must be on its own line, exactly as shown.`;
}

function reviewUserPrompt(input: GenerateReviewInput): string {
  const prior = input.previousMessages
    .slice(-10)
    .map((message) => `${message.role}: ${message.content}`)
    .join("\n\n");

  return `Round: ${input.round}
Audit target: ${input.artifact.targetPath}
Title: ${input.artifact.title}

Summary:
${input.artifact.summary}

Session log:
${input.artifact.log.slice(0, 12000)}

Diff:
${input.artifact.diff.slice(0, 24000)}

Previous Agents Council messages:
${prior || "None yet."}`;
}

function providerFailureReview(input: GenerateReviewInput, reason: string): string {
  return `I could not run the ${input.role} review because the configured LLM provider is not available.

Reason: ${reason}

🔴 CONCERN — ${reason}`;
}

function taskSystemPrompt(customPrompt: string): string {
  const base = customPrompt.trim();
  if (base.includes("🔴 CONCERN") && base.includes("🟢 NO CONCERN")) {
    return base;
  }

  return `${base}

At the end of EVERY response you give, include EXACTLY ONE of these status markers on its own line:
🔴 CONCERN — [if you have a concern that requires action, or if Antigravity's response is insufficient]
🟡 QUESTION — [if you need clarification from Antigravity before deciding]
🟢 NO CONCERN — [if you are completely satisfied with Antigravity's response and the task can be marked as done]
The orchestrator parses this marker. It must be on its own line, exactly as shown.`;
}

function taskUserPrompt(input: GenerateTaskReviewInput): string {
  return `Task: ${input.taskTitle}
Description:
${input.taskDescription}

Conversation History (including Antigravity's response and any agents before you):
${input.conversationHistory}

Please evaluate Antigravity's latest response according to your role. Remember to output exactly one status marker at the end.`;
}
