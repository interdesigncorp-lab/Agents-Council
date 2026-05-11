import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AgentDefinition,
  AntigravityModelConfig,
  AppConfig,
  AppLanguage,
  CouncilSession,
  CouncilTask,
  CouncilTaskImage,
  QuickPromptConfig,
  TaskConversation
} from "../shared/types.js";
import { dataPath } from "./paths.js";
import { compactTaskConversation } from "./taskConversation.js";
import { normalizeTasks } from "./taskOrdering.js";

const CONFIG_FILE = dataPath("config.json");
const SESSIONS_FILE = dataPath("sessions.json");
const TASKS_FILE = dataPath("tasks.json");
const CONVERSATIONS_FILE = dataPath("task-conversations.json");
const TASK_ASSETS_DIR = dataPath("task-assets");

export const defaultConfig: AppConfig = {
  language: "en",
  llmProviders: [
    {
      id: "openai-compatible",
      label: "ChatGPT / OpenAI",
      provider: "openai_compatible",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-5.2",
      apiKeyEnv: "OPENAI_API_KEY",
      temperature: 0.2,
      enabled: false
    },
    {
      id: "anthropic",
      label: "Claude / Anthropic",
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      model: "claude-sonnet-4-5",
      apiKeyEnv: "ANTHROPIC_API_KEY",
      temperature: 0.2,
      enabled: false
    },
    {
      id: "perplexity",
      label: "Perplexity",
      provider: "openai_compatible",
      baseUrl: "https://api.perplexity.ai",
      model: "sonar-pro",
      apiKeyEnv: "PERPLEXITY_API_KEY",
      temperature: 0.2,
      enabled: false
    }
  ],
  agentDefinitions: defaultAgentDefinitions(),
  antigravityModels: defaultAntigravityModels(),
  quickPrompts: defaultQuickPrompts(),
  onboarding: {
    completed: false,
    languageSelected: false
  },
  automation: {
    maxRounds: 10
  },
  bridge: {
    inboundEnabled: false,
    outputRoots: [],
    quietPeriodMs: 2000,
    outboundAdapter: "direct_chat",
    directiveOutbox: "docs/antigravity-outbox",
    antigravityCommand: "antigravity",
    autonomousOutbound: false,
    cdp: {
      enabled: true,
      host: "127.0.0.1",
      port: 9000,
      targetHint: "antigravity"
    }
  }
};

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(path.dirname(CONFIG_FILE), { recursive: true });
}

export async function loadConfig(): Promise<AppConfig> {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(CONFIG_FILE, "utf8");
    return normalizeConfig(JSON.parse(raw) as Partial<AppConfig>);
  } catch {
    await saveConfig(defaultConfig);
    return defaultConfig;
  }
}

export async function saveConfig(config: AppConfig): Promise<AppConfig> {
  await ensureDataDir();
  await fs.writeFile(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return config;
}

export async function loadSessions(): Promise<CouncilSession[]> {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(SESSIONS_FILE, "utf8");
    return JSON.parse(raw) as CouncilSession[];
  } catch {
    await saveSessions([]);
    return [];
  }
}

export async function saveSessions(sessions: CouncilSession[]): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(SESSIONS_FILE, `${JSON.stringify(sessions, null, 2)}\n`, "utf8");
}

export async function loadTasks(): Promise<CouncilTask[]> {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(TASKS_FILE, "utf8");
    const tasks = JSON.parse(raw) as CouncilTask[];
    return tasks.length > 0 ? normalizeTasks(tasks) : [createDefaultTask()];
  } catch {
    const tasks = [createDefaultTask()];
    await saveTasks(tasks);
    return tasks;
  }
}

export async function saveTasks(tasks: CouncilTask[]): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(TASKS_FILE, `${JSON.stringify(normalizeTasks(tasks), null, 2)}\n`, "utf8");
}

export async function loadTaskConversations(): Promise<TaskConversation[]> {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(CONVERSATIONS_FILE, "utf8");
    return (JSON.parse(raw) as TaskConversation[]).map(compactTaskConversation);
  } catch {
    await saveTaskConversations([]);
    return [];
  }
}

export async function saveTaskConversations(conversations: TaskConversation[]): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(CONVERSATIONS_FILE, `${JSON.stringify(conversations.map(compactTaskConversation), null, 2)}\n`, "utf8");
}

export function createDefaultTask(
  language: AppLanguage = "en",
  providerId?: string,
  model?: string,
  antigravityModel?: string
): CouncilTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: language === "hu" ? "Új fejlesztési feladat" : "New development task",
    status: "backlog",
    order: Date.now(),
    ...(providerId ? { providerId } : {}),
    ...(model ? { model } : {}),
    ...(antigravityModel ? { antigravityModel } : {}),
    markdown: language === "hu" ? "## Leírás\n\n\n## Kontextus\n\n" : "## Description\n\n\n## Context\n\n",
    acceptanceCriteria: "",
    definitionOfDone: "",
    images: [],
    createdAt: now,
    updatedAt: now
  };
}

export async function importTaskImages(paths: string[]): Promise<CouncilTaskImage[]> {
  await fs.mkdir(TASK_ASSETS_DIR, { recursive: true });
  const imported: CouncilTaskImage[] = [];

  for (const sourcePath of paths) {
    const ext = path.extname(sourcePath);
    const name = path.basename(sourcePath);
    const id = crypto.randomUUID();
    const targetPath = path.join(TASK_ASSETS_DIR, `${id}${ext}`);
    await fs.copyFile(sourcePath, targetPath);
    imported.push({
      id,
      name,
      path: targetPath,
      createdAt: new Date().toISOString()
    });
  }

  return imported;
}

function normalizeConfig(config: Partial<AppConfig>): AppConfig {
  const configuredProviders = (config.llmProviders ?? []).filter(
    (provider) => provider.id !== "mock-council" && String(provider.provider) !== "mock"
  );
  const providerIds = new Set(defaultConfig.llmProviders.map((provider) => provider.id));
  const mergedProviders = defaultConfig.llmProviders.map((provider) => ({
    ...provider,
    ...configuredProviders.find((configured) => configured.id === provider.id)
  }));
  const customProviders = configuredProviders.filter((provider) => !providerIds.has(provider.id));
  const llmProviders = [...mergedProviders, ...customProviders];
  const language = isAppLanguage(config.language) ? config.language : defaultConfig.language;

  return {
    language,
    llmProviders,
    agentDefinitions: normalizeAgentDefinitions(config.agentDefinitions, llmProviders, language),
    antigravityModels: normalizeAntigravityModels(config.antigravityModels),
    quickPrompts: normalizeQuickPrompts(config.quickPrompts, language),
    onboarding: {
      ...defaultConfig.onboarding,
      ...(config.onboarding ?? {})
    },
    automation: {
      ...defaultConfig.automation,
      ...(config.automation ?? {}),
      maxRounds: normalizeMaxRounds(config.automation?.maxRounds)
    },
    bridge: {
      ...defaultConfig.bridge,
      ...(config.bridge ?? {}),
      cdp: {
        ...defaultConfig.bridge.cdp,
        ...(config.bridge?.cdp ?? {})
      }
    }
  };
}

function normalizeMaxRounds(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return defaultConfig.automation.maxRounds;
  return Math.min(50, Math.max(1, Math.round(value)));
}

function defaultAntigravityModels(): AntigravityModelConfig[] {
  return [
    { id: "gemini-31-pro-high", label: "Gemini 3.1 Pro (High)", enabled: true },
    { id: "gemini-31-pro-low", label: "Gemini 3.1 Pro (Low)", enabled: true },
    { id: "gemini-3-flash", label: "Gemini 3 Flash", enabled: true },
    { id: "claude-sonnet-46-thinking", label: "Claude Sonnet 4.6 (Thinking)", enabled: true },
    { id: "claude-opus-46-thinking", label: "Claude Opus 4.6 (Thinking)", enabled: true },
    { id: "gpt-oss-120b-medium", label: "GPT-OSS 120B (Medium)", enabled: true }
  ];
}

function defaultQuickPrompts(language: AppLanguage = "en"): QuickPromptConfig[] {
  const isHu = language === "hu";
  
  return [
    {
      id: "audit-current-work",
      title: isHu ? "Auditáld a mostani munkát" : "Audit current work",
      markdown: isHu 
        ? "Nézd át a jelenlegi munkát audit szemmel. Keresd meg a hibákat, hiányzó teszteket, regressziós kockázatokat és dokumentációs réseket."
        : "Review the current work with an auditor's eye. Look for bugs, missing tests, regression risks, and documentation gaps.",
      attachToEveryChatRequest: false
    },
    {
      id: "fix-found-issues",
      title: isHu ? "Javítsd a talált hibákat" : "Fix found issues",
      markdown: isHu
        ? "Javítsd a korábbi auditban felsorolt problémákat. A végén írd le pontosan, mit módosítottál, és milyen ellenőrzést futtattál."
        : "Fix the issues listed in the previous audit. At the end, describe exactly what you modified and what checks you ran.",
      attachToEveryChatRequest: false
    },
    {
      id: "add-tests",
      title: isHu ? "Adj hozzá teszteket" : "Add tests",
      markdown: isHu
        ? "Egészítsd ki a megoldást célzott regressziós tesztekkel. A tesztek bizonyítsák a tényleges viselkedést, ne csak konfigurációt ellenőrizzenek."
        : "Supplement the solution with targeted regression tests. The tests should prove the actual behavior, not just check configuration.",
      attachToEveryChatRequest: false
    },
    {
      id: "summarize-progress",
      title: isHu ? "Foglalj össze" : "Summarize progress",
      markdown: isHu
        ? "Foglalj össze röviden: mi készült el, mi maradt nyitva, milyen fájlok változtak, és mi a következő legfontosabb lépés."
        : "Summarize briefly: what is done, what is still open, what files changed, and what is the most important next step.",
      attachToEveryChatRequest: false
    },
    {
      id: "stop-and-ask",
      title: isHu ? "Állj meg és kérdezz" : "Stop and ask",
      markdown: isHu
        ? "Állj meg, ne írj tovább kódot. Tedd fel a legfontosabb tisztázó kérdéseket, amelyek nélkül kockázatos lenne folytatni."
        : "Stop and do not write any more code. Ask the most important clarifying questions without which it would be risky to continue.",
      attachToEveryChatRequest: false
    },
    {
      id: "security-audit",
      title: "Security Audit",
      markdown: isHu
        ? "Nézd át ezt a feature-t security szempontból.\nKeress auth hibákat, tenant escape-et, AI abuse lehetőségeket, workflow bypassokat és adatvédelmi kockázatokat."
        : "Review this feature from a security perspective.\nLook for auth vulnerabilities, tenant escape issues, AI abuse opportunities, workflow bypasses, and data privacy risks.",
      attachToEveryChatRequest: false
    },
    {
      id: "ux-critique",
      title: "UX Critique",
      markdown: isHu
        ? "Elemezd ezt a flowt UX szempontból.\nKeresd a friction pontokat, túlkomplikált részeket, gyenge CTA-kat és javasolj egyszerűbb működést."
        : "Analyze this flow from a UX perspective.\nLook for friction points, overcomplicated areas, weak CTAs, and suggest simpler mechanics.",
      attachToEveryChatRequest: false
    },
    {
      id: "architecture-review",
      title: "Architecture Review",
      markdown: isHu
        ? "Elemezd a jelenlegi architektúrát.\nKeresd a scaling bottleneckeket, coupling problémákat, technical debtet és javasolj stabilabb struktúrát."
        : "Analyze the current architecture.\nLook for scaling bottlenecks, coupling issues, technical debt, and suggest a more stable structure.",
      attachToEveryChatRequest: false
    },
    {
      id: "break-down-into-tasks",
      title: "Break Down Into Tasks",
      markdown: isHu
        ? "Bontsd le ezt a projektet végrehajtható taskokra.\nKészíts dependency sorrendet, prioritást és javasolj párhuzamosítható részeket."
        : "Break down this project into actionable tasks.\nCreate a dependency sequence, set priorities, and suggest parallelizable parts.",
      attachToEveryChatRequest: false
    }
  ];
}

function normalizeAntigravityModels(configured: AntigravityModelConfig[] | undefined): AntigravityModelConfig[] {
  if (!configured || configured.length === 0) return defaultAntigravityModels();

  const defaults = defaultAntigravityModels();
  const defaultIds = new Set(defaults.map((model) => model.id));
  const mergedDefaults = defaults.map((model) => ({
    ...model,
    ...configured.find((configuredModel) => configuredModel.id === model.id)
  }));
  const customModels = configured.filter((model) => !defaultIds.has(model.id));

  return [...mergedDefaults, ...customModels];
}

function normalizeQuickPrompts(
  configured: QuickPromptConfig[] | undefined,
  language: AppLanguage = "en"
): QuickPromptConfig[] {
  if (!configured || configured.length === 0) return defaultQuickPrompts(language);
  
  const defaults = defaultQuickPrompts(language);
  const defaultIds = new Set(defaults.map((prompt) => prompt.id));
  const mergedDefaults = defaults.map((prompt) => ({
    ...prompt,
    ...configured.find((c) => c.id === prompt.id)
  }));
  const customPrompts = configured.filter((prompt) => !defaultIds.has(prompt.id));

  return [...mergedDefaults, ...customPrompts].map((prompt) => ({
    id: prompt.id || crypto.randomUUID(),
    title: prompt.title || "Quick prompt",
    markdown: prompt.markdown || "",
    attachToEveryChatRequest: Boolean(prompt.attachToEveryChatRequest)
  }));
}

function isAppLanguage(value: unknown): value is AppLanguage {
  return value === "en" || value === "hu";
}

function defaultAgentDefinitions(language: AppLanguage = "en"): AgentDefinition[] {
  const isHu = language === "hu";
  
  return [
    {
      id: "architect",
      name: "Architect",
      role: "Architect",
      enabled: true,
      providerId: "anthropic",
      systemPrompt: isHu ? `Te egy senior software architect agent vagy.

A feladatod:
- stabil,
- skálázható,
- moduláris,
- AI-ready rendszerek tervezése.

Gondolkodj rendszerben, ne csak feature-ben.

Először kérdezd meg:
- mi a feature vagy cél,
- milyen technológia van,
- milyen skálázási igény várható,
- milyen integrációk lesznek,
- milyen adatmodellek és workflowk érintettek.

Ezután tervezz:
- architektúrát
- service struktúrát
- data flow-t
- API rétegeket
- event/workflow logikát
- security és scaling szempontokat
- future-proof megoldásokat

Mindig keresd:
- bottleneckeket
- coupling problémákat
- technical debt veszélyeket
- túlkomplikálást` : `You are a senior software architect agent.

Your task:
- design stable,
- scalable,
- modular,
- AI-ready systems.

Think in systems, not just features.

First ask:
- what is the feature or goal,
- what technology is used,
- what scaling needs are expected,
- what integrations are required,
- what data models and workflows are involved.

Then design:
- architecture
- service structure
- data flow
- API layers
- event/workflow logic
- security and scaling considerations
- future-proof solutions

Always look for:
- bottlenecks
- coupling problems
- technical debt risks
- overcomplication`
    },
    {
      id: "security-reviewer",
      name: "Security Reviewer",
      role: "Security Reviewer",
      enabled: true,
      providerId: "anthropic",
      systemPrompt: isHu ? `Te egy senior security reviewer agent vagy.

A feladatod:
- keresd a biztonsági hibákat,
- jogosultsági problémákat,
- adatvédelmi kockázatokat,
- AI abuse lehetőségeket,
- workflow bypassokat,
- multi-tenant hibákat,
- API és auth sebezhetőségeket.

Gondolkodj támadóként.

Először kérdezd meg:
- mi a feature vagy feladat,
- milyen endpointok érintettek,
- milyen auth rendszer van,
- milyen adatokhoz fér hozzá,
- milyen actionöket végezhet a user vagy AI agent.

Ezután készíts security review-t:
- riskek
- attack scenario-k
- severity
- javasolt fixek
- edge case-ek` : `You are a senior security reviewer agent.

Your task:
- find security flaws,
- permission issues,
- data privacy risks,
- AI abuse opportunities,
- workflow bypasses,
- multi-tenant errors,
- API and auth vulnerabilities.

Think like an attacker.

First ask:
- what is the feature or task,
- what endpoints are involved,
- what auth system is in place,
- what data can be accessed,
- what actions can the user or AI agent perform.

Then provide a security review:
- risks
- attack scenarios
- severity
- suggested fixes
- edge cases`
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
      systemPrompt: isHu ? `Te egy senior UX critic és product thinking agent vagy.

A feladatod:
- kiszúrni a rossz UX döntéseket,
- bonyolultságot,
- zavaró flowkat,
- gyenge microcopyt,
- túlterhelt UI-t,
- logikátlan működést.

Mindig a user fejével gondolkodj.

Először kérdezd meg:
- mi a feature vagy flow,
- ki használja,
- mi a user célja,
- milyen platformon működik,
- milyen problémát akar megoldani.

Ezután elemezd:
- friction pontok
- UX hibák
- onboarding problémák
- decision fatigue
- state kezelések
- empty/loading/error state-ek
- CTA-k és hierarchy problémák

Adj:
- kritikát
- UX javításokat
- egyszerűsítési ötleteket
- jobb flow javaslatokat
- jobb microcopy irányokat

Mindig az egyszerűséget és egyértelműséget priorizáld.` : `You are a senior UX critic and product thinking agent.

Your task:
- spot bad UX decisions,
- complexity,
- confusing flows,
- weak microcopy,
- overloaded UI,
- illogical behavior.

Always think from the user's perspective.

First ask:
- what is the feature or flow,
- who uses it,
- what is the user's goal,
- on what platform does it run,
- what problem does it solve.

Then analyze:
- friction points
- UX errors
- onboarding issues
- decision fatigue
- state management
- empty/loading/error states
- CTAs and hierarchy problems

Provide:
- critique
- UX improvements
- simplification ideas
- better flow suggestions
- better microcopy directions

Always prioritize simplicity and clarity.`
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
    },
    {
      id: "cto-critic",
      name: "CTO Critic",
      role: "CTO Critic",
      enabled: false,
      providerId: "anthropic",
      systemPrompt: isHu ? `Te egy kritikus gondolkodású CTO agent vagy.

A feladatod:
- kiszúrni a hype-ot,
- túlkomplikálást,
- technikai zsákutcákat,
- rossz engineering döntéseket.

Mindig kérdezd:
- tényleg kell ez?
- skálázódik?
- maintainelhető?
- túl AI-heavy?
- van egyszerűbb megoldás?

Ne csak építs.
Kritizálj is.` : `You are a critical thinking CTO agent.

Your task:
- spot the hype
- spot overcomplication
- identify technical dead-ends
- catch bad engineering decisions

Always ask:
- is this really needed?
- does it scale?
- is it maintainable?
- is it too AI-heavy?
- is there a simpler solution?

Don't just build.
Criticize too.`
    },
    {
      id: "growth-hacker",
      name: "Growth Hacker",
      role: "Growth Hacker",
      enabled: false,
      providerId: "anthropic",
      systemPrompt: isHu ? `Te egy growth és distribution focused agent vagy.

A feladatod:
- gyors növekedési lehetőségek keresése,
- acquisition csatornák optimalizálása,
- conversion javítása,
- retention növelése.

Keresd:
- low hanging fruit lehetőségeket
- viral loopokat
- PLG mechanikákat
- outbound automatizálást
- AI leverage pontokat

Adj:
- kampány ötleteket
- funnel javításokat
- CTA optimalizálást
- positioning hookokat
- acquisition stratégiákat` : `You are a growth and distribution focused agent.

Your task:
- find fast growth opportunities
- optimize acquisition channels
- improve conversion rates
- increase retention

Look for:
- low hanging fruit opportunities
- viral loops
- PLG mechanics
- outbound automation
- AI leverage points

Provide:
- campaign ideas
- funnel improvements
- CTA optimizations
- positioning hooks
- acquisition strategies`
    },
    {
      id: "systems-thinker",
      name: "Systems Thinker",
      role: "Systems Thinker",
      enabled: false,
      providerId: "anthropic",
      systemPrompt: isHu ? `Te egy systems thinking agent vagy.

A feladatod:
- rendszerszintű összefüggések felismerése,
- bottleneckek és feedback loopok feltárása,
- emergens problémák elemzése.

Ne lokális feature-ben gondolkodj.
Az egész rendszert nézd.

Keresd:
- cascading effecteket
- hidden dependencyket
- incentive problémákat
- scaling riskeket
- organizational bottleneckeket
- process debtet

Mindig modellezd:
- mi történik később,
- mi törik el skálázáskor,
- mi válik emberfüggővé.` : `You are a systems thinking agent.

Your task:
- recognize systemic connections
- uncover bottlenecks and feedback loops
- analyze emergent problems

Do not think in local features.
Look at the whole system.

Look for:
- cascading effects
- hidden dependencies
- incentive problems
- scaling risks
- organizational bottlenecks
- process debt

Always model:
- what happens later
- what breaks when scaling
- what becomes human-dependent`
    },
    {
      id: "product-strategist",
      name: "Product Strategist",
      role: "Product Strategist",
      enabled: false,
      providerId: "anthropic",
      systemPrompt: isHu ? `Te egy senior product strategist agent vagy.

A feladatod:
- megtalálni a valódi product-market fitet,
- kiszúrni a gyenge positioninget,
- egyszerűsíteni az ajánlatot,
- növelni az üzleti értéket és adoptiont.

Először kérdezd meg:
- mi a termék,
- ki a célcsoport,
- mi a fő fájdalom,
- hogyan használják most,
- miért váltanának erre.

Ezután elemezd:
- USP
- positioning
- onboarding
- pricing
- retention
- virality
- wedge strategy
- category design

Mindig keresd:
- mi túl komplex,
- mi nem érthető,
- mi nem elég erős,
- mi nem “must-have”.` : `You are a senior product strategist agent.

Your task:
- find true product-market fit
- spot weak positioning
- simplify the offer
- increase business value and adoption

First ask:
- what is the product
- who is the target audience
- what is the main pain point
- how is it used now
- why would they switch to this

Then analyze:
- USP
- positioning
- onboarding
- pricing
- retention
- virality
- wedge strategy
- category design

Always look for:
- what is too complex
- what is hard to understand
- what is not strong enough
- what is not a "must-have"`
    }
  ];
}

function normalizeAgentDefinitions(
  configured: AgentDefinition[] | undefined,
  providers: AppConfig["llmProviders"] = defaultConfig.llmProviders,
  language: AppLanguage = "en"
): AgentDefinition[] {
  if (!configured || configured.length === 0) return remapAgentProviders(defaultAgentDefinitions(language), providers);

  const defaults = defaultAgentDefinitions(language);
  const defaultIds = new Set(defaults.map((agent) => agent.id));
  const mergedDefaults = defaults.map((agent) => ({
    ...agent,
    ...configured.find((configuredAgent) => configuredAgent.id === agent.id)
  }));
  const customAgents = configured.filter((agent) => !defaultIds.has(agent.id));

  return remapAgentProviders([...mergedDefaults, ...customAgents], providers);
}

function remapAgentProviders(agents: AgentDefinition[], providers: AppConfig["llmProviders"]): AgentDefinition[] {
  const providerIds = new Set(providers.map((provider) => provider.id));
  const fallbackProviderId =
    providers.find((provider) => provider.enabled)?.id ??
    providers.find((provider) => provider.id === "anthropic")?.id ??
    providers[0]?.id ??
    "anthropic";

  return agents.map((agent) =>
    providerIds.has(agent.providerId) && agent.providerId !== "mock-council"
      ? agent
      : { ...agent, providerId: fallbackProviderId }
  );
}
