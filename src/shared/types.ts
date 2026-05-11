export type CouncilMode = "audit" | "plan";

export type AgentStatus = "concern" | "question" | "no_concern" | "missing";

export type AppLanguage = "en" | "hu";

export type SessionState =
  | "idle"
  | "building_audit_context"
  | "pm_kickoff"
  | "member_review"
  | "pm_synthesize"
  | "member_followup"
  | "consensus_pending"
  | "approved"
  | "issue_directive"
  | "paused_for_human";

export type AgentRole = string;

export interface CouncilAgent {
  id: string;
  role: AgentRole;
  enabled: boolean;
  isDevilAdvocate?: boolean;
  providerId?: string;
  model?: string;
  systemPrompt?: string;
  latestStatus: AgentStatus;
  latestReason?: string;
}

export interface CouncilMessage {
  id: string;
  sessionId: string;
  agentId: string;
  role: AgentRole;
  round: number;
  content: string;
  statusMarker: AgentStatus;
  statusReason?: string;
  createdAt: string;
}

export interface AuditArtifact {
  id: string;
  targetPath: string;
  title: string;
  summary: string;
  diff: string;
  log: string;
  createdAt: string;
}

export interface CouncilSession {
  id: string;
  slug: string;
  mode: CouncilMode;
  state: SessionState;
  auditTarget?: string;
  roundNumber: number;
  createdAt: string;
  updatedAt: string;
  artifact?: AuditArtifact;
  messages: CouncilMessage[];
  agents: CouncilAgent[];
  directivePath?: string;
  approvedPath?: string;
  warnings: string[];
}

export interface LlmProviderConfig {
  id: string;
  label: string;
  provider: "openai_compatible" | "anthropic";
  baseUrl?: string;
  model: string;
  apiKeyEnv?: string;
  apiKey?: string;
  temperature: number;
  enabled: boolean;
  lastTestedAt?: string;
  lastTestSuccess?: boolean;
  lastError?: string;
}

export interface AgentDefinition {
  id: string;
  name: string;
  role: string;
  enabled: boolean;
  providerId: string;
  model?: string;
  systemPrompt: string;
  isDevilAdvocate?: boolean;
}

export interface OnboardingConfig {
  completed: boolean;
  languageSelected: boolean;
}

export interface AntigravityModelConfig {
  id: string;
  label: string;
  enabled: boolean;
}

export interface QuickPromptConfig {
  id: string;
  title: string;
  markdown: string;
  attachToEveryChatRequest?: boolean;
}

export interface BridgeConfig {
  inboundEnabled: boolean;
  outputRoots: string[];
  quietPeriodMs: number;
  outboundAdapter: "manual_clipboard" | "file_drop" | "cli_chat" | "direct_chat";
  directiveOutbox: string;
  antigravityCommand: string;
  autonomousOutbound: boolean;
  cdp: AntigravityCdpConfig;
}

export interface AutomationConfig {
  maxRounds: number;
}

export interface AppConfig {
  language: AppLanguage;
  llmProviders: LlmProviderConfig[];
  agentDefinitions: AgentDefinition[];
  antigravityModels: AntigravityModelConfig[];
  quickPrompts: QuickPromptConfig[];
  onboarding: OnboardingConfig;
  bridge: BridgeConfig;
  automation: AutomationConfig;
}

export type CouncilTaskStatus = "backlog" | "waiting" | "in_progress" | "done";

export interface CouncilTaskImage {
  id: string;
  name: string;
  path: string;
  createdAt: string;
}

export interface CouncilTask {
  id: string;
  title: string;
  status: CouncilTaskStatus;
  order?: number;
  providerId?: string;
  model?: string;
  antigravityModel?: string;
  markdown: string;
  acceptanceCriteria: string;
  definitionOfDone: string;
  images: CouncilTaskImage[];
  createdAt: string;
  updatedAt: string;
  lastRunAt?: string;
}

export type TaskConversationStatus = "idle" | "running" | "paused" | "stopped" | "done";
export type TaskConversationActor = "human" | "pm" | "agent" | "antigravity_out" | "antigravity_in" | "system";

export interface TaskConversationMessage {
  id: string;
  taskId: string;
  actor: TaskConversationActor;
  label: string;
  content: string;
  createdAt: string;
  agentId?: string;
  statusMarker?: AgentStatus;
}

export interface TaskConversation {
  id: string;
  taskId: string;
  status: TaskConversationStatus;
  messages: TaskConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AntigravityCdpConfig {
  enabled: boolean;
  host: string;
  port: number;
  targetHint: string;
}

export interface AntigravityChatStatus {
  enabled: boolean;
  connected: boolean;
  message: string;
  targetId?: string;
  targetTitle?: string;
  targetUrl?: string;
}

export interface AntigravityChatSnapshot {
  ok: boolean;
  title: string;
  url: string;
  text: string;
  messages: string[];
  capturedAt: string;
}

export interface StartAuditInput {
  targetPath: string;
  title?: string;
  summary?: string;
  log?: string;
  diff?: string;
}

export interface RunRoundInput {
  sessionId: string;
}

export interface WorkspaceInfo {
  root: string;
  name: string;
}

export interface IpcApi {
  getWorkspaceInfo: () => Promise<WorkspaceInfo>;
  getConfig: () => Promise<AppConfig>;
  saveConfig: (config: AppConfig) => Promise<AppConfig>;
  listSessions: () => Promise<CouncilSession[]>;
  listTasks: () => Promise<CouncilTask[]>;
  saveTask: (task: CouncilTask) => Promise<CouncilTask[]>;
  saveTaskOrder: (tasks: CouncilTask[]) => Promise<CouncilTask[]>;
  createTask: () => Promise<CouncilTask[]>;
  deleteTask: (taskId: string) => Promise<CouncilTask[]>;
  autofillTask: (task: CouncilTask) => Promise<CouncilTask>;
  chooseImages: () => Promise<CouncilTaskImage[]>;
  listTaskConversations: () => Promise<TaskConversation[]>;
  getTaskConversation: (taskId: string) => Promise<TaskConversation>;
  runTaskConversation: (task: CouncilTask, prompt: string) => Promise<TaskConversation>;
  stopTaskConversation: (taskId: string) => Promise<TaskConversation>;
  pauseTaskConversation: (taskId: string) => Promise<TaskConversation>;
  sendConversationToAntigravity: (taskId: string) => Promise<TaskConversation>;
  sendRawPromptToAntigravity: (taskId: string, prompt: string) => Promise<TaskConversation>;
  readAntigravityIntoConversation: (taskId: string) => Promise<TaskConversation>;
  reviewAntigravityProgress: (task: CouncilTask, maxRounds: number) => Promise<TaskConversation>;
  startAudit: (input: StartAuditInput) => Promise<CouncilSession>;
  runRound: (input: RunRoundInput) => Promise<CouncilSession>;
  finalizeApproval: (sessionId: string) => Promise<CouncilSession>;
  issueDirective: (sessionId: string) => Promise<CouncilSession>;
  handoffDirective: (sessionId: string) => Promise<{ ok: boolean; message: string }>;
  getAntigravityChatStatus: () => Promise<AntigravityChatStatus>;
  readAntigravityChat: () => Promise<AntigravityChatSnapshot>;
  sendAntigravityChatText: (text: string) => Promise<{ ok: boolean; message: string }>;
  stopAntigravityChat: () => Promise<{ ok: boolean; message: string }>;
  testLlmProvider: (provider: LlmProviderConfig) => Promise<{ ok: boolean; message: string }>;
  chooseDirectory: () => Promise<string | null>;
  onSessionsChanged: (callback: (sessions: CouncilSession[]) => void) => () => void;
}
