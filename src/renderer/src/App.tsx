import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Clipboard,
  Clock3,
  Database,
  Edit3,
  Eye,
  FileSearch,
  FolderOpen,
  ImagePlus,
  KeyRound,
  Link,
  ListTodo,
  MessageSquare,
  MessageSquareWarning,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  TerminalSquare,
  Trash2,
  XCircle
} from "lucide-react";
import logoUrl from "../../img/logo.png";
import type {
  AgentDefinition,
  AntigravityChatSnapshot,
  AntigravityChatStatus,
  AppConfig,
  AppLanguage,
  CouncilMessage,
  CouncilSession,
  CouncilTask,
  CouncilTaskImage,
  CouncilTaskStatus,
  TaskConversation,
  TaskConversationMessage,
  StartAuditInput,
  WorkspaceInfo
} from "../../shared/types";

type SetupStep = "language" | "intro" | "llms" | "agents";

const STATUS_LABELS = {
  concern: "Concern",
  question: "Question",
  no_concern: "No concern",
  missing: "Waiting"
} as const;

function t(language: AppLanguage, en: string, hu: string): string {
  return language === "hu" ? hu : en;
}

const demoSession: CouncilSession = {
  id: "demo-session",
  slug: "demo-antigravity-audit",
  mode: "audit",
  state: "idle",
  auditTarget: "Drop an Antigravity output folder here",
  roundNumber: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  artifact: {
    id: "demo-artifact",
    targetPath: "Live Antigravity chat",
    title: "Ready for live audit",
    summary: "Connect to the active Antigravity chat, capture the current conversation, then start an audit. File-based audit remains available as a fallback.",
    log: "No Antigravity chat snapshot loaded yet.\n\n1. Start Antigravity with the debug launcher.\n2. Enable Direct Chat if needed.\n3. Start Live Audit.\n4. Run the Agents Council rounds.",
    diff: "No diff loaded yet.",
    createdAt: new Date().toISOString()
  },
  messages: [
    {
      id: "demo-message",
      sessionId: "demo-session",
      agentId: "pm",
      role: "Project Manager",
      round: 0,
      content: "Agents Council is ready. Create an audit session to review Antigravity work.",
      statusMarker: "missing",
      createdAt: new Date().toISOString()
    }
  ],
  agents: [
    { id: "pm", role: "Project Manager", enabled: true, latestStatus: "missing" },
    { id: "architect", role: "Architect", enabled: true, latestStatus: "missing" },
    { id: "security-reviewer", role: "Security Reviewer", enabled: true, latestStatus: "missing" },
    { id: "tester", role: "Tester", enabled: true, latestStatus: "missing" },
    { id: "ux-critic", role: "UX Critic", enabled: true, latestStatus: "missing" },
    { id: "devils-advocate", role: "Devil's Advocate", enabled: true, isDevilAdvocate: true, latestStatus: "missing" }
  ],
  warnings: []
};

export function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [workspaceInfo, setWorkspaceInfo] = useState<WorkspaceInfo | null>(null);
  const [sessions, setSessions] = useState<CouncilSession[]>([]);
  const [tasks, setTasks] = useState<CouncilTask[]>([]);
  const [taskConversations, setTaskConversations] = useState<TaskConversation[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>("");
  const [bootError, setBootError] = useState<string>("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupStep, setSetupStep] = useState<SetupStep>("language");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatStatus, setChatStatus] = useState<AntigravityChatStatus | null>(null);
  const [chatSnapshot, setChatSnapshot] = useState<AntigravityChatSnapshot | null>(null);
  const [chatDraft, setChatDraft] = useState("");
  const [draft, setDraft] = useState<StartAuditInput>({
    targetPath: "",
    title: "",
    summary: "",
    log: "",
    diff: ""
  });

  useEffect(() => {
    if (!window.council) {
      setBootError("Desktop bridge is not available. Restart with Start Agents Council.command so Electron preload can expose the app API.");
      setSessions([demoSession]);
      setSelectedId(demoSession.id);
      return;
    }

    void Promise.all([
      window.council.getWorkspaceInfo(),
      window.council.getConfig(),
      window.council.listSessions(),
      window.council.listTasks(),
      window.council.listTaskConversations()
    ])
      .then(([nextWorkspaceInfo, nextConfig, nextSessions, nextTasks, nextConversations]) => {
        setWorkspaceInfo(nextWorkspaceInfo);
        setConfig(nextConfig);
        setSessions(nextSessions.length > 0 ? nextSessions : [demoSession]);
        setTasks(nextTasks);
        setTaskConversations(nextConversations);
        setSelectedTaskId(nextTasks[0]?.id ?? null);
        setSelectedId(nextSessions[0]?.id ?? demoSession.id);
        setSetupStep(nextConfig.onboarding.languageSelected ? "intro" : "language");
      })
      .catch((error: unknown) => {
        setBootError(error instanceof Error ? error.message : String(error));
        setSessions([demoSession]);
        setSelectedId(demoSession.id);
      });

    return window.council.onSessionsChanged((nextSessions) => {
      const visibleSessions = nextSessions.length > 0 ? nextSessions : [demoSession];
      setSessions(visibleSessions);
      setSelectedId((current) => current ?? visibleSessions[0]?.id ?? null);
    });
  }, []);

  useEffect(() => {
    if (!config?.bridge.cdp.enabled || !window.council) return;
    let cancelled = false;
    let checking = false;

    const poll = async () => {
      if (cancelled || checking || !window.council) return;
      checking = true;
      try {
        const status = await window.council.getAntigravityChatStatus();
        if (!cancelled) setChatStatus(status);
      } finally {
        checking = false;
      }
    };

    void poll();
    const interval = window.setInterval(() => void poll(), 2500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [config?.bridge.cdp.enabled, config?.bridge.cdp.host, config?.bridge.cdp.port, config?.bridge.cdp.targetHint]);

  const selected = useMemo(
    () => sessions.find((session) => session.id === selectedId) ?? sessions[0],
    [selectedId, sessions]
  );
  const selectedTask = useMemo(
    () => tasks.find((task) => task.id === selectedTaskId) ?? tasks[0],
    [selectedTaskId, tasks]
  );
  const selectedConversation = useMemo(
    () => taskConversations.find((conversation) => conversation.taskId === selectedTask?.id),
    [selectedTask?.id, taskConversations]
  );
  const selectedIsDemo = selected?.id === demoSession.id;
  const directChatEnabled = Boolean(config?.bridge.cdp.enabled);
  const primaryAction = getPrimaryAction(selected, selectedIsDemo, Boolean(draft.targetPath.trim()), directChatEnabled);
  const shouldShowSetup = Boolean(
    config && (!config.onboarding.languageSelected || settingsOpen || !config.onboarding.completed || !directChatEnabled || chatStatus?.connected === false)
  );
  const activeSetupStep = config && !config.onboarding.languageSelected ? "language" : setupStep;

  async function startAudit() {
    if (!draft.targetPath.trim()) return;
    if (!window.council) {
      setBootError("Cannot start audit because the desktop bridge is not available.");
      return;
    }
    setBusy(true);
    try {
      const session = await window.council.startAudit({ ...draft, targetPath: draft.targetPath.trim() });
      setSessions((current) => [session, ...current.filter((item) => item.id !== demoSession.id)]);
      setSelectedId(session.id);
      setDraft({ targetPath: "", title: "", summary: "", log: "", diff: "" });
      setNotice("Audit session created.");
    } finally {
      setBusy(false);
    }
  }

  async function startLiveAuditFromChat() {
    if (!window.council) {
      setBootError("Cannot read Antigravity chat because the desktop bridge is not available.");
      return;
    }
    setBusy(true);
    try {
      const snapshot = await window.council.readAntigravityChat();
      setChatSnapshot(snapshot);
      const session = await window.council.startAudit({
        targetPath: snapshot.url || "antigravity-live-chat",
        title: snapshot.title ? `Live Antigravity chat - ${snapshot.title}` : "Live Antigravity chat",
        summary: `Captured from the active Antigravity chat via CDP at ${snapshot.capturedAt}.`,
        log: snapshot.text,
        diff: snapshot.messages.join("\n\n---\n\n")
      });
      setSessions((current) => [session, ...current.filter((item) => item.id !== demoSession.id)]);
      setSelectedId(session.id);
      setNotice("Live Antigravity chat captured. Audit session created.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function chooseTarget() {
    if (!window.council) {
      setBootError("Cannot choose a folder because the desktop bridge is not available.");
      return;
    }
    const path = await window.council.chooseDirectory();
    if (path) setDraft((current) => ({ ...current, targetPath: path }));
  }

  async function runRound() {
    if (!selected) return;
    if (!window.council) {
      setBootError("Cannot run a round because the desktop bridge is not available.");
      return;
    }
    setBusy(true);
    try {
      const session = await window.council.runRound({ sessionId: selected.id });
      patchSession(session);
      setNotice(session.state === "approved" ? "Agents Council approved the audit." : "Agents Council round completed.");
    } finally {
      setBusy(false);
    }
  }

  async function issueDirective() {
    if (!selected) return;
    if (!window.council) {
      setBootError("Cannot write a directive because the desktop bridge is not available.");
      return;
    }
    setBusy(true);
    try {
      const session = await window.council.issueDirective(selected.id);
      patchSession(session);
      setNotice("Directive written.");
    } finally {
      setBusy(false);
    }
  }

  async function handoffDirective() {
    if (!selected) return;
    if (!window.council) {
      setBootError("Cannot hand off a directive because the desktop bridge is not available.");
      return;
    }
    setBusy(true);
    try {
      const result = await window.council.handoffDirective(selected.id);
      setNotice(result.message);
    } finally {
      setBusy(false);
    }
  }

  async function refreshChatStatus() {
    if (!window.council) return;
    setChatBusy(true);
    try {
      const status = await window.council.getAntigravityChatStatus();
      setChatStatus(status);
      setNotice(status.message);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setChatBusy(false);
    }
  }

  async function readDirectChat() {
    if (!window.council) return;
    setChatBusy(true);
    try {
      const snapshot = await window.council.readAntigravityChat();
      setChatSnapshot(snapshot);
      setNotice("Antigravity chat snapshot loaded.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setChatBusy(false);
    }
  }

  async function sendDirectChatText() {
    if (!window.council || !chatDraft.trim()) return;
    setChatBusy(true);
    try {
      const text = buildChatRequestPrompt(chatDraft, config?.quickPrompts ?? [], config?.language ?? "en");
      const result = await window.council.sendAntigravityChatText(text);
      setNotice(result.message);
      if (result.ok) setChatDraft("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setChatBusy(false);
    }
  }

  async function saveConfig(nextConfig: AppConfig) {
    if (!window.council) {
      setBootError("Cannot save settings because the desktop bridge is not available.");
      return;
    }
    setConfig(nextConfig);
    const saved = await window.council.saveConfig(nextConfig);
    setConfig(saved);
    setNotice("Configuration saved.");
  }

  function patchSession(session: CouncilSession) {
    setSessions((current) => current.map((item) => (item.id === session.id ? session : item)));
    setSelectedId(session.id);
  }

  async function createTask() {
    if (!window.council) return;
    const nextTasks = await window.council.createTask();
    setTasks(nextTasks);
    setSelectedTaskId(nextTasks[0]?.id ?? null);
  }

  async function saveTask(task: CouncilTask) {
    if (!window.council) return;
    const nextTasks = await window.council.saveTask(task);
    setTasks(nextTasks);
    setSelectedTaskId(task.id);
  }

  async function saveTaskOrder(nextOrder: CouncilTask[]) {
    if (!window.council) return;
    if (typeof window.council.saveTaskOrder === "function") {
      const nextTasks = await window.council.saveTaskOrder(nextOrder);
      setTasks(nextTasks);
      return;
    }

    let latestTasks = tasks;
    for (const task of nextOrder) {
      latestTasks = await window.council.saveTask(task);
    }
    setTasks(latestTasks);
  }

  async function openTaskConversation(taskId: string) {
    if (!window.council) return undefined;
    const conversation = await window.council.getTaskConversation(taskId);
    patchTaskConversation(conversation);
    return conversation;
  }

  async function runTaskConversation(task: CouncilTask, prompt: string) {
    if (!window.council) return undefined;
    const conversation = await window.council.runTaskConversation(task, prompt);
    patchTaskConversation(conversation);
    return conversation;
  }

  async function stopTaskConversation(taskId: string) {
    if (!window.council) return undefined;
    const conversation = await window.council.stopTaskConversation(taskId);
    patchTaskConversation(conversation);
    return conversation;
  }

  async function pauseTaskConversation(taskId: string) {
    if (!window.council) return undefined;
    const conversation = await window.council.pauseTaskConversation(taskId);
    patchTaskConversation(conversation);
    return conversation;
  }

  async function sendConversationToAntigravity(taskId: string) {
    if (!window.council) return undefined;
    try {
      const conversation = await window.council.sendConversationToAntigravity(taskId);
      patchTaskConversation(conversation);
      return conversation;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  async function sendRawPromptToAntigravity(taskId: string, prompt: string) {
    if (!window.council) return undefined;
    try {
      const conversation = await window.council.sendRawPromptToAntigravity(taskId, prompt);
      patchTaskConversation(conversation);
      return conversation;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  async function readAntigravityIntoConversation(taskId: string, quiet = false) {
    if (!window.council) return undefined;
    if (!quiet) setChatBusy(true);
    try {
      const conversation = await window.council.readAntigravityIntoConversation(taskId);
      patchTaskConversation(conversation);
      if (!quiet) setNotice(config?.language === "hu" ? "Antigravity aktuális chat beolvasva." : "Current Antigravity chat loaded.");
      return conversation;
    } catch (error) {
      if (!quiet) setNotice(error instanceof Error ? error.message : String(error));
      return undefined;
    } finally {
      if (!quiet) setChatBusy(false);
    }
  }

  async function reviewAntigravityProgress(task: CouncilTask, maxRounds: number) {
    if (!window.council) return undefined;
    const conversation = await window.council.reviewAntigravityProgress(task, maxRounds);
    patchTaskConversation(conversation);
    return conversation;
  }

  async function stopAntigravityChat() {
    if (!window.council) return;
    try {
      const result = await window.council.stopAntigravityChat();
      setNotice(result.message);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }

  function patchTaskConversation(conversation: TaskConversation) {
    setTaskConversations((current) => {
      const exists = current.some((item) => item.id === conversation.id);
      return exists ? current.map((item) => (item.id === conversation.id ? conversation : item)) : [conversation, ...current];
    });
  }

  async function deleteTask(taskId: string) {
    if (!window.council) return;
    const nextTasks = await window.council.deleteTask(taskId);
    setTasks(nextTasks);
    setSelectedTaskId(nextTasks[0]?.id ?? null);
  }

  async function autofillTask(task: CouncilTask) {
    if (!window.council) return;
    const filled = await window.council.autofillTask(task);
    await saveTask(filled);
  }

  async function addTaskImages(task: CouncilTask) {
    if (!window.council) return;
    const images = await window.council.chooseImages();
    if (images.length === 0) return;
    const markdownImages = images.map((image) => `![${image.name}](${image.path})`).join("\n");
    await saveTask({
      ...task,
      images: [...task.images, ...images],
      markdown: `${task.markdown.trim()}\n\n${markdownImages}\n`
    });
  }

  if (config && shouldShowSetup) {
    return (
      <SetupWizard
        config={config}
        step={activeSetupStep}
        chatStatus={chatStatus}
        busy={busy || chatBusy}
        onStep={setSetupStep}
        onSave={saveConfig}
        onTestAntigravity={refreshChatStatus}
        onDone={() => setSettingsOpen(false)}
      />
    );
  }

  if (config) {
    return (
      <TaskDashboard
        config={config}
        workspaceInfo={workspaceInfo}
        tasks={tasks}
        selectedTask={selectedTask}
        conversation={selectedConversation}
        chatStatus={chatStatus}
        onSelectTask={setSelectedTaskId}
        onCreateTask={createTask}
        onSaveTask={saveTask}
        onSaveTaskOrder={saveTaskOrder}
        onDeleteTask={deleteTask}
        onAutofillTask={autofillTask}
        onAddImages={addTaskImages}
        onSaveConfig={saveConfig}
        onOpenConversation={openTaskConversation}
        onRunConversation={runTaskConversation}
        onStopConversation={stopTaskConversation}
        onPauseConversation={pauseTaskConversation}
        onStopAntigravity={stopAntigravityChat}
        onSendToAntigravity={sendConversationToAntigravity}
        onSendRawPromptToAntigravity={sendRawPromptToAntigravity}
        onReadAntigravity={readAntigravityIntoConversation}
        onReviewAntigravityProgress={reviewAntigravityProgress}
        onNotice={setNotice}
        onOpenSetup={(step) => {
          setSetupStep(step);
          setSettingsOpen(true);
        }}
      />
    );
  }

  return (
    <div className="appShell">
      <header className="topBar">
        <BrandIdentity subtitle="AUDIT mode" />
        {bootError ? (
          <div className="bootError">
            <AlertTriangle size={16} />
            <span>{bootError}</span>
          </div>
        ) : null}
        <div className="topActions">
          <StatusPill state={selected?.state ?? "idle"} />
          <button className="primaryActionButton" onClick={() => void handlePrimaryAction()} disabled={primaryAction.disabled || busy}>
            {busy ? <RefreshCw className="spin" size={17} /> : primaryAction.icon}
            {primaryAction.label}
          </button>
          <button className="iconButton" title="Settings" onClick={() => {
            setSetupStep("llms");
            setSettingsOpen(true);
          }}>
            <Settings size={18} />
          </button>
        </div>
      </header>

      <AuditPipeline session={selected} />

      <main className="workspace">
        <aside className="sessionRail">
          <section className="liveAuditCard">
            <div className="sectionLabel">
              <MessageSquare size={16} />
              <span>Live Audit</span>
            </div>
            <div className={`railConnection ${chatStatus?.connected ? "connected" : ""}`}>
              <span className={`statusDot ${chatStatus?.connected ? "no_concern" : "missing"}`} />
              <div>
                <strong>{chatStatus?.connected ? "Antigravity connected" : directChatEnabled ? "Waiting for debug port" : "Direct Chat off"}</strong>
                <small>{chatStatus?.targetTitle ?? chatStatus?.message ?? "127.0.0.1:9000"}</small>
              </div>
            </div>
            {directChatEnabled ? (
              <button className="primaryButton" onClick={() => void startLiveAuditFromChat()} disabled={busy || chatBusy}>
                {busy ? <RefreshCw className="spin" size={16} /> : <MessageSquare size={16} />}
                Start Live Audit
              </button>
            ) : (
              <button className="primaryButton" onClick={() => {
                setSetupStep("intro");
                setSettingsOpen(true);
              }}>
                <Settings size={16} />
                Enable Direct Chat
              </button>
            )}
            <button className="secondaryButton" onClick={() => void refreshChatStatus()} disabled={chatBusy || !directChatEnabled}>
              {chatBusy ? <RefreshCw className="spin" size={15} /> : <Radio size={15} />}
              Test Connection
            </button>
          </section>

          <details className="fallbackAudit">
            <summary>
              <TerminalSquare size={15} />
              File fallback
            </summary>
            <div className="fallbackAuditBody">
              <div className="pathRow">
                <input
                  value={draft.targetPath}
                  onChange={(event) => setDraft((current) => ({ ...current, targetPath: event.target.value }))}
                  placeholder="Antigravity output path"
                />
                <button className="iconButton small" title="Choose directory" onClick={chooseTarget}>
                  <FolderOpen size={15} />
                </button>
              </div>
              <input
                value={draft.title}
                onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                placeholder="Session title"
              />
              <textarea
                value={draft.summary}
                onChange={(event) => setDraft((current) => ({ ...current, summary: event.target.value }))}
                placeholder="Optional summary"
                rows={3}
              />
              <button className="secondaryButton" onClick={startAudit} disabled={busy || !draft.targetPath.trim()}>
                <Radio size={15} />
                Start File Audit
              </button>
            </div>
          </details>

          <section className="sessionList">
            <div className="sectionLabel">
              <Clipboard size={16} />
              <span>Sessions</span>
            </div>
            {sessions.length === 0 ? <p className="emptyLine">No sessions yet.</p> : null}
            {sessions.map((session) => (
              <button
                key={session.id}
                className={`sessionItem ${session.id === selected?.id ? "active" : ""}`}
                onClick={() => setSelectedId(session.id)}
              >
                <span>{session.artifact?.title ?? session.slug}</span>
                <small>{session.state}</small>
              </button>
            ))}
          </section>
        </aside>

        {selectedIsDemo ? (
          <WelcomePanel
            hasTarget={Boolean(draft.targetPath.trim())}
            directChatEnabled={directChatEnabled}
            chatStatus={chatStatus}
            busy={busy || chatBusy}
            onChoose={chooseTarget}
            onStart={startAudit}
            onStartLive={startLiveAuditFromChat}
            onRefreshChat={refreshChatStatus}
            onOpenSettings={() => {
              setSetupStep("intro");
              setSettingsOpen(true);
            }}
            onDropPath={(targetPath) => setDraft((current) => ({ ...current, targetPath }))}
          />
        ) : (
          <>
            <section className="artifactPanel">
              <PanelHeader icon={<FileSearch size={18} />} title="Antigravity Output" meta={selected?.auditTarget ?? "No target"} />
              <div className="artifactBody">
                <h2>{selected?.artifact?.title ?? "No audit selected"}</h2>
                <p>{selected?.artifact?.summary ?? "Create or select an audit session."}</p>
                <div className="splitText">
                  <pre>{selected?.artifact?.log || "Session log will appear here."}</pre>
                  <pre>{selected?.artifact?.diff || "Code diff will appear here."}</pre>
                </div>
              </div>
            </section>

            <section className="debatePanel">
              <PanelHeader icon={<ShieldCheck size={18} />} title="Agents Council Debate" meta={selected ? `Round ${selected.roundNumber}` : "Idle"} />
              <div className="messageStream">
                {selected?.messages.map((message) => <MessageBubble key={message.id} message={message} />) ?? (
                  <div className="emptyState">No Agents Council transcript.</div>
                )}
              </div>
            </section>
          </>
        )}

        <aside className="controlPanel">
          <PanelHeader icon={<AlertTriangle size={18} />} title="Agent Status" meta={selected?.mode ?? "audit"} />
          <div className="agentStack">
            {selected?.agents.map((agent) => (
              <div className={`agentCard ${agent.latestStatus}`} key={agent.id}>
                <span className={`statusDot ${agent.latestStatus}`} />
                <div>
                  <strong>{agent.role}</strong>
                  <small>{agentStatusLabel(agent.latestStatus, "en")}</small>
                  {agent.latestReason ? <p>{agent.latestReason}</p> : null}
                </div>
              </div>
            )) ?? <p className="emptyLine">No agents loaded.</p>}
          </div>

          <div className="ruleStrip">
            <span><Check size={14} /> 2 rounds min</span>
            <span><Check size={14} /> PM dot gate</span>
            <span><Check size={14} /> Devil's Advocate</span>
          </div>

          <DirectChatPanel
            config={config}
            status={chatStatus}
            snapshot={chatSnapshot}
            draft={chatDraft}
            busy={chatBusy}
            onDraftChange={setChatDraft}
            onRefresh={refreshChatStatus}
            onRead={readDirectChat}
            onSend={sendDirectChatText}
            onOpenSettings={() => {
              setSetupStep("llms");
              setSettingsOpen(true);
            }}
          />

          <button className="secondaryButton wide" onClick={() => {
            setSetupStep("llms");
            setSettingsOpen(true);
          }}>
            <Settings size={15} />
            Open Settings
          </button>
          {notice ? <div className="notice">{notice}</div> : null}
        </aside>
      </main>

    </div>
  );

  async function handlePrimaryAction() {
    if (primaryAction.kind === "start") return startAudit();
    if (primaryAction.kind === "live") return startLiveAuditFromChat();
    if (primaryAction.kind === "settings") {
      setSetupStep("intro");
      return setSettingsOpen(true);
    }
    if (primaryAction.kind === "round") return runRound();
    if (primaryAction.kind === "directive") return issueDirective();
    if (primaryAction.kind === "handoff") return handoffDirective();
  }
}

function BrandIdentity({ subtitle = "", className = "" }: { subtitle?: string; className?: string }) {
  return (
    <div className={`brandBlock ${className}`.trim()}>
      <img className="brandLogo" src={logoUrl} alt="Agents Council" />
      <div>
        <h1 className="srOnly">Agents Council</h1>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function PanelHeader({ icon, title, meta }: { icon: React.ReactNode; title: string; meta: string }) {
  return (
    <div className="panelHeader">
      <div>
        {icon}
        <span>{title}</span>
      </div>
      <small>{meta}</small>
    </div>
  );
}

function MessageBubble({ message }: { message: CouncilMessage }) {
  return (
    <article className={`messageBubble ${message.statusMarker}`}>
      <header>
        <strong>{message.role}</strong>
        <span>Round {message.round}</span>
      </header>
      <p>{message.content}</p>
    </article>
  );
}

function StatusPill({ state }: { state: string }) {
  return <div className="statusPill">{state.replaceAll("_", " ")}</div>;
}

function TaskDashboard({
  config,
  workspaceInfo,
  tasks,
  selectedTask,
  conversation,
  chatStatus,
  onSelectTask,
  onCreateTask,
  onSaveTask,
  onSaveTaskOrder,
  onDeleteTask,
  onAutofillTask,
  onAddImages,
  onSaveConfig,
  onOpenConversation,
  onRunConversation,
  onStopConversation,
  onPauseConversation,
  onStopAntigravity,
  onSendToAntigravity,
  onSendRawPromptToAntigravity,
  onReadAntigravity,
  onReviewAntigravityProgress,
  onNotice,
  onOpenSetup
}: {
  config: AppConfig;
  workspaceInfo: WorkspaceInfo | null;
  tasks: CouncilTask[];
  selectedTask: CouncilTask | undefined;
  conversation: TaskConversation | undefined;
  chatStatus: AntigravityChatStatus | null;
  onSelectTask: (taskId: string) => void;
  onCreateTask: () => Promise<void>;
  onSaveTask: (task: CouncilTask) => Promise<void>;
  onSaveTaskOrder: (tasks: CouncilTask[]) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onAutofillTask: (task: CouncilTask) => Promise<void>;
  onAddImages: (task: CouncilTask) => Promise<void>;
  onSaveConfig: (config: AppConfig) => Promise<void>;
  onOpenConversation: (taskId: string) => Promise<TaskConversation | undefined>;
  onRunConversation: (task: CouncilTask, prompt: string) => Promise<TaskConversation | undefined>;
  onStopConversation: (taskId: string) => Promise<TaskConversation | undefined>;
  onPauseConversation: (taskId: string) => Promise<TaskConversation | undefined>;
  onStopAntigravity: () => Promise<void>;
  onSendToAntigravity: (taskId: string) => Promise<TaskConversation | undefined>;
  onSendRawPromptToAntigravity: (taskId: string, prompt: string) => Promise<TaskConversation | undefined>;
  onReadAntigravity: (taskId: string, quiet?: boolean) => Promise<TaskConversation | undefined>;
  onReviewAntigravityProgress: (task: CouncilTask, maxRounds: number) => Promise<TaskConversation | undefined>;
  onNotice: (message: string) => void;
  onOpenSetup: (step: SetupStep) => void;
}) {
  const language = config.language;
  const [draft, setDraft] = useState<CouncilTask | undefined>(selectedTask);
  const [mode, setMode] = useState<"kanban" | "editor" | "prompts" | "chat">("kanban");
  const [chatInput, setChatInput] = useState("");
  const [pendingTaskPrompt, setPendingTaskPrompt] = useState("");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ status: CouncilTaskStatus; taskId?: string } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ taskId: string; x: number; y: number; width: number; title: string; status: CouncilTaskStatus } | null>(null);
  const dragStartedRef = useRef(false);
  const suppressTaskClickRef = useRef(false);
  const pointerDragRef = useRef<{ taskId: string; startX: number; startY: number; offsetX: number; offsetY: number; width: number; moved: boolean } | null>(null);
  const [monitoringTaskId, setMonitoringTaskId] = useState<string | null>(null);
  const [automationEnabled, setAutomationEnabled] = useState(false);
  const [automationTaskId, setAutomationTaskId] = useState<string | null>(null);
  const automationEnabledRef = useRef(false);
  const automationBusyRef = useRef(false);
  const tasksRef = useRef(tasks);
  const onReadAntigravityRef = useRef(onReadAntigravity);

  useEffect(() => {
    setDraft(selectedTask);
  }, [selectedTask?.id]);

  const activeTask = draft ?? selectedTask;
  const orderedTasks = useMemo(() => sortTasksForDisplay(tasks), [tasks]);
  const columns = kanbanColumns(language);
  const selectableAntigravityModels = availableAntigravityModels(config);
  const selectedAntigravityModel = selectedTaskAntigravityModel(activeTask, selectableAntigravityModels);
  const antigravityContext = antigravityProjectContext(chatStatus, workspaceInfo, language);

  useEffect(() => {
    tasksRef.current = orderedTasks;
  }, [orderedTasks]);

  useEffect(() => {
    onReadAntigravityRef.current = onReadAntigravity;
  }, [onReadAntigravity]);

  function withSelectedAntigravityModel(task: CouncilTask): CouncilTask {
    if (task.antigravityModel || !selectedAntigravityModel) return task;
    return { ...task, antigravityModel: selectedAntigravityModel.label };
  }

  function withDefaultAntigravityModel(task: CouncilTask): CouncilTask {
    const fallback = selectableAntigravityModels[0];
    if (task.antigravityModel || !fallback) return task;
    return { ...task, antigravityModel: fallback.label };
  }

  async function saveAutomationTask(task: CouncilTask) {
    tasksRef.current = sortTasksForDisplay(
      tasksRef.current.map((item) =>
        item.id === task.id ? task : task.status === "in_progress" && item.status === "in_progress" ? { ...item, status: "waiting" } : item
      )
    );
    if (activeTask?.id === task.id) setDraft(task);
    await onSaveTask(task);
  }

  useEffect(() => {
    if (!monitoringTaskId) return;

    let cancelled = false;
    let reading = false;

    const readLatest = async () => {
      if (cancelled || reading) return;
      reading = true;
      try {
        await onReadAntigravityRef.current(monitoringTaskId, true);
      } finally {
        reading = false;
      }
    };

    void readLatest();
    const interval = window.setInterval(() => void readLatest(), 1200);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [monitoringTaskId]);

  useEffect(() => {
    if (automationTaskId || mode !== "chat" || !activeTask) return;
    const conversationBelongsToTask = conversation?.taskId === activeTask.id;
    const shouldMonitor = activeTask.status === "in_progress" || (conversationBelongsToTask && conversation?.status === "running");
    if (shouldMonitor && monitoringTaskId !== activeTask.id) {
      setMonitoringTaskId(activeTask.id);
    }
  }, [activeTask?.id, activeTask?.status, automationTaskId, conversation?.status, conversation?.taskId, mode, monitoringTaskId]);

  useEffect(() => {
    if (!monitoringTaskId || conversation?.taskId !== monitoringTaskId) return;
    if (conversation.status === "stopped" || conversation.status === "done") {
      setMonitoringTaskId(null);
    }
  }, [conversation?.status, conversation?.taskId, monitoringTaskId]);

  async function saveDraft() {
    if (!activeTask) return;
    const nextTask = withSelectedAntigravityModel(activeTask);
    setDraft(nextTask);
    await onSaveTask(nextTask);
    await onOpenConversation(activeTask.id);
    setMode("chat");
  }

  async function updateStatus(status: CouncilTaskStatus) {
    if (!activeTask) return;
    const nextTask = {
      ...activeTask,
      status,
      ...(status === "in_progress" ? { lastRunAt: new Date().toISOString() } : {})
    };
    setDraft(nextTask);
    await onSaveTask(nextTask);
  }

  async function updateTaskAntigravityModel(modelLabel: string) {
    if (!activeTask) return;
    const model = selectableAntigravityModels.find((item) => item.label === modelLabel) ?? selectableAntigravityModels[0];
    if (!model) return;
    const nextTask = {
      ...activeTask,
      antigravityModel: model.label
    };
    setDraft(nextTask);
    await onSaveTask(nextTask);
  }

  function openTaskEditor(taskId: string) {
    if (dragStartedRef.current || suppressTaskClickRef.current) return;
    onSelectTask(taskId);
    setMode("editor");
  }

  function commitTaskDrop(taskId: string, target: { status: CouncilTaskStatus; taskId?: string } | null) {
    setDropTarget(null);
    setDraggedTaskId(null);
    setDragPreview(null);
    suppressTaskClickRef.current = true;
    pointerDragRef.current = null;
    window.setTimeout(() => {
      dragStartedRef.current = false;
      suppressTaskClickRef.current = false;
    }, 0);
    if (!target || taskId === target.taskId) return;

    const nextTasks = reorderTasksForDrop(orderedTasks, taskId, target.status, target.taskId);
    const nextTask = nextTasks.find((item) => item.id === taskId);
    if (nextTask && activeTask?.id === taskId) setDraft(nextTask);
    tasksRef.current = nextTasks;
    void onSaveTaskOrder(nextTasks);
  }

  function getPointerDropTarget(clientX: number, clientY: number): { status: CouncilTaskStatus; taskId?: string } | null {
    const element = document.elementFromPoint(clientX, clientY);
    if (!element) return null;

    const card = element.closest<HTMLElement>("[data-kanban-card='true']");
    if (card?.dataset.status && isCouncilTaskStatus(card.dataset.status)) {
      return { status: card.dataset.status, ...(card.dataset.taskId ? { taskId: card.dataset.taskId } : {}) };
    }

    const column = element.closest<HTMLElement>("[data-kanban-column='true']");
    if (column?.dataset.status && isCouncilTaskStatus(column.dataset.status)) {
      return { status: column.dataset.status };
    }

    return null;
  }

  function handlePointerTaskDown(event: React.PointerEvent<HTMLElement>, taskId: string) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointerDragRef.current = {
      taskId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      moved: false
    };

    const handleMove = (moveEvent: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag) return;
      const distance = Math.hypot(moveEvent.clientX - drag.startX, moveEvent.clientY - drag.startY);
      if (!drag.moved && distance < 6) return;

      drag.moved = true;
      dragStartedRef.current = true;
      setDraggedTaskId(drag.taskId);
      setDropTarget(getPointerDropTarget(moveEvent.clientX, moveEvent.clientY));
      setDragPreview({
        taskId: drag.taskId,
        x: moveEvent.clientX - 110,
        y: moveEvent.clientY - 110,
        width: drag.width,
        title: tasksRef.current.find((task) => task.id === drag.taskId)?.title ?? "",
        status: tasksRef.current.find((task) => task.id === drag.taskId)?.status ?? "backlog"
      });
      moveEvent.preventDefault();
    };

    const handleUp = (upEvent: PointerEvent) => {
      const drag = pointerDragRef.current;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      if (!drag) return;

      if (drag.moved) {
        upEvent.preventDefault();
        commitTaskDrop(drag.taskId, getPointerDropTarget(upEvent.clientX, upEvent.clientY));
        return;
      }

      pointerDragRef.current = null;
      window.setTimeout(() => {
        dragStartedRef.current = false;
      }, 0);
    };

    const handleCancel = () => {
      pointerDragRef.current = null;
      dragStartedRef.current = false;
      setDraggedTaskId(null);
      setDropTarget(null);
      setDragPreview(null);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };

    window.addEventListener("pointermove", handleMove, { passive: false });
    window.addEventListener("pointerup", handleUp, { passive: false });
    window.addEventListener("pointercancel", handleCancel, { passive: false });
  }

  async function createTaskFromChatPrompt(prompt: string, shouldExpand: boolean) {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) return;

    const task = buildTaskFromPrompt(cleanPrompt, language, shouldExpand, selectedAntigravityModel);
    const runPrompt = buildChatRequestPrompt(cleanPrompt, config.quickPrompts, language);

    setPendingTaskPrompt("");
    setChatInput("");
    setDraft(task);
    onSelectTask(task.id);
    setMode("chat");
    await onSaveTask(task);
    await onRunConversation(task, runPrompt);
  }

  function proposeTaskFromChat(prompt: string) {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) return;
    setPendingTaskPrompt(cleanPrompt);
    setChatInput("");
  }

  async function runCurrentTask() {
    if (!activeTask) return;
    const prompt = chatInput.trim();
    if (prompt) {
      proposeTaskFromChat(prompt);
      return;
    }

    const nextTask = withSelectedAntigravityModel(activeTask);
    if (nextTask !== activeTask) {
      setDraft(nextTask);
      await onSaveTask(nextTask);
    }
    await onRunConversation(nextTask, buildChatRequestPrompt("", config.quickPrompts, language));
  }

  async function runQuickPrompt(prompt: string) {
    if (!activeTask) return;
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) return;

    const nextTask = withSelectedAntigravityModel(activeTask);
    if (nextTask !== activeTask) {
      setDraft(nextTask);
      await onSaveTask(nextTask);
    }

    setMode("chat");
    const conversation = await onSendRawPromptToAntigravity(nextTask.id, cleanPrompt);
    if (!conversation) return;
    setMonitoringTaskId(nextTask.id);
  }

  async function sendActiveToAntigravity() {
    if (!activeTask) return;
    const nextTask = withSelectedAntigravityModel(activeTask);
    if (nextTask !== activeTask) {
      setDraft(nextTask);
      await onSaveTask(nextTask);
    }
    await onSendToAntigravity(nextTask.id);
    setMonitoringTaskId(nextTask.id);
  }

  function nextAutomationTask(): CouncilTask | undefined {
    const queue = sortTasksForDisplay(tasksRef.current);
    return (
      queue.find((task) => task.status === "in_progress") ??
      queue.find((task) => task.status === "waiting")
    );
  }

  async function waitForStableAntigravityReply(taskId: string, previousContent: string | undefined) {
    let latestConversation: TaskConversation | undefined;
    let latestContent = previousContent ?? "";
    let stableReads = 0;

    for (let attempt = 0; attempt < 20 && automationEnabledRef.current; attempt += 1) {
      await sleep(3000);
      latestConversation = await onReadAntigravity(taskId, true);
      const content = latestAntigravityContent(latestConversation);
      if (!content || content === previousContent) {
        continue;
      }

      if (content === latestContent) {
        stableReads += 1;
      } else {
        latestContent = content;
        stableReads = 0;
      }

      if (stableReads >= 1) {
        return latestConversation;
      }
    }

    return latestConversation;
  }

  async function runAutonomousQueue() {
    if (automationBusyRef.current) return;
    automationBusyRef.current = true;
    const maxRounds = config.automation.maxRounds;

    try {
      while (automationEnabledRef.current) {
        const queuedTask = nextAutomationTask();
        if (!queuedTask) {
          onNotice(t(language, "No waiting task is available for automation.", "Nincs várakozó feladat az automata futtatáshoz."));
          break;
        }

        let task = withDefaultAntigravityModel(queuedTask);
        if (task.status === "waiting") {
          task = { ...task, status: "in_progress", lastRunAt: new Date().toISOString() };
          await saveAutomationTask(task);
        } else if (task !== queuedTask) {
          await saveAutomationTask(task);
        }

        setAutomationTaskId(task.id);
        setMonitoringTaskId(task.id);
        onSelectTask(task.id);
        setMode("chat");

        let currentConversation = await onOpenConversation(task.id);
        if (countAntigravityRounds(currentConversation) >= maxRounds) {
          await onPauseConversation(task.id);
          onNotice(t(language, "Autonomous round limit reached. Automation paused.", "Elértük az autonóm körlimitet. Az automata szünetel."));
          break;
        }

        if (!latestAntigravityDirectiveContent(currentConversation)) {
          currentConversation = await onRunConversation(task, buildChatRequestPrompt("", config.quickPrompts, language));
        }

        const previousContent = latestAntigravityContent(currentConversation);
        currentConversation = await onSendToAntigravity(task.id);
        const stableConversation = await waitForStableAntigravityReply(task.id, previousContent);
        if (!automationEnabledRef.current) break;

        if (!stableConversation || latestAntigravityContent(stableConversation) === previousContent) {
          await onPauseConversation(task.id);
          onNotice(t(language, "Antigravity did not produce a stable readable answer in time.", "Antigravity nem adott időben stabilan olvasható választ."));
          break;
        }

        const reviewed = await onReviewAntigravityProgress(task, maxRounds);
        if (reviewed?.status === "done") {
          await saveAutomationTask({ ...task, status: "done", updatedAt: new Date().toISOString() });
          setMonitoringTaskId(null);
          setAutomationTaskId(null);
          continue;
        }

        if (reviewed?.status === "paused") {
          onNotice(t(language, "Automation paused.", "Az automata szünetel."));
          break;
        }
      }
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
    } finally {
      automationBusyRef.current = false;
      automationEnabledRef.current = false;
      setAutomationEnabled(false);
      setMonitoringTaskId(null);
      setAutomationTaskId(null);
    }
  }

  async function toggleTaskAutomation() {
    if (automationEnabledRef.current) {
      automationEnabledRef.current = false;
      setAutomationEnabled(false);
      setMonitoringTaskId(null);
      if (automationTaskId) await onPauseConversation(automationTaskId);
      await onStopAntigravity();
      onNotice(t(language, "Automation paused. Task statuses were kept.", "Automata szüneteltetve. A task státuszok változatlanok maradtak."));
      return;
    }

    automationEnabledRef.current = true;
    setAutomationEnabled(true);
    void runAutonomousQueue();
  }

  async function saveQuickPrompts(quickPrompts: AppConfig["quickPrompts"]) {
    await onSaveConfig({ ...config, quickPrompts });
  }

  return (
    <div className="taskShell">
      <header className="taskTopBar">
        <BrandIdentity />
        <div className="taskContextBlock">
          <div className={`projectCrumb ${chatStatus?.connected ? "connected" : "disconnected"}`} title={antigravityContext.title}>
            <span>{antigravityContext.label}</span>
            <strong>{antigravityContext.name}</strong>
          </div>
          <div className="taskTabs" aria-label={t(language, "Active view", "Aktív nézet")}>
            <button className={mode === "kanban" ? "active" : ""} type="button" onClick={() => setMode("kanban")}>
              {t(language, "Kanban", "Kanban")}
            </button>
            <button className={mode === "editor" ? "active" : ""} type="button" onClick={() => setMode("editor")}>
              {t(language, "Task sheet", "Feladatlap")}
            </button>
            <button className={mode === "prompts" ? "active" : ""} type="button" onClick={() => setMode("prompts")}>
              {t(language, "Quick prompts", "Gyors promptok")}
            </button>
            <button
              className={mode === "chat" ? "active" : ""}
              type="button"
              onClick={() => {
                const inProgressTask = tasks.find((t) => t.status === "in_progress");
                if (inProgressTask && inProgressTask.id !== activeTask?.id) {
                  onSelectTask(inProgressTask.id);
                }
                setMode("chat");
              }}
              disabled={!activeTask && !tasks.some((t) => t.status === "in_progress")}
            >
              {t(language, "Work chat", "Munka chat")}
            </button>
          </div>
        </div>
        <div className="taskTopActions">
          <button className="secondaryButton" onClick={() => onOpenSetup("agents")}>
            <Bot size={15} />
            {t(language, "Agents", "Agentek")}
          </button>
          <button className="iconButton" title={t(language, "Settings", "Beállítások")} onClick={() => onOpenSetup("llms")}>
            <Settings size={18} />
          </button>
        </div>
      </header>

      <main className={`taskWorkspace ${mode}Mode`}>
        {mode === "kanban" ? (
          <section className="taskQueue kanbanFullView">
            <div className="taskQueueHeader">
              <div>
                <p className="eyebrow">{t(language, "Scheduled tasks", "Ütemezett feladatok")}</p>
                <h2>{t(language, "Work queue", "Munka queue")}</h2>
              </div>
              <button className="iconButton" title={t(language, "New task", "Új feladat")} onClick={() => void onCreateTask()}>
                <Plus size={18} />
              </button>
            </div>

            <div className="kanbanBoard">
              {columns.map((column) => {
                const columnTasks = orderedTasks.filter((task) => task.status === column.status);
                return (
                  <div
                    className={`kanbanColumn ${column.status} ${draggedTaskId ? "dragging" : ""} ${dropTarget?.status === column.status && !dropTarget.taskId ? "dropActive" : ""}`}
                    key={column.status}
                    data-kanban-column="true"
                    data-status={column.status}
                  >
                    <div className="kanbanColumnHeader">
                      <span className={`taskStatusDot ${column.status}`} />
                      <div>
                        <strong>{column.label}</strong>
                        <small>{column.help}</small>
                      </div>
                      <em>{columnTasks.length}</em>
                    </div>
                    <div className="kanbanCards">
                      {columnTasks.length === 0 ? <p className="kanbanEmpty">{t(language, "No cards", "Nincs kártya")}</p> : null}
                      {columnTasks.map((task) => (
                        <article
                          key={task.id}
                          className={`taskListItem kanbanCard ${task.id === selectedTask?.id ? "active" : ""} ${task.id === draggedTaskId ? "dragSource" : ""} ${dropTarget?.taskId === task.id ? "dropBefore" : ""} ${task.status}`}
                          role="button"
                          tabIndex={0}
                          data-kanban-card="true"
                          data-task-id={task.id}
                          data-status={column.status}
                          onPointerDown={(event) => handlePointerTaskDown(event, task.id)}
                          onClick={() => {
                            openTaskEditor(task.id);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openTaskEditor(task.id);
                            }
                          }}
                        >
                          <span className={`taskStatusDot ${task.status}`} />
                          <div>
                            <strong>{task.title}</strong>
                            <small>{formatDate(task.updatedAt, language)}</small>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {dragPreview ? (
              <div
                className={`kanbanDragPreview ${dragPreview.status}`}
                style={{
                  transform: `translate3d(${dragPreview.x}px, ${dragPreview.y}px, 0)`,
                  width: dragPreview.width
                }}
              >
                <span className={`taskStatusDot ${dragPreview.status}`} />
                <strong>{dragPreview.title}</strong>
              </div>
            ) : null}
            <p className="kanbanHint">{t(language, "Drag cards between columns to change status.", "Húzd át a kártyákat az oszlopok között a státuszváltáshoz.")}</p>
          </section>
        ) : null}

        {mode === "kanban" ? null : activeTask && mode === "chat" ? (
          <TaskChatPanel
            task={activeTask}
            conversation={conversation}
            input={chatInput}
            onInput={setChatInput}
            pendingTaskPrompt={pendingTaskPrompt}
            onRun={runCurrentTask}
            onToggleAutomation={toggleTaskAutomation}
            automationActive={automationEnabled}
            onSendToAntigravity={sendActiveToAntigravity}
            onReadAntigravity={async () => {
              await onReadAntigravity(activeTask.id);
            }}
            onRunQuickPrompt={runQuickPrompt}
            onCreateTaskFromPrompt={(prompt, shouldExpand) => createTaskFromChatPrompt(prompt, shouldExpand)}
            onDismissTaskPrompt={() => setPendingTaskPrompt("")}
            quickPrompts={config.quickPrompts}
            antigravityModels={selectableAntigravityModels}
            selectedAntigravityModel={selectedAntigravityModel?.label ?? ""}
            onSelectAntigravityModel={updateTaskAntigravityModel}
            isMonitoring={monitoringTaskId === activeTask.id || automationTaskId === activeTask.id}
            language={language}
          />
        ) : mode === "prompts" ? (
          <QuickPromptsPanel
            quickPrompts={config.quickPrompts}
            language={language}
            onSave={saveQuickPrompts}
            onRunPrompt={runQuickPrompt}
          />
        ) : activeTask && mode === "editor" ? (
          <section className="taskEditor">
            <div className="taskEditorHeader">
              <div>
                <p className="eyebrow">{t(language, "Task sheet", "Feladatlap")}</p>
                <input
                  className="taskTitleInput"
                  value={activeTask.title}
                  onChange={(event) => setDraft({ ...activeTask, title: event.target.value })}
                />
              </div>
              <div className="taskEditorActions">
                <select
                  value={activeTask.status}
                  onChange={(event) => void updateStatus(event.target.value as CouncilTaskStatus)}
                >
                  <option value="backlog">Backlog</option>
                  <option value="waiting">{t(language, "Waiting", "Várakozik")}</option>
                  <option value="in_progress">{t(language, "In progress", "Folyamatban")}</option>
                  <option value="done">{t(language, "Done", "Kész")}</option>
                </select>
                <button className="secondaryButton" onClick={() => void onAutofillTask(activeTask)}>
                  <Bot size={15} />
                  {t(language, "AI fills gaps", "AI kitölti")}
                </button>
                <button className="primaryButton" onClick={() => void saveDraft()}>
                  <Save size={15} />
                  {t(language, "Save and chat", "Mentés és chat")}
                </button>
              </div>
            </div>

            <div className="taskEditorBody">
              <section className="markdownEditorPanel">
                <div className="editorToolbar">
                  <div>
                    <strong>{t(language, "Task editor", "Feladat szövegszerkesztő")}</strong>
                    <small>{t(language, "Write the task like a normal document", "Írd a feladatot egyszerű dokumentumként")}</small>
                  </div>
                  <div className="editorTools">
                    <button className="secondaryButton compact" onClick={() => void onAddImages(activeTask)}>
                      <ImagePlus size={14} />
                      {t(language, "Upload image", "Kép feltöltés")}
                    </button>
                  </div>
                </div>
                <RichTaskEditor
                  value={activeTask.markdown}
                  language={language}
                  placeholder={t(
                    language,
                    "Describe the task, goals, constraints, links, and screenshots.",
                    "Írd le a feladatot, célt, korlátokat, linkeket és képernyőképeket."
                  )}
                  onChange={(markdown) => setDraft({ ...activeTask, markdown })}
                />
              </section>

              <aside className="taskMetaPanel">
                <label>
                  {t(language, "Antigravity model", "Antigravity modell")}
                  <select
                    value={selectedAntigravityModel?.label ?? ""}
                    onChange={(event) => void updateTaskAntigravityModel(event.target.value)}
                  >
                    {selectableAntigravityModels.map((model) => (
                      <option key={model.id} value={model.label}>
                        {model.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Acceptance criteria
                  <RichTaskEditor
                    value={activeTask.acceptanceCriteria}
                    language={language}
                    placeholder={t(language, "If empty, the first AI fills this.", "Ha üres, az első AI kitölti.")}
                    compact
                    onChange={(acceptanceCriteria) => setDraft({ ...activeTask, acceptanceCriteria })}
                  />
                </label>
                <label>
                  Definition of done
                  <RichTaskEditor
                    value={activeTask.definitionOfDone}
                    language={language}
                    placeholder={t(language, "If empty, the first AI fills this.", "Ha üres, az első AI kitölti.")}
                    compact
                    onChange={(definitionOfDone) => setDraft({ ...activeTask, definitionOfDone })}
                  />
                </label>
                <div className="imageStrip">
                  <strong>{t(language, "Images", "Képek")}</strong>
                  {activeTask.images.length === 0 ? <small>{t(language, "No uploaded images.", "Nincs feltöltött kép.")}</small> : null}
                  {activeTask.images.map((image) => (
                    <div className="imageItem" key={image.id}>
                      <img src={image.path} alt={image.name} />
                      <span>{image.name}</span>
                    </div>
                  ))}
                </div>
                <button className="secondaryButton danger" onClick={() => void onDeleteTask(activeTask.id)}>
                  <Trash2 size={15} />
                  {t(language, "Delete task", "Feladat törlése")}
                </button>
              </aside>
            </div>
          </section>
        ) : (
          <section className="taskEmpty">
            <ListTodo size={42} />
            <h2>{t(language, "No task", "Nincs feladat")}</h2>
            <button className="primaryButton" onClick={() => void onCreateTask()}>
              <Plus size={16} />
              {t(language, "New task", "Új feladat")}
            </button>
          </section>
        )}
      </main>

      <SystemStatusStrip
        config={config}
        chatStatus={chatStatus}
        onOpenAntigravity={() => onOpenSetup("intro")}
        onOpenLlms={() => onOpenSetup("llms")}
      />
    </div>
  );
}

function RichTaskEditor({
  value,
  language,
  onChange,
  placeholder,
  compact = false
}: {
  value: string;
  language: AppLanguage;
  onChange: (value: string) => void;
  placeholder: string;
  compact?: boolean;
}) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef("");

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || document.activeElement === editor) return;
    const html = markdownToEditorHtml(value);
    if (html !== lastHtmlRef.current) {
      editor.innerHTML = html;
      lastHtmlRef.current = html;
    }
  }, [value]);

  function commit() {
    const editor = editorRef.current;
    if (!editor) return;
    lastHtmlRef.current = editor.innerHTML;
    onChange(editorHtmlToMarkdown(editor.innerHTML));
  }

  function runCommand(command: string, commandValue?: string) {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    document.execCommand(command, false, commandValue);
    commit();
  }

  function insertInlineCode() {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const selected = window.getSelection()?.toString() || "code";
    document.execCommand("insertHTML", false, `<code>${escapeHtml(selected)}</code>`);
    commit();
  }

  function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
    window.requestAnimationFrame(commit);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== " " && event.key !== "Enter") return;

    const editor = editorRef.current;
    const block = editor ? activeEditorBlock(editor) : null;
    if (!editor || !block) return;

    const shortcut = textBeforeCursor(block).replace(/\u00a0/g, " ").trim();
    const command = markdownBlockShortcutCommand(shortcut);
    if (!command) return;

    event.preventDefault();
    if (command.name === "horizontalRule") {
      insertHorizontalRule(block);
      return;
    }

    block.textContent = "";
    placeCaretAtEnd(block);
    runCommand(command.name, command.value);
  }

  function handleInput() {
    const editor = editorRef.current;
    if (editor) {
      const block = activeEditorBlock(editor);
      const shortcut = block ? (block.textContent ?? "").replace(/\u00a0/g, " ").trim() : "";
      if (markdownBlockShortcutCommand(shortcut)?.name === "horizontalRule" && block) {
        insertHorizontalRule(block);
        return;
      }
      convertInlineMarkdownShortcut(editor);
    }
    commit();
  }

  function insertHorizontalRule(block: HTMLElement) {
    const editor = editorRef.current;
    if (!editor) return;

    const rule = document.createElement("hr");
    const nextParagraph = document.createElement("p");
    nextParagraph.appendChild(document.createElement("br"));

    if (block === editor) {
      editor.innerHTML = "";
      editor.append(rule, nextParagraph);
    } else {
      block.replaceWith(rule, nextParagraph);
    }

    placeCaretAtEnd(nextParagraph);
    commit();
  }

  return (
    <div className={`richTaskEditor ${compact ? "compact" : ""}`}>
      <div className="richEditorBar">
        <button type="button" onClick={() => runCommand("formatBlock", "h2")}>
          H2
        </button>
        <button type="button" onClick={() => runCommand("bold")}>
          B
        </button>
        <button type="button" onClick={() => runCommand("insertUnorderedList")}>
          <ListTodo size={14} />
        </button>
        <button type="button" onClick={insertInlineCode}>
          <BookOpen size={14} />
        </button>
      </div>
      <div
        ref={editorRef}
        className="wysiwygSurface"
        contentEditable
        data-placeholder={placeholder}
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onBlur={commit}
        onPaste={handlePaste}
        role="textbox"
        aria-label={t(language, "Rich text markdown editor", "Formázott markdown szerkesztő")}
      />
    </div>
  );
}

function QuickPromptsPanel({
  quickPrompts,
  language,
  onSave,
  onRunPrompt
}: {
  quickPrompts: AppConfig["quickPrompts"];
  language: AppLanguage;
  onSave: (quickPrompts: AppConfig["quickPrompts"]) => Promise<void>;
  onRunPrompt: (prompt: string) => Promise<void>;
}) {
  const firstPrompt = quickPrompts[0];
  const [selectedPromptId, setSelectedPromptId] = useState(firstPrompt?.id ?? "");
  const selectedPrompt = quickPrompts.find((prompt) => prompt.id === selectedPromptId) ?? firstPrompt;

  useEffect(() => {
    if (!selectedPromptId && firstPrompt) setSelectedPromptId(firstPrompt.id);
    if (selectedPromptId && !quickPrompts.some((prompt) => prompt.id === selectedPromptId)) {
      setSelectedPromptId(firstPrompt?.id ?? "");
    }
  }, [firstPrompt, quickPrompts, selectedPromptId]);

  async function updatePrompt(patch: Partial<AppConfig["quickPrompts"][number]>) {
    if (!selectedPrompt) return;
    await onSave(quickPrompts.map((prompt) => (prompt.id === selectedPrompt.id ? { ...prompt, ...patch } : prompt)));
  }

  async function addPrompt() {
    const prompt = {
      id: crypto.randomUUID(),
      title: t(language, "New quick prompt", "Új gyors prompt"),
      markdown: t(language, "Write the Antigravity instruction here.", "Írd ide az Antigravity utasítást."),
      attachToEveryChatRequest: false
    };
    await onSave([...quickPrompts, prompt]);
    setSelectedPromptId(prompt.id);
  }

  async function deletePrompt() {
    if (!selectedPrompt || quickPrompts.length <= 1) return;
    const nextPrompts = quickPrompts.filter((prompt) => prompt.id !== selectedPrompt.id);
    await onSave(nextPrompts);
    setSelectedPromptId(nextPrompts[0]?.id ?? "");
  }

  return (
    <section className="quickPromptsPanel">
      <header className="quickPromptsHeader">
        <div>
          <p className="eyebrow">{t(language, "Antigravity prompt presets", "Antigravity gyors promptok")}</p>
          <h2>{t(language, "Quick prompts", "Gyors promptok")}</h2>
          <span>{t(language, "These appear as one-click buttons in Work Chat.", "Ezek egykattintásos gombként jelennek meg a Munka chatben.")}</span>
        </div>
        <button className="primaryButton" type="button" onClick={() => void addPrompt()}>
          <Plus size={15} />
          {t(language, "New prompt", "Új prompt")}
        </button>
      </header>

      <div className="quickPromptsBody">
        <aside className="quickPromptList">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt.id}
              type="button"
              className={prompt.id === selectedPrompt?.id ? "active" : ""}
              onClick={() => setSelectedPromptId(prompt.id)}
            >
              <Send size={14} />
              <span>{prompt.title}</span>
            </button>
          ))}
        </aside>

        {selectedPrompt ? (
          <main className="quickPromptEditor">
            <div className="quickPromptEditorTop">
              <input
                value={selectedPrompt.title}
                onChange={(event) => void updatePrompt({ title: event.target.value })}
                aria-label={t(language, "Prompt title", "Prompt cím")}
              />
              <div>
                <button className="secondaryButton" type="button" onClick={() => void onRunPrompt(selectedPrompt.markdown)}>
                  <Play size={15} />
                  {t(language, "Run now", "Futtatás most")}
                </button>
                <button className="secondaryButton danger" type="button" onClick={() => void deletePrompt()} disabled={quickPrompts.length <= 1}>
                  <Trash2 size={15} />
                  {t(language, "Delete", "Törlés")}
                </button>
              </div>
            </div>
            <label className="quickPromptAttachToggle">
              <input
                type="checkbox"
                checked={Boolean(selectedPrompt.attachToEveryChatRequest)}
                onChange={(event) => void updatePrompt({ attachToEveryChatRequest: event.target.checked })}
              />
              <span>
                <strong>{t(language, "Attach to every chat request", "Csatolás minden chat kéréshez")}</strong>
                <small>
                  {t(
                    language,
                    "When enabled, this prompt is automatically appended to every Work Chat and Antigravity send.",
                    "Bekapcsolva ez a prompt automatikusan hozzáadódik minden Munka chat és Antigravity küldéshez."
                  )}
                </small>
              </span>
            </label>
            <RichTaskEditor
              value={selectedPrompt.markdown}
              language={language}
              placeholder={t(language, "Markdown prompt for Antigravity", "Markdown prompt Antigravitynek")}
              onChange={(markdown) => void updatePrompt({ markdown })}
            />
          </main>
        ) : null}
      </div>
    </section>
  );
}

function TaskChatPanel({
  task,
  conversation,
  input,
  onInput,
  pendingTaskPrompt,
  onRun,
  onToggleAutomation,
  automationActive,
  onSendToAntigravity,
  onReadAntigravity,
  onRunQuickPrompt,
  onCreateTaskFromPrompt,
  onDismissTaskPrompt,
  quickPrompts,
  antigravityModels,
  selectedAntigravityModel,
  onSelectAntigravityModel,
  isMonitoring,
  language
}: {
  task: CouncilTask;
  conversation: TaskConversation | undefined;
  input: string;
  onInput: (value: string) => void;
  pendingTaskPrompt: string;
  onRun: () => Promise<void>;
  onToggleAutomation: () => Promise<void>;
  automationActive: boolean;
  onSendToAntigravity: () => Promise<void>;
  onReadAntigravity: () => Promise<void>;
  onRunQuickPrompt: (prompt: string) => Promise<void>;
  onCreateTaskFromPrompt: (prompt: string, shouldExpand: boolean) => Promise<void>;
  onDismissTaskPrompt: () => void;
  quickPrompts: AppConfig["quickPrompts"];
  antigravityModels: AppConfig["antigravityModels"];
  selectedAntigravityModel: string;
  onSelectAntigravityModel: (modelLabel: string) => Promise<void>;
  isMonitoring: boolean;
  language: AppLanguage;
}) {
  const messages = conversation?.messages ?? [];
  const latestMessage = messages[messages.length - 1];
  const streamRef = useRef<HTMLDivElement | null>(null);
  const [lastAutoReadTaskId, setLastAutoReadTaskId] = useState<string | null>(null);

  function scrollChatToBottom(behavior: ScrollBehavior) {
    window.requestAnimationFrame(() => {
      const stream = streamRef.current;
      if (!stream) return;
      stream.scrollTo({ top: stream.scrollHeight, behavior });
    });
  }

  useEffect(() => {
    if (!conversation || lastAutoReadTaskId === task.id) return;
    setLastAutoReadTaskId(task.id);
    void onReadAntigravity();
  }, [conversation, lastAutoReadTaskId, onReadAntigravity, task.id]);

  useEffect(() => {
    scrollChatToBottom("auto");
    const timeout = window.setTimeout(() => scrollChatToBottom("auto"), 80);
    return () => window.clearTimeout(timeout);
  }, [conversation?.id, task.id]);

  useEffect(() => {
    scrollChatToBottom("smooth");
  }, [isMonitoring, latestMessage?.content, latestMessage?.id, messages.length, pendingTaskPrompt]);

  return (
    <section className="workChat">
      <header className="workChatHeader">
        <div>
          <p className="eyebrow">{t(language, "Work chat", "Munka chat")}</p>
          <h2>{task.title}</h2>
          <span>
            {isMonitoring
              ? t(language, "Live watching Antigravity output", "Antigravity válasz élő figyelése")
              : conversation
                ? conversationStatusLabel(conversation.status, language)
                : t(language, "No conversation", "Nincs beszélgetés")}
          </span>
        </div>
        <div className="workChatActions">
          <button
            className={`secondaryButton ${automationActive ? "danger" : ""}`}
            onClick={() => void onToggleAutomation()}
          >
            {automationActive ? <XCircle size={15} /> : <Play size={15} />}
            {automationActive
              ? t(language, "Pause automation", "Automata szüneteltetése")
              : t(language, "Start automation", "Automata futtatás indítása")}
          </button>
        </div>
      </header>

      <div className="workChatStream" ref={streamRef}>
        {messages.length === 0 ? (
          <div className="chatEmptyState">
            <MessageSquare size={36} />
            <h3>{t(language, "Start with a message", "Indítsd el csevegéssel")}</h3>
            <p>
              {t(
                language,
                "Tell Agents Council what to do with this task. Responses are saved as JSON and can be loaded later.",
                "Írd meg, mit csináljon az Agents Council ezzel a feladattal. A válaszok JSON-ban mentődnek, később visszatölthetők."
              )}
            </p>
          </div>
        ) : null}
        {messages.map((message) => (
          <ChatBubble key={message.id} message={message} language={language} />
        ))}
        {pendingTaskPrompt ? (
          <TaskProposalBubble
            prompt={pendingTaskPrompt}
            language={language}
            onCreate={(shouldExpand) => onCreateTaskFromPrompt(pendingTaskPrompt, shouldExpand)}
            onDismiss={onDismissTaskPrompt}
          />
        ) : null}
      </div>

      <footer className="workChatComposer">
        {quickPrompts.length > 0 ? (
          <QuickPromptBar
            prompts={quickPrompts}
            language={language}
            onRunPrompt={onRunQuickPrompt}
          />
        ) : null}
        <textarea
          value={input}
          onChange={(event) => onInput(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              void onRun();
            }
          }}
          placeholder={t(
            language,
            "Write a task here. Agents Council will ask whether to create a card from it.",
            "Írj ide egy feladatot. Az Agents Council megkérdezi, készüljön-e belőle kártya."
          )}
          rows={2}
        />
        <div className="composerBottomRow">
          <div className="chatModelBar">
            <label>
              <span>{t(language, "Antigravity model", "Antigravity modell")}</span>
              <select value={selectedAntigravityModel} onChange={(event) => void onSelectAntigravityModel(event.target.value)}>
                {antigravityModels.map((model) => (
                  <option key={model.id} value={model.label}>
                    {model.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="composerActions">
            <button className="secondaryButton" onClick={() => void onSendToAntigravity()} disabled={!conversation}>
              <Send size={15} />
              {t(language, "Send", "Küldés")}
            </button>
            <button className="primaryButton" onClick={() => void onRun()}>
              <Play size={15} />
              {input.trim() ? t(language, "Send message", "Üzenet küldése") : t(language, "Start autonomous agents", "Autonóm Agentek indítása")}
            </button>
          </div>
        </div>
      </footer>
    </section>
  );
}

function QuickPromptBar({
  prompts,
  language,
  onRunPrompt
}: {
  prompts: AppConfig["quickPrompts"];
  language: AppLanguage;
  onRunPrompt: (prompt: string) => Promise<void>;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(prompts.length);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    function measure() {
      const bar = barRef.current;
      const measurer = measureRef.current;
      if (!bar || !measurer) return;

      const availableWidth = bar.clientWidth;
      const promptButtons = Array.from(measurer.querySelectorAll<HTMLElement>("[data-measure-prompt]"));
      const moreButton = measurer.querySelector<HTMLElement>("[data-measure-more]");
      const moreWidth = moreButton?.offsetWidth ?? 34;
      const gap = 6;

      let used = 0;
      let nextVisibleCount = 0;

      for (let index = 0; index < promptButtons.length; index += 1) {
        const buttonWidth = promptButtons[index]?.offsetWidth ?? 0;
        const needsMoreButton = index < promptButtons.length - 1;
        const reservedWidth = needsMoreButton ? moreWidth + gap : 0;
        const nextUsed = used + (nextVisibleCount > 0 ? gap : 0) + buttonWidth;

        if (nextUsed + reservedWidth <= availableWidth) {
          used = nextUsed;
          nextVisibleCount += 1;
        } else {
          break;
        }
      }

      setVisibleCount(Math.max(availableWidth > moreWidth + 80 ? 1 : 0, nextVisibleCount));
    }

    measure();
    const observer = new ResizeObserver(measure);
    if (barRef.current) observer.observe(barRef.current);
    return () => observer.disconnect();
  }, [prompts]);

  const visiblePrompts = prompts.slice(0, visibleCount);
  const hiddenPrompts = prompts.slice(visibleCount);

  return (
    <div className="quickPromptBar" ref={barRef}>
      <div className="quickPromptBarVisible">
        {visiblePrompts.map((prompt) => (
          <button
            key={prompt.id}
            type="button"
            className="quickPromptChip"
            title={prompt.title}
            onClick={() => void onRunPrompt(prompt.markdown)}
          >
            <Send size={10} />
            <span>{prompt.title}</span>
          </button>
        ))}

        {hiddenPrompts.length > 0 ? (
          <div className="quickPromptMore">
            <button
              type="button"
              className="quickPromptMoreButton"
              aria-expanded={menuOpen}
              aria-label={t(language, "More quick prompts", "További gyors promptok")}
              onClick={() => setMenuOpen((current) => !current)}
            >
              ...
            </button>
            {menuOpen ? (
              <div className="quickPromptMoreMenu">
                {hiddenPrompts.map((prompt) => (
                  <button
                    key={prompt.id}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void onRunPrompt(prompt.markdown);
                    }}
                  >
                    <Send size={10} />
                    <span>{prompt.title}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="quickPromptMeasure" ref={measureRef} aria-hidden="true">
        {prompts.map((prompt) => (
          <button key={prompt.id} type="button" className="quickPromptChip" data-measure-prompt>
            <Send size={10} />
            <span>{prompt.title}</span>
          </button>
        ))}
        <button type="button" className="quickPromptMoreButton" data-measure-more>
          ...
        </button>
      </div>
    </div>
  );
}

function TaskProposalBubble({
  prompt,
  language,
  onCreate,
  onDismiss
}: {
  prompt: string;
  language: AppLanguage;
  onCreate: (shouldExpand: boolean) => Promise<void>;
  onDismiss: () => void;
}) {
  return (
    <article className="chatBubble system taskProposalBubble">
      <div className="chatBubbleBody">
        <header>
          <div>
            <strong>{t(language, "Create a task?", "Készüljön belőle feladat?")}</strong>
            <small>{t(language, "Agents Council can turn your message into a card", "Az Agents Council kártyává alakíthatja az üzeneted")}</small>
          </div>
        </header>
        <p>
          {t(
            language,
            "This looks like a new task. Should I create a task card from it, or create one and expand your description first?",
            "Ez új feladatnak tűnik. Hozzak létre belőle feladatkártyát, vagy előtte bővítsem ki a leírásodat?"
          )}
        </p>
        <div className="proposalPrompt">
          <MarkdownPreview value={prompt} compact />
        </div>
        <div className="proposalActions">
          <button className="secondaryButton" onClick={() => void onCreate(false)}>
            <Plus size={15} />
            {t(language, "Yes, create task", "Igen, hozz létre feladatot")}
          </button>
          <button className="primaryButton" onClick={() => void onCreate(true)}>
            <Bot size={15} />
            {t(language, "Create and expand my description", "Hozd létre és bővítsd ki a leírásom")}
          </button>
          <button className="secondaryButton compact" onClick={onDismiss}>
            {t(language, "Cancel", "Mégsem")}
          </button>
        </div>
      </div>
    </article>
  );
}

function ChatBubble({ message, language }: { message: TaskConversationMessage; language: AppLanguage }) {
  const meta = actorMeta(message.actor, language);
  return (
    <article className={`chatBubble ${message.actor}`}>
      <div className="chatAvatar">{meta.initial}</div>
      <div className="chatBubbleBody">
        <header>
          <div>
            <strong>{message.label}</strong>
            <small>{meta.label}</small>
          </div>
          <span>{formatDate(message.createdAt, language)}</span>
        </header>
        <MarkdownPreview value={message.content} compact />
        {message.statusMarker ? <small className="statusMarkerChip">{agentStatusLabel(message.statusMarker, language)}</small> : null}
      </div>
    </article>
  );
}

function actorMeta(actor: TaskConversationMessage["actor"], language: AppLanguage): { initial: string; label: string } {
  if (actor === "human") return { initial: language === "hu" ? "Te" : "You", label: t(language, "human start", "emberi indítás") };
  if (actor === "pm") return { initial: "PM", label: t(language, "Agents Council coordination", "Agents Council koordináció") };
  if (actor === "agent") return { initial: "AI", label: t(language, "role reviewer", "szerepkörös reviewer") };
  if (actor === "antigravity_out") return { initial: "AG", label: t(language, "sent to Antigravity", "Antigravitynek küldve") };
  if (actor === "antigravity_in") return { initial: "AG", label: t(language, "Antigravity reply", "Antigravity válasz") };
  return { initial: "SYS", label: t(language, "system", "rendszer") };
}

function MarkdownPreview({
  value,
  emptyText,
  compact = false
}: {
  value: string;
  emptyText?: string;
  compact?: boolean;
}) {
  const blocks = renderMarkdownBlocks(value.trim());

  if (blocks.length === 0) {
    return <div className={`markdownPreview ${compact ? "compact" : ""} emptyMarkdown`}>{emptyText ?? "Nincs tartalom."}</div>;
  }

  return <div className={`markdownPreview ${compact ? "compact" : ""}`}>{blocks}</div>;
}

function markdownToEditorHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const raw = lines[index] ?? "";
    const trimmed = raw.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    if (isMarkdownRule(trimmed)) {
      blocks.push("<hr>");
      index += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").trim().startsWith("```")) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    const image = trimmed.match(/^!\[(.*?)]\((.*?)\)$/);
    if (image) {
      blocks.push(`<figure><img src="${escapeHtml(image[2] ?? "")}" alt="${escapeHtml(image[1] ?? "")}"></figure>`);
      index += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1]?.length ?? 1;
      blocks.push(`<h${level}>${inlineMarkdownToHtml(heading[2] ?? "")}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test((lines[index] ?? "").trim())) {
        items.push((lines[index] ?? "").trim().replace(/^[-*]\s+/, ""));
        index += 1;
      }
      blocks.push(`<ul>${items.map((item) => `<li>${inlineMarkdownToHtml(item)}</li>`).join("")}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test((lines[index] ?? "").trim())) {
        items.push((lines[index] ?? "").trim().replace(/^\d+\.\s+/, ""));
        index += 1;
      }
      blocks.push(`<ol>${items.map((item) => `<li>${inlineMarkdownToHtml(item)}</li>`).join("")}</ol>`);
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (index < lines.length && (lines[index] ?? "").trim().startsWith(">")) {
        quote.push((lines[index] ?? "").trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(`<blockquote>${inlineMarkdownToHtml(quote.join(" "))}</blockquote>`);
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length) {
      const current = (lines[index] ?? "").trim();
      if (
        !current ||
        isMarkdownRule(current) ||
        current.startsWith("```") ||
        /^!\[(.*?)]\((.*?)\)$/.test(current) ||
        /^(#{1,3})\s+/.test(current) ||
        /^[-*]\s+/.test(current) ||
        /^\d+\.\s+/.test(current) ||
        current.startsWith(">")
      ) {
        break;
      }
      paragraph.push(current);
      index += 1;
    }
    blocks.push(`<p>${inlineMarkdownToHtml(paragraph.join(" "))}</p>`);
  }

  return blocks.join("");
}

function inlineMarkdownToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)]\(([^)]+)\)/g, '<a href="$2">$1</a>');
}

function editorHtmlToMarkdown(html: string): string {
  const root = document.createElement("div");
  root.innerHTML = html;
  return Array.from(root.childNodes)
    .map(blockNodeToMarkdown)
    .filter(Boolean)
    .join("\n\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function markdownBlockShortcutCommand(shortcut: string): { name: string; value?: string } | undefined {
  if (isMarkdownRule(shortcut)) return { name: "horizontalRule" };
  if (shortcut === "-" || shortcut === "*") return { name: "insertUnorderedList" };
  if (shortcut === "1.") return { name: "insertOrderedList" };
  if (shortcut === "#") return { name: "formatBlock", value: "h1" };
  if (shortcut === "##") return { name: "formatBlock", value: "h2" };
  if (shortcut === "###") return { name: "formatBlock", value: "h3" };
  if (shortcut === ">") return { name: "formatBlock", value: "blockquote" };
  return undefined;
}

function isMarkdownRule(value: string): boolean {
  return /^(?:-{3,}|\*{3,}|_{3,})$/.test(value.trim());
}

function convertInlineMarkdownShortcut(editor: HTMLElement): void {
  const block = activeEditorBlock(editor);
  if (!block) return;

  const text = block.textContent ?? "";
  if (!/\*\*[^*]+?\*\*/.test(text) && !/`[^`]+?`/.test(text)) return;

  if (block === editor) {
    editor.innerHTML = `<p>${inlineMarkdownToHtml(text)}</p>`;
    placeCaretAtEnd(editor.lastElementChild ?? editor);
    return;
  }

  block.innerHTML = inlineMarkdownToHtml(text);
  placeCaretAtEnd(block);
}

function activeEditorBlock(editor: HTMLElement): HTMLElement | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const anchor = selection.anchorNode;
  if (!anchor || !editor.contains(anchor)) return null;

  const element = anchor.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor instanceof HTMLElement ? anchor : null;
  if (!element) return editor;

  return element.closest("p,h1,h2,h3,li,blockquote,pre") ?? editor;
}

function textBeforeCursor(block: HTMLElement): string {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return "";

  const range = selection.getRangeAt(0);
  const before = range.cloneRange();
  before.selectNodeContents(block);
  before.setEnd(range.endContainer, range.endOffset);
  return before.toString();
}

function placeCaretAtEnd(element: Node): void {
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);

  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function blockNodeToMarkdown(node: ChildNode): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").trim();
  if (!(node instanceof HTMLElement)) return "";

  const tag = node.tagName.toLowerCase();
  if (tag === "h1") return `# ${inlineNodesToMarkdown(node.childNodes)}`.trim();
  if (tag === "h2") return `## ${inlineNodesToMarkdown(node.childNodes)}`.trim();
  if (tag === "h3") return `### ${inlineNodesToMarkdown(node.childNodes)}`.trim();
  if (tag === "hr") return "---";
  if (tag === "ul") {
    return Array.from(node.children)
      .filter((child) => child.tagName.toLowerCase() === "li")
      .map((child) => `- ${inlineNodesToMarkdown(child.childNodes).trim()}`)
      .join("\n");
  }
  if (tag === "ol") {
    return Array.from(node.children)
      .filter((child) => child.tagName.toLowerCase() === "li")
      .map((child, index) => `${index + 1}. ${inlineNodesToMarkdown(child.childNodes).trim()}`)
      .join("\n");
  }
  if (tag === "blockquote") return `> ${inlineNodesToMarkdown(node.childNodes).trim()}`;
  if (tag === "pre") return `\`\`\`\n${node.textContent?.trim() ?? ""}\n\`\`\``;
  if (tag === "figure") {
    const image = node.querySelector("img");
    if (image) return `![${image.getAttribute("alt") ?? ""}](${image.getAttribute("src") ?? ""})`;
  }
  if (tag === "img") return `![${node.getAttribute("alt") ?? ""}](${node.getAttribute("src") ?? ""})`;

  return inlineNodesToMarkdown(node.childNodes).trim();
}

function inlineNodesToMarkdown(nodes: NodeListOf<ChildNode> | ChildNode[]): string {
  return Array.from(nodes)
    .map((node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
      if (!(node instanceof HTMLElement)) return "";

      const tag = node.tagName.toLowerCase();
      if (tag === "strong" || tag === "b") return `**${inlineNodesToMarkdown(node.childNodes)}**`;
      if (tag === "code") return `\`${node.textContent ?? ""}\``;
      if (tag === "a") return `[${inlineNodesToMarkdown(node.childNodes)}](${node.getAttribute("href") ?? ""})`;
      if (tag === "br") return "\n";
      if (tag === "img") return `![${node.getAttribute("alt") ?? ""}](${node.getAttribute("src") ?? ""})`;
      if (tag === "div" || tag === "p") return inlineNodesToMarkdown(node.childNodes);
      return inlineNodesToMarkdown(node.childNodes);
    })
    .join("");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderMarkdownBlocks(value: string): React.ReactNode[] {
  const lines = value.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    if (isMarkdownRule(trimmed)) {
      blocks.push(<hr key={`hr-${index}`} />);
      index += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const language = trimmed.slice(3).trim();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").trim().startsWith("```")) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      index += 1;
      blocks.push(
        <pre className="markdownCodeBlock" key={`code-${index}`}>
          {language ? <span>{language}</span> : null}
          <code>{code.join("\n")}</code>
        </pre>
      );
      continue;
    }

    const image = trimmed.match(/^!\[(.*?)]\((.*?)\)$/);
    if (image) {
      blocks.push(
        <figure className="markdownImage" key={`image-${index}`}>
          <img src={image[2]} alt={image[1] || "Feltöltött kép"} />
          {image[1] ? <figcaption>{image[1]}</figcaption> : null}
        </figure>
      );
      index += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1]?.length ?? 1;
      const children = renderInlineMarkdown(heading[2] ?? "", `heading-${index}`);
      if (level === 1) blocks.push(<h1 key={`h-${index}`}>{children}</h1>);
      if (level === 2) blocks.push(<h2 key={`h-${index}`}>{children}</h2>);
      if (level === 3) blocks.push(<h3 key={`h-${index}`}>{children}</h3>);
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test((lines[index] ?? "").trim())) {
        items.push((lines[index] ?? "").trim().replace(/^[-*]\s+/, ""));
        index += 1;
      }
      blocks.push(
        <ul key={`ul-${index}`}>
          {items.map((item, itemIndex) => (
            <li key={`${index}-${itemIndex}`}>{renderInlineMarkdown(item, `${index}-${itemIndex}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test((lines[index] ?? "").trim())) {
        items.push((lines[index] ?? "").trim().replace(/^\d+\.\s+/, ""));
        index += 1;
      }
      blocks.push(
        <ol key={`ol-${index}`}>
          {items.map((item, itemIndex) => (
            <li key={`${index}-${itemIndex}`}>{renderInlineMarkdown(item, `${index}-${itemIndex}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (index < lines.length && (lines[index] ?? "").trim().startsWith(">")) {
        quote.push((lines[index] ?? "").trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(<blockquote key={`quote-${index}`}>{renderInlineMarkdown(quote.join(" "), `quote-${index}`)}</blockquote>);
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length) {
      const current = (lines[index] ?? "").trim();
      if (
        !current ||
        isMarkdownRule(current) ||
        current.startsWith("```") ||
        /^!\[(.*?)]\((.*?)\)$/.test(current) ||
        /^(#{1,3})\s+/.test(current) ||
        /^[-*]\s+/.test(current) ||
        /^\d+\.\s+/.test(current) ||
        current.startsWith(">")
      ) {
        break;
      }
      paragraph.push(current);
      index += 1;
    }
    blocks.push(<p key={`p-${index}`}>{renderInlineMarkdown(paragraph.join(" "), `p-${index}`)}</p>);
  }

  return blocks;
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenPattern = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(text))) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];

    if (token.startsWith("`")) {
      nodes.push(<code key={`${keyPrefix}-code-${match.index}`}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={`${keyPrefix}-strong-${match.index}`}>{token.slice(2, -2)}</strong>);
    } else {
      const link = token.match(/^\[([^\]]+)]\(([^)]+)\)$/);
      if (link) {
        nodes.push(
          <a key={`${keyPrefix}-link-${match.index}`} href={link[2]} target="_blank" rel="noreferrer">
            {link[1]}
          </a>
        );
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function conversationStatusLabel(status: TaskConversation["status"], language: AppLanguage): string {
  if (status === "running") return t(language, "Running", "Folyamatban");
  if (status === "paused") return t(language, "Paused", "Szünetel");
  if (status === "stopped") return t(language, "Stopped", "Leállítva");
  if (status === "done") return t(language, "Done", "Kész");
  return t(language, "Waiting", "Várakozik");
}

function SystemStatusStrip({
  config,
  chatStatus,
  onOpenAntigravity,
  onOpenLlms
}: {
  config: AppConfig;
  chatStatus: AntigravityChatStatus | null;
  onOpenAntigravity: () => void;
  onOpenLlms: () => void;
}) {
  return (
    <footer className="systemStrip">
      <button className="systemChip" onClick={onOpenAntigravity}>
        <span className={`miniDot ${chatStatus?.connected ? "ok" : "bad"}`} />
        Antigravity {chatStatus?.connected ? t(config.language, "active", "aktív") : t(config.language, "inactive", "nem aktív")}
      </button>
      <div className="systemProviders">
        {config.llmProviders.map((provider) => (
          <button className="systemChip" key={provider.id} onClick={onOpenLlms}>
            <span className={`miniDot ${provider.lastTestSuccess === false ? "bad" : provider.enabled ? "ok" : "idle"}`} />
            {provider.label}
            <small>
              {provider.lastTestedAt
                ? `${t(config.language, "last call", "utolsó hívás")}: ${formatDate(provider.lastTestedAt, config.language)}`
                : t(config.language, "no call yet", "nincs hívás")}
            </small>
          </button>
        ))}
      </div>
    </footer>
  );
}

function sortTasksForDisplay(tasks: CouncilTask[]): CouncilTask[] {
  return [...tasks].sort((left, right) => {
    const leftOrder = typeof left.order === "number" ? left.order : 0;
    const rightOrder = typeof right.order === "number" ? right.order : 0;
    return leftOrder - rightOrder || left.updatedAt.localeCompare(right.updatedAt);
  });
}

function reorderTasksForDrop(
  tasks: CouncilTask[],
  draggedTaskId: string,
  targetStatus: CouncilTaskStatus,
  targetTaskId?: string
): CouncilTask[] {
  const ordered = sortTasksForDisplay(tasks);
  const draggedTask = ordered.find((task) => task.id === draggedTaskId);
  if (!draggedTask) return ordered;

  const movedTask: CouncilTask = {
    ...draggedTask,
    status: targetStatus,
    ...(targetStatus === "in_progress" ? { lastRunAt: new Date().toISOString() } : {})
  };
  const withoutMoved = ordered
    .filter((task) => task.id !== draggedTaskId)
    .map((task) =>
      targetStatus === "in_progress" && task.status === "in_progress" ? { ...task, status: "waiting" as CouncilTaskStatus } : task
    );

  const targetIndex = targetTaskId ? withoutMoved.findIndex((task) => task.id === targetTaskId) : -1;
  const insertIndex =
    targetIndex >= 0
      ? targetIndex
      : withoutMoved.reduce((lastIndex, task, index) => (task.status === targetStatus ? index + 1 : lastIndex), withoutMoved.length);

  const next = [...withoutMoved];
  next.splice(insertIndex, 0, movedTask);
  return next.map((task, index) => ({ ...task, order: index }));
}

function isCouncilTaskStatus(value: string): value is CouncilTaskStatus {
  return value === "backlog" || value === "waiting" || value === "in_progress" || value === "done";
}

function taskStatusLabel(status: CouncilTaskStatus, language: AppLanguage): string {
  if (status === "backlog") return "Backlog";
  if (status === "in_progress") return t(language, "In progress", "Folyamatban");
  if (status === "done") return t(language, "Done", "Kész");
  return t(language, "Waiting", "Várakozik");
}

function isTaskAutomationActive(
  task: CouncilTask,
  conversation: TaskConversation | undefined,
  isMonitoring: boolean
): boolean {
  return (
    isMonitoring ||
    task.status === "waiting" ||
    task.status === "in_progress" ||
    conversation?.status === "running" ||
    conversation?.status === "paused"
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function latestAntigravityContent(conversation: TaskConversation | undefined): string | undefined {
  return [...(conversation?.messages ?? [])].reverse().find((message) => message.actor === "antigravity_in")?.content.trim();
}

function latestAntigravityDirectiveContent(conversation: TaskConversation | undefined): string | undefined {
  return [...(conversation?.messages ?? [])].reverse().find((message) => message.actor === "antigravity_out")?.content.trim();
}

function countAntigravityRounds(conversation: TaskConversation | undefined): number {
  return conversation?.messages.filter((message) => message.actor === "antigravity_out").length ?? 0;
}

function kanbanColumns(language: AppLanguage): Array<{ status: CouncilTaskStatus; label: string; help: string }> {
  return [
    {
      status: "backlog",
      label: "Backlog",
      help: t(language, "Not started automatically", "Nem indul automatikusan")
    },
    {
      status: "waiting",
      label: t(language, "Waiting", "Várakozik"),
      help: t(language, "Ready for the next run", "Következő futásra kész")
    },
    {
      status: "in_progress",
      label: t(language, "In progress", "Folyamatban"),
      help: t(language, "Currently being worked on", "Éppen dolgozik rajta")
    },
    {
      status: "done",
      label: t(language, "Done", "Kész"),
      help: t(language, "Finished or approved", "Lezárt vagy jóváhagyott")
    }
  ];
}

function titleFromPrompt(prompt: string, language: AppLanguage): string {
  const firstLine = prompt
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  const cleaned = (firstLine ?? "")
    .replace(/^#{1,6}\s+/, "")
    .replace(/^[-*]\s+/, "")
    .replace(/^\d+\.\s+/, "")
    .trim();

  if (!cleaned) return t(language, "New chat task", "Új chat feladat");
  return cleaned.length > 86 ? `${cleaned.slice(0, 83).trim()}...` : cleaned;
}

function buildTaskFromPrompt(
  prompt: string,
  language: AppLanguage,
  shouldExpand: boolean,
  antigravityModel?: AppConfig["antigravityModels"][number]
): CouncilTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: titleFromPrompt(prompt, language),
    status: "in_progress",
    ...(antigravityModel ? { antigravityModel: antigravityModel.label } : {}),
    markdown: taskMarkdownFromPrompt(prompt, language, shouldExpand),
    acceptanceCriteria: shouldExpand ? acceptanceCriteriaFromPrompt(prompt, language) : "",
    definitionOfDone: shouldExpand ? definitionOfDoneFromPrompt(prompt, language) : "",
    images: [],
    createdAt: now,
    updatedAt: now,
    lastRunAt: now
  };
}

function availableAntigravityModels(config: AppConfig): AppConfig["antigravityModels"] {
  const enabled = config.antigravityModels.filter((model) => model.enabled);
  return enabled.length > 0 ? enabled : config.antigravityModels.slice(0, 1);
}

function selectedTaskAntigravityModel(
  task: CouncilTask | undefined,
  models: AppConfig["antigravityModels"]
): AppConfig["antigravityModels"][number] | undefined {
  return models.find((model) => model.label === task?.antigravityModel) ?? models[0];
}

function antigravityProjectContext(
  chatStatus: AntigravityChatStatus | null,
  workspaceInfo: WorkspaceInfo | null,
  language: AppLanguage
): { label: string; name: string; title: string } {
  if (chatStatus?.connected) {
    const parsed = parseAntigravityTarget(chatStatus.targetTitle, chatStatus.targetUrl);
    const tab = parsed.tab ? ` - ${parsed.tab}` : "";
    return {
      label: "Antigravity",
      name: `${parsed.project}${tab}`,
      title: [parsed.project, parsed.tab, chatStatus.targetTitle, chatStatus.targetUrl].filter(Boolean).join("\n")
    };
  }

  return {
    label: t(language, "Council project", "Council projekt"),
    name: workspaceInfo?.name ?? "Agents Council",
    title: workspaceInfo?.root ?? t(language, "Antigravity is not connected.", "Antigravity nincs kapcsolódva.")
  };
}

function parseAntigravityTarget(title = "", url = ""): { project: string; tab: string } {
  const source = decodeURIComponent(title || url || "").replace(/^vscode-file:\/\/vscode-app\//, "");
  const withoutNoise = source
    .replace(/\s*[—-]\s*(Antigravity|Windsurf|Visual Studio Code).*$/i, "")
    .replace(/\s*\(Workspace\).*$/i, "")
    .trim();
  const parts = withoutNoise
    .split(/\s+[—-]\s+|\/|\\/)
    .map((part) => part.trim())
    .filter(Boolean);
  const project = parts.find((part) => !/^(workbench|browser|index\.html|vscode-app|Applications)$/i.test(part)) ?? withoutNoise;
  const tab = parts.length > 1 ? parts[parts.length - 1] ?? "" : "";

  return {
    project: project || "Antigravity",
    tab: tab && tab !== project ? tab : ""
  };
}

function buildChatRequestPrompt(prompt: string, quickPrompts: AppConfig["quickPrompts"], language: AppLanguage): string {
  const basePrompt = prompt.trim();
  const baseFingerprint = normalizePromptForComparison(basePrompt);
  const attachedPrompts = quickPrompts
    .filter((quickPrompt) => quickPrompt.attachToEveryChatRequest && quickPrompt.markdown.trim())
    .map((quickPrompt) => ({
      title: quickPrompt.title.trim() || t(language, "Attached prompt", "Csatolt prompt"),
      markdown: quickPrompt.markdown.trim(),
      fingerprint: normalizePromptForComparison(quickPrompt.markdown)
    }))
    .filter((quickPrompt, index, prompts) => {
      if (quickPrompt.fingerprint === baseFingerprint) return false;
      return prompts.findIndex((item) => item.fingerprint === quickPrompt.fingerprint) === index;
    });

  if (attachedPrompts.length === 0) return basePrompt;

  const attachmentBlock = attachedPrompts
    .map((quickPrompt) => `### ${quickPrompt.title}\n\n${quickPrompt.markdown}`)
    .join("\n\n");
  const heading = t(language, "Always-attached prompts", "Mindig csatolt promptok");

  if (!basePrompt) return `## ${heading}\n\n${attachmentBlock}`;
  return `${basePrompt}\n\n---\n\n## ${heading}\n\n${attachmentBlock}`;
}

function normalizePromptForComparison(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function taskMarkdownFromPrompt(prompt: string, language: AppLanguage, shouldExpand: boolean): string {
  if (language === "hu" && shouldExpand) {
    return `## Leírás\n\n${prompt}\n\n## Kiegészített kontextus\n\n- A feladat a munka chatből érkezett, ezért új kártyaként lett létrehozva.\n- Az Agents Council azonnal elindítja a szerepkörös áttekintést.\n- Antigravity felé konkrét, ellenőrizhető direktívát kell készíteni.\n\n## Elvárt eredmény\n\nA feladat végén legyen világos, mit módosított Antigravity, milyen bizonyítékot adott, és maradt-e nyitott kérdés.\n`;
  }

  if (language !== "hu" && shouldExpand) {
    return `## Description\n\n${prompt}\n\n## Expanded context\n\n- This task came from the work chat and was converted into a new card.\n- Agents Council will start role-based review immediately.\n- The output for Antigravity should be concrete and verifiable.\n\n## Expected outcome\n\nAt the end, it should be clear what Antigravity changed, what evidence was provided, and whether any open questions remain.\n`;
  }

  if (language === "hu") {
    return `## Leírás\n\n${prompt}\n\n## Kontextus\n\nA feladat chatből lett létrehozva, és az Agents Council azonnal elindította a feldolgozását.\n`;
  }

  return `## Description\n\n${prompt}\n\n## Context\n\nThis task was created from chat, and Agents Council started working on it immediately.\n`;
}

function acceptanceCriteriaFromPrompt(prompt: string, language: AppLanguage): string {
  const title = titleFromPrompt(prompt, language);
  if (language === "hu") {
    return [
      `- A(z) "${title}" feladat célja egyértelműen visszaellenőrizhető.`,
      "- Antigravity válasza tartalmazza a konkrét módosításokat vagy döntéseket.",
      "- Az Agents Council kap tesztbizonyítékot, képernyőképet, logot vagy indoklást, ha teszt nem futott.",
      "- A fennmaradó kockázatok és nyitott kérdések külön listában szerepelnek."
    ].join("\n");
  }

  return [
    `- The goal of "${title}" is clear and verifiable.`,
    "- Antigravity's response includes the exact changes or decisions.",
    "- Agents Council receives test evidence, screenshots, logs, or a reason if tests were not run.",
    "- Remaining risks and open questions are listed separately."
  ].join("\n");
}

function definitionOfDoneFromPrompt(prompt: string, language: AppLanguage): string {
  const title = titleFromPrompt(prompt, language);
  if (language === "hu") {
    return [
      `- A(z) "${title}" kártya végigment a bekapcsolt agenteken.`,
      "- A létrejött direktíva elküldhető Antigravitynek, vagy az Agents Council jóváhagyta a munkát.",
      "- A beszélgetés és a döntési nyom JSON-ban megmaradt."
    ].join("\n");
  }

  return [
    `- "${title}" has been reviewed by the enabled agents.`,
    "- The resulting directive can be sent to Antigravity, or Agents Council approved the work.",
    "- The conversation and decision trail remain saved as JSON."
  ].join("\n");
}

function agentStatusLabel(status: keyof typeof STATUS_LABELS, language: AppLanguage): string {
  if (status === "concern") return t(language, "Concern", "Észrevétel");
  if (status === "question") return t(language, "Question", "Kérdés");
  if (status === "no_concern") return t(language, "No concern", "Nincs észrevétel");
  return t(language, "Waiting", "Várakozik");
}

function formatDate(value: string, language: AppLanguage): string {
  return new Intl.DateTimeFormat(language === "hu" ? "hu-HU" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function WelcomePanel({
  hasTarget,
  directChatEnabled,
  chatStatus,
  busy,
  onChoose,
  onStart,
  onStartLive,
  onRefreshChat,
  onOpenSettings,
  onDropPath
}: {
  hasTarget: boolean;
  directChatEnabled: boolean;
  chatStatus: AntigravityChatStatus | null;
  busy: boolean;
  onChoose: () => Promise<void>;
  onStart: () => Promise<void>;
  onStartLive: () => Promise<void>;
  onRefreshChat: () => Promise<void>;
  onOpenSettings: () => void;
  onDropPath: (targetPath: string) => void;
}) {
  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const file = event.dataTransfer.files[0] as (File & { path?: string }) | undefined;
    const path = file?.path;
    if (path) onDropPath(path);
  }

  return (
    <section className="welcomePanel">
      <div
        className="dropZone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
      >
        <div className="dropIcon">
          <MessageSquare size={30} />
        </div>
        <h2>Audit the live Antigravity chat</h2>
        <p>Agents Council reads the active Antigravity chat through the local debug connection, turns that conversation into audit evidence, then the reviewer agents approve it or write a directive back.</p>
        <div className={`welcomeConnection ${chatStatus?.connected ? "connected" : ""}`}>
          <span className={`statusDot ${chatStatus?.connected ? "no_concern" : "missing"}`} />
          <div>
            <strong>{chatStatus?.connected ? "Antigravity chat connected" : directChatEnabled ? "Waiting for Antigravity debug port" : "Direct Chat is off"}</strong>
            <small>{chatStatus?.message ?? "Use the debug launcher, then test the connection."}</small>
          </div>
        </div>
        <div className="welcomeActions">
          {directChatEnabled ? (
            <button className="primaryButton large" onClick={() => void onStartLive()} disabled={busy}>
              <MessageSquare size={17} />
              Start Live Audit
            </button>
          ) : (
            <button className="primaryButton large" onClick={onOpenSettings}>
              <Settings size={17} />
              Enable Direct Chat
            </button>
          )}
          <button className="secondaryButton large" onClick={() => void onRefreshChat()} disabled={busy || !directChatEnabled}>
            <Radio size={17} />
            Test Connection
          </button>
          <button className="secondaryButton large" onClick={() => void onChoose()}>
            <FolderOpen size={17} />
            File Fallback
          </button>
          <button className="secondaryButton large quiet" onClick={() => void onStart()} disabled={!hasTarget || busy}>
            <Radio size={17} />
            Start File Audit
          </button>
        </div>
      </div>

      <div className="quickGuide">
        <div>
          <strong>1. Connect</strong>
          <span>Launch Antigravity with the local debug port.</span>
        </div>
        <div>
          <strong>2. Capture chat</strong>
          <span>Agents Council reads the active conversation as evidence.</span>
        </div>
        <div>
          <strong>3. Decide</strong>
          <span>Approval marker or directive back to Antigravity.</span>
        </div>
      </div>
    </section>
  );
}

function AuditPipeline({ session }: { session: CouncilSession | undefined }) {
  const state = session?.state ?? "idle";
  const steps = [
    { id: "target", label: "Target", done: state !== "idle" },
    { id: "round1", label: "Round 1", done: (session?.roundNumber ?? 0) >= 1 },
    { id: "round2", label: "Round 2", done: (session?.roundNumber ?? 0) >= 2 },
    { id: "decision", label: state === "approved" ? "Approved" : state === "issue_directive" ? "Directive" : "Decision", done: state === "approved" || state === "issue_directive" }
  ];

  return (
    <nav className="pipeline">
      {steps.map((step, index) => (
        <div className={`pipelineStep ${step.done ? "done" : ""}`} key={step.id}>
          <span>{step.done ? <Check size={13} /> : index + 1}</span>
          {step.label}
        </div>
      ))}
    </nav>
  );
}

function SetupWizard({
  config,
  step,
  chatStatus,
  busy,
  onStep,
  onSave,
  onTestAntigravity,
  onDone
}: {
  config: AppConfig;
  step: SetupStep;
  chatStatus: AntigravityChatStatus | null;
  busy: boolean;
  onStep: (step: SetupStep) => void;
  onSave: (config: AppConfig) => Promise<void>;
  onTestAntigravity: () => Promise<void>;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<AppConfig>(config);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [providerResults, setProviderResults] = useState<Record<string, { ok: boolean; message: string }>>({});
  const language = draft.language;
  const installedProviders = draft.llmProviders.filter((provider) => provider.enabled);
  const selectableProviders = installedProviders.length > 0 ? installedProviders : draft.llmProviders.slice(0, 1);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  async function saveLanguage(language: AppLanguage) {
    const nextDraft = {
      ...draft,
      language,
      onboarding: { ...draft.onboarding, languageSelected: true }
    };
    setDraft(nextDraft);
    await onSave(nextDraft);
    onStep("intro");
  }

  async function saveDraft(nextStep?: SetupStep) {
    const nextDraft = nextStep === "agents" ? ensureAgentsUseInstalledProviders(draft) : draft;
    setDraft(nextDraft);
    await onSave(nextDraft);
    if (nextStep) onStep(nextStep);
  }

  async function finishSetup() {
    await onSave({
      ...ensureAgentsUseInstalledProviders(draft),
      onboarding: { ...draft.onboarding, completed: true, languageSelected: true }
    });
    onDone();
  }

  async function testProvider(providerId: string) {
    if (!window.council) return;
    const provider = draft.llmProviders.find((item) => item.id === providerId);
    if (!provider) return;
    setTestingProviderId(providerId);
    try {
      const result = await window.council.testLlmProvider(provider);
      setProviderResults((current) => ({ ...current, [providerId]: result }));
      setDraft((current) => ({
        ...current,
        llmProviders: current.llmProviders.map((item) =>
          item.id === providerId
            ? result.ok
              ? {
                ...item,
                enabled: true,
                lastTestedAt: new Date().toISOString(),
                lastTestSuccess: true
              }
              : {
                ...item,
                lastTestedAt: new Date().toISOString(),
                lastTestSuccess: false,
                lastError: result.message
              }
            : item
        )
      }));
    } finally {
      setTestingProviderId(null);
    }
  }

  function updateProvider(providerId: string, patch: Partial<AppConfig["llmProviders"][number]>) {
    setDraft((current) => ({
      ...current,
      llmProviders: current.llmProviders.map((provider) =>
        provider.id === providerId ? { ...provider, ...patch } : provider
      )
    }));
  }

  function removeProvider(providerId: string) {
    setDraft((current) => ({
      ...current,
      llmProviders: current.llmProviders.filter((provider) => provider.id !== providerId),
      agentDefinitions: current.agentDefinitions.map((agent) =>
        agent.providerId === providerId
          ? {
            ...agent,
            providerId: fallbackProviderId(current.llmProviders.filter((provider) => provider.id !== providerId))
          }
          : agent
      )
    }));
  }

  function addProvider(kind: "openai" | "anthropic" | "perplexity") {
    const template = providerTemplate(kind);
    setDraft((current) => ({
      ...current,
      llmProviders: [...current.llmProviders, { ...template, id: `${template.id}-${Date.now()}` }]
    }));
  }

  function updateAgent(agentId: string, patch: Partial<AgentDefinition>) {
    setDraft((current) => ({
      ...current,
      agentDefinitions: current.agentDefinitions.map((agent) => (agent.id === agentId ? { ...agent, ...patch } : agent))
    }));
  }

  function addAgent() {
    const providerId = selectableProviders[0]?.id ?? fallbackProviderId(draft.llmProviders);
    setDraft((current) => ({
      ...current,
      agentDefinitions: [
        ...current.agentDefinitions,
        {
          id: `agent-${Date.now()}`,
          name: "New Agent",
          role: "Custom Reviewer",
          enabled: true,
          providerId,
          systemPrompt: "You are a custom audit agent. Review the Antigravity work from your assigned perspective."
        }
      ]
    }));
  }

  function removeAgent(agentId: string) {
    setDraft((current) => ({
      ...current,
      agentDefinitions: current.agentDefinitions.filter((agent) => agent.id !== agentId)
    }));
  }

  return (
    <div className="setupShell">
      <div className="setupCard">
        <aside className="setupRail">
          <BrandIdentity
            className="setupBrand"
            subtitle={t(language, "Automated AI development council", "Automatizált AI fejlesztő tanács")}
          />
          <button className={`setupStep ${step === "language" ? "active" : ""}`} onClick={() => onStep("language")}>
            <span>0</span>
            {t(language, "Language", "Nyelv")}
          </button>
          <button className={`setupStep ${step === "intro" ? "active" : ""}`} onClick={() => onStep("intro")}>
            <span>1</span>
            Antigravity
          </button>
          <button className={`setupStep ${step === "llms" ? "active" : ""}`} onClick={() => onStep("llms")}>
            <span>2</span>
            {t(language, "LLM connections", "LLM kapcsolatok")}
          </button>
          <button className={`setupStep ${step === "agents" ? "active" : ""}`} onClick={() => onStep("agents")}>
            <span>3</span>
            {t(language, "Agents", "Agentek")}
          </button>
        </aside>

        <main className="setupMain">
          {step === "language" ? (
            <section className="setupPage languagePage">
              <div className="setupHero">
                <div>
                  <p className="eyebrow">Before setup</p>
                  <h2>Choose your language</h2>
                  <p>
                    This controls the Agents Council interface and the language used for new system messages,
                    agent conversation scaffolding, and Antigravity directives.
                  </p>
                </div>
              </div>

              <div className="languageChoiceGrid">
                <button
                  className={`languageChoice ${draft.language === "en" ? "active" : ""}`}
                  onClick={() => void saveLanguage("en")}
                >
                  <span>EN</span>
                  <strong>English</strong>
                  <small>Use English for the app and future conversations.</small>
                </button>
                <button
                  className={`languageChoice ${draft.language === "hu" ? "active" : ""}`}
                  onClick={() => void saveLanguage("hu")}
                >
                  <span>HU</span>
                  <strong>Magyar</strong>
                  <small>Magyar felület és magyar Agents Council beszélgetések.</small>
                </button>
              </div>
            </section>
          ) : null}

          {step === "intro" ? (
            <section className="setupPage">
              <div className="setupHero">
                <div>
                  <p className="eyebrow">{t(language, "First step", "Első lépés")}</p>
                  <h2>{t(language, "What is this system?", "Mi ez a rendszer?")}</h2>
                  <p>
                    {t(
                      language,
                      "Agents Council is a configurable AI agent council. It watches and audits Antigravity work, then either approves it or sends a correction directive back based on your rules and roles.",
                      "Az Agents Council egy beállítható AI agent tanács. Antigravity munkáját figyeli, auditálja, majd a megadott szabályok és szerepkörök alapján vagy jóváhagyja, vagy javítási utasítást küld vissza."
                    )}
                  </p>
                </div>
              </div>

              <div className={`setupConnection ${chatStatus?.connected ? "connected" : ""}`}>
                {chatStatus?.connected ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
                <div>
                  <strong>
                    {chatStatus?.connected
                      ? t(language, "Antigravity detected in debug mode", "Antigravity érzékelve debug módban")
                      : t(language, "Antigravity is not detected in debug mode yet", "Antigravity még nincs debug módban érzékelve")}
                  </strong>
                  <span>{chatStatus?.message ?? t(language, "Start Antigravity in debug mode, then press the test button.", "Indítsd Antigravity-t debug módban, majd nyomd meg a teszt gombot.")}</span>
                </div>
              </div>

              <div className="setupActions">
                <button className="primaryButton large" onClick={() => void onTestAntigravity()} disabled={busy}>
                  {busy ? <RefreshCw className="spin" size={17} /> : <Radio size={17} />}
                  {t(language, "Test: is it ready?", "Teszt: már jó?")}
                </button>
                <button
                  className="primaryButton large"
                  onClick={() => void saveDraft("llms")}
                  disabled={!chatStatus?.connected}
                >
                  <ArrowRight size={17} />
                  {t(language, "Next", "Következő")}
                </button>
              </div>

              <details className="setupGuide">
                <summary>
                  <BookOpen size={16} />
                  {t(language, "Setup guide", "Beállítási útmutató")}
                </summary>
                <ol>
                  <li>{t(language, "Quit Antigravity if it is already running normally.", "Zárd be Antigravity-t, ha már fut normál módban.")}</li>
                  <li>{t(language, "Launch:", "Indítsd el:")} <strong>Start Antigravity Debug.command</strong>.</li>
                  <li>{t(language, "Open the Antigravity chat you want to audit.", "Nyisd meg azt az Antigravity chatet, amit auditálni akarsz.")}</li>
                  <li>{t(language, "Come back here and press:", "Gyere vissza ide, és nyomd meg:")} <strong>{t(language, "Test: is it ready?", "Teszt: már jó?")}</strong>.</li>
                </ol>
              </details>
            </section>
          ) : null}

          {step === "llms" ? (
            <section className="setupPage">
              <div className="setupHeader">
                <div>
                  <p className="eyebrow">{t(language, "Second step", "Második lépés")}</p>
                  <h2>{t(language, "LLM connections", "LLM kapcsolatok")}</h2>
                  <p>
                    {t(
                      language,
                      "Choose which models the agents can use. Only active connections appear later in the agent selector.",
                      "Állítsd be, melyik modelleket használhatják az agentek. Csak az aktív kapcsolatok jelennek meg később az agent választóban."
                    )}
                  </p>
                </div>
                <div className="addProviderRow">
                  <button className="secondaryButton compact" onClick={() => addProvider("anthropic")}>
                    <Plus size={14} />
                    Claude
                  </button>
                  <button className="secondaryButton compact" onClick={() => addProvider("openai")}>
                    <Plus size={14} />
                    ChatGPT
                  </button>
                  <button className="secondaryButton compact" onClick={() => addProvider("perplexity")}>
                    <Plus size={14} />
                    Perplexity
                  </button>
                </div>
              </div>

              <div className="providerGrid">
                {draft.llmProviders.map((provider) => {
                  const result = providerResults[provider.id];
                  return (
                    <article className={`providerCard ${provider.enabled ? "enabled" : ""}`} key={provider.id}>
                      <div className="providerCardHeader">
                        <label className="toggleRow">
                          <input
                            type="checkbox"
                            checked={provider.enabled}
                            onChange={(event) => updateProvider(provider.id, { enabled: event.target.checked })}
                          />
                          <span>{provider.enabled ? t(language, "Active", "Aktív") : t(language, "Inactive", "Inaktív")}</span>
                        </label>
                        <button className="iconButton small" title={t(language, "Remove connection", "Kapcsolat törlése")} onClick={() => removeProvider(provider.id)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <label>
                        {t(language, "Name", "Név")}
                        <input value={provider.label} onChange={(event) => updateProvider(provider.id, { label: event.target.value })} />
                      </label>
                      <label>
                        {t(language, "Type", "Típus")}
                        <select
                          value={provider.provider}
                          onChange={(event) =>
                            updateProvider(provider.id, { provider: event.target.value as AppConfig["llmProviders"][number]["provider"] })
                          }
                        >
                          <option value="anthropic">Claude / Anthropic</option>
                          <option value="openai_compatible">OpenAI-compatible</option>
                        </select>
                      </label>
                      <label>
                        {t(language, "Model", "Model")}
                        <input
                          value={provider.model}
                          onChange={(event) => updateProvider(provider.id, { model: event.target.value })}
                        />
                      </label>
                      <label>
                        API key
                        <input
                          type="password"
                          value={provider.apiKey ?? ""}
                          placeholder={provider.apiKeyEnv ?? "API key"}
                          onChange={(event) => updateProvider(provider.id, { apiKey: event.target.value })}
                        />
                      </label>
                      <button className="secondaryButton" onClick={() => void testProvider(provider.id)} disabled={testingProviderId === provider.id}>
                        {testingProviderId === provider.id ? <RefreshCw className="spin" size={15} /> : <Radio size={15} />}
                        {t(language, "Test connection", "Kapcsolat teszt")}
                      </button>
                      {result ? <p className={`testResult ${result.ok ? "ok" : "bad"}`}>{result.message}</p> : null}
                    </article>
                  );
                })}
              </div>

              <div className="setupFooter">
                <button className="secondaryButton large" onClick={() => onStep("intro")}>
                  {t(language, "Back", "Vissza")}
                </button>
                <button className="primaryButton large" onClick={() => void saveDraft("agents")}>
                  <ArrowRight size={17} />
                  {t(language, "Next", "Következő")}
                </button>
              </div>
            </section>
          ) : null}

          {step === "agents" ? (
            <section className="setupPage">
              <div className="setupHeader">
                <div>
                  <p className="eyebrow">{t(language, "Third step", "Harmadik lépés")}</p>
                  <h2>{t(language, "Agents and roles", "Agentek és szerepkörök")}</h2>
                  <p>
                    {t(
                      language,
                      "Choose who should work. You can edit the default agents and add new ones.",
                      "Kapcsold be, kik dolgozzanak. A default agenteket átírhatod, és újakat is hozzáadhatsz."
                    )}
                  </p>
                </div>
                <button className="secondaryButton" onClick={addAgent}>
                  <Plus size={15} />
                  {t(language, "New agent", "Új agent")}
                </button>
              </div>

              <div className="automationRulePanel">
                <div>
                  <strong>{t(language, "Autonomous round limit", "Autonóm körlimit")}</strong>
                  <small>
                    {t(
                      language,
                      "The queue runner pauses after this many Antigravity/Council loops.",
                      "Ennyi Antigravity/Council kör után az automata szünetel."
                    )}
                  </small>
                </div>
                <label>
                  {t(language, "Max rounds", "Max kör")}
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={draft.automation.maxRounds}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        automation: {
                          ...current.automation,
                          maxRounds: Math.min(50, Math.max(1, Number(event.target.value) || 10))
                        }
                      }))
                    }
                  />
                </label>
              </div>

              <div className="agentConfigList">
                {draft.agentDefinitions.map((agent) => (
                  <article className="agentConfigCard" key={agent.id}>
                    <div className="agentConfigHeader">
                      <label className="toggleRow">
                        <input
                          type="checkbox"
                          checked={agent.enabled}
                          onChange={(event) => updateAgent(agent.id, { enabled: event.target.checked })}
                        />
                        <span>{agent.enabled ? t(language, "Active agent", "Aktív agent") : t(language, "Disabled", "Kikapcsolva")}</span>
                      </label>
                      <button className="iconButton small" title={t(language, "Delete agent", "Agent törlése")} onClick={() => removeAgent(agent.id)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="twoColumnSettings">
                      <label>
                        {t(language, "Name", "Név")}
                        <input value={agent.name} onChange={(event) => updateAgent(agent.id, { name: event.target.value, role: event.target.value })} />
                      </label>
                      <label>
                        {t(language, "LLM connection", "LLM kapcsolat")}
                        <select
                          value={agent.providerId}
                          onChange={(event) => updateAgent(agent.id, { providerId: event.target.value })}
                        >
                          {selectableProviders.map((provider) => (
                            <option key={provider.id} value={provider.id}>
                              {provider.label} / {provider.model}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      {t(language, "Model override", "Model override")}
                      <input
                        value={agent.model ?? ""}
                        placeholder={t(language, "Empty means use the connection default model", "Üresen hagyva a kapcsolat alap modellje")}
                        onChange={(event) => updateAgent(agent.id, { model: event.target.value })}
                      />
                    </label>
                    <label>
                      {t(language, "Role prompt", "Szerep prompt")}
                      <textarea
                        value={agent.systemPrompt}
                        rows={4}
                        onChange={(event) => updateAgent(agent.id, { systemPrompt: event.target.value })}
                      />
                    </label>
                  </article>
                ))}
              </div>

              <div className="setupFooter">
                <button className="secondaryButton large" onClick={() => onStep("llms")}>
                  {t(language, "Back", "Vissza")}
                </button>
                <button className="primaryButton large" onClick={() => void finishSetup()}>
                  <Check size={17} />
                  {t(language, "Save and start", "Mentés és indítás")}
                </button>
              </div>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}

function ensureAgentsUseInstalledProviders(config: AppConfig): AppConfig {
  const installed = config.llmProviders.filter((provider) => provider.enabled);
  const nextFallbackProviderId = fallbackProviderId(installed.length > 0 ? installed : config.llmProviders);
  const selectableIds = new Set((installed.length > 0 ? installed : config.llmProviders).map((provider) => provider.id));

  return {
    ...config,
    agentDefinitions: config.agentDefinitions.map((agent) =>
      selectableIds.has(agent.providerId) ? agent : { ...agent, providerId: nextFallbackProviderId }
    )
  };
}

function fallbackProviderId(providers: AppConfig["llmProviders"]): string {
  return (
    providers.find((provider) => provider.enabled)?.id ??
    providers.find((provider) => provider.id === "anthropic")?.id ??
    providers[0]?.id ??
    ""
  );
}

function providerTemplate(kind: "openai" | "anthropic" | "perplexity"): AppConfig["llmProviders"][number] {
  if (kind === "anthropic") {
    return {
      id: "claude",
      label: "Claude",
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      model: "claude-sonnet-4-5",
      apiKeyEnv: "ANTHROPIC_API_KEY",
      temperature: 0.2,
      enabled: false
    };
  }

  if (kind === "perplexity") {
    return {
      id: "perplexity",
      label: "Perplexity",
      provider: "openai_compatible",
      baseUrl: "https://api.perplexity.ai",
      model: "sonar-pro",
      apiKeyEnv: "PERPLEXITY_API_KEY",
      temperature: 0.2,
      enabled: false
    };
  }

  return {
    id: "chatgpt",
    label: "ChatGPT / OpenAI",
    provider: "openai_compatible",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-5.2",
    apiKeyEnv: "OPENAI_API_KEY",
    temperature: 0.2,
    enabled: false
  };
}

function DirectChatPanel({
  config,
  status,
  snapshot,
  draft,
  busy,
  onDraftChange,
  onRefresh,
  onRead,
  onSend,
  onOpenSettings
}: {
  config: AppConfig | null;
  status: AntigravityChatStatus | null;
  snapshot: AntigravityChatSnapshot | null;
  draft: string;
  busy: boolean;
  onDraftChange: (value: string) => void;
  onRefresh: () => Promise<void>;
  onRead: () => Promise<void>;
  onSend: () => Promise<void>;
  onOpenSettings: () => void;
}) {
  const enabled = Boolean(config?.bridge.cdp.enabled);
  const connected = Boolean(status?.connected);
  const language = config?.language ?? "en";
  const latest = snapshot?.messages.at(-1) ?? snapshot?.text ?? "";

  return (
    <section className="directChatPanel">
      <div className="sectionLabel">
        <Send size={16} />
        <span>{t(language, "Direct Chat", "Direkt chat")}</span>
      </div>
      <div className={`chatStatus ${connected ? "connected" : ""}`}>
        <span className={`statusDot ${connected ? "no_concern" : "missing"}`} />
        <div>
          <strong>{connected ? t(language, "Connected", "Kapcsolódva") : enabled ? t(language, "Not connected", "Nincs kapcsolat") : t(language, "Disabled", "Kikapcsolva")}</strong>
          <small>{status?.targetTitle ?? `${config?.bridge.cdp.host ?? "127.0.0.1"}:${config?.bridge.cdp.port ?? 9000}`}</small>
        </div>
      </div>
      <div className="chatActions">
        <button className="secondaryButton compact" onClick={() => void onRefresh()} disabled={busy || !enabled}>
          {busy ? <RefreshCw className="spin" size={14} /> : <Radio size={14} />}
          {t(language, "Test", "Teszt")}
        </button>
        <button className="secondaryButton compact" onClick={() => void onRead()} disabled={busy || !enabled}>
          <Clipboard size={14} />
          {t(language, "Read", "Olvasás")}
        </button>
      </div>
      <textarea
        className="chatDraft"
        value={draft}
        onChange={(event) => onDraftChange(event.target.value)}
        rows={3}
        placeholder={t(language, "Send text directly to Antigravity chat", "Szöveg küldése közvetlenül az Antigravity chatbe")}
        disabled={!enabled}
      />
      <button className="primaryButton" onClick={() => void onSend()} disabled={busy || !enabled || !draft.trim()}>
        <Send size={15} />
        {t(language, "Send text", "Szöveg küldése")}
      </button>
      {latest ? <p className="chatPreview">{latest}</p> : null}
      {!enabled ? (
        <button className="linkButton" onClick={onOpenSettings}>
          {t(language, "Enable Direct Chat in Settings", "Direkt chat bekapcsolása a beállításokban")}
        </button>
      ) : null}
    </section>
  );
}

function SettingsModal({
  config,
  onSave,
  onClose
}: {
  config: AppConfig;
  onSave: (config: AppConfig) => Promise<void>;
  onClose: () => void;
}) {
  async function saveAndClose(nextConfig: AppConfig) {
    await onSave(nextConfig);
    onClose();
  }

  return (
    <div className="modalBackdrop" onMouseDown={onClose}>
      <div className="settingsModal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modalHeader">
          <div>
            <Settings size={18} />
            <strong>Settings</strong>
          </div>
          <button className="iconButton small" onClick={onClose} title="Close settings">
            ×
          </button>
        </div>
        <ConfigPanel config={config} onSave={saveAndClose} />
      </div>
    </div>
  );
}

function ConfigPanel({ config, onSave }: { config: AppConfig; onSave: (config: AppConfig) => Promise<void> }) {
  const [draft, setDraft] = useState<AppConfig>(config);
  const activeProvider = fallbackProviderId(draft.llmProviders);
  const selectedProvider = draft.llmProviders.find((provider) => provider.id === activeProvider) ?? draft.llmProviders[0];

  useEffect(() => {
    setDraft(config);
  }, [config]);

  function updateProvider(providerId: string, patch: Partial<NonNullable<typeof selectedProvider>>) {
    setDraft((current) => ({
      ...current,
      llmProviders: current.llmProviders.map((provider) =>
        provider.id === providerId ? { ...provider, ...patch } : provider
      )
    }));
  }

  function activateProvider(providerId: string) {
    setDraft((current) => ({
      ...current,
      llmProviders: current.llmProviders.map((provider) => ({
        ...provider,
        enabled: provider.id === providerId
      }))
    }));
  }

  async function chooseOutputRoot() {
    const path = await window.council.chooseDirectory();
    if (!path) return;
    setDraft((current) => ({
      ...current,
      bridge: {
        ...current.bridge,
        outputRoots: [path]
      }
    }));
  }

  async function chooseOutbox() {
    const path = await window.council.chooseDirectory();
    if (!path) return;
    setDraft((current) => ({
      ...current,
      bridge: {
        ...current.bridge,
        directiveOutbox: path
      }
    }));
  }

  if (!selectedProvider) {
    return null;
  }

  return (
    <section className="configPanel">
      <div className="sectionLabel">
        <Settings size={16} />
        <span>Settings</span>
      </div>

      <div className="settingGroup">
        <div className="settingGroupTitle">
          <Bot size={15} />
          <span>LLM Provider</span>
        </div>
        <label>
          Active provider
          <select value={activeProvider} onChange={(event) => activateProvider(event.target.value)}>
            {draft.llmProviders.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Model
          <input
            value={selectedProvider.model}
            onChange={(event) => updateProvider(selectedProvider.id, { model: event.target.value })}
          />
        </label>
        <label>
          Base URL
          <input
            value={selectedProvider.baseUrl ?? ""}
            onChange={(event) => updateProvider(selectedProvider.id, { baseUrl: event.target.value })}
            placeholder="https://api.openai.com/v1"
          />
        </label>
        <label>
          <span className="labelWithIcon">
            <KeyRound size={13} />
            API key
          </span>
          <input
            type="password"
            value={selectedProvider.apiKey ?? ""}
            onChange={(event) => updateProvider(selectedProvider.id, { apiKey: event.target.value })}
            placeholder={selectedProvider.apiKeyEnv ? `or ${selectedProvider.apiKeyEnv}` : "not required"}
          />
        </label>
      </div>

      <div className="settingGroup">
        <div className="settingGroupTitle">
          <Link size={15} />
          <span>Antigravity Bridge</span>
        </div>
        <label className="toggleRow">
          <input
            type="checkbox"
            checked={draft.bridge.inboundEnabled}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                bridge: { ...current.bridge, inboundEnabled: event.target.checked }
              }))
            }
          />
          <span>Inbound watcher</span>
        </label>
        <label>
          Output root
          <div className="pathRow">
            <input
              value={draft.bridge.outputRoots[0] ?? ""}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  bridge: { ...current.bridge, outputRoots: event.target.value ? [event.target.value] : [] }
                }))
              }
              placeholder="Antigravity output folder"
            />
            <button className="iconButton small" title="Choose output folder" onClick={chooseOutputRoot}>
              <FolderOpen size={15} />
            </button>
          </div>
        </label>
        <label>
          Outbound
          <select
            value={draft.bridge.outboundAdapter}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                bridge: { ...current.bridge, outboundAdapter: event.target.value as AppConfig["bridge"]["outboundAdapter"] }
              })
              )
            }
          >
            <option value="manual_clipboard">Manual clipboard</option>
            <option value="file_drop">File drop</option>
            <option value="cli_chat">Antigravity CLI</option>
            <option value="direct_chat">Direct Chat (CDP)</option>
          </select>
        </label>
        <label>
          Antigravity command
          <input
            value={draft.bridge.antigravityCommand}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                bridge: { ...current.bridge, antigravityCommand: event.target.value }
              }))
            }
            placeholder="antigravity"
          />
        </label>
        <label>
          Directive outbox
          <div className="pathRow">
            <input
              value={draft.bridge.directiveOutbox}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  bridge: { ...current.bridge, directiveOutbox: event.target.value }
                }))
              }
              placeholder="docs/antigravity-outbox"
            />
            <button className="iconButton small" title="Choose outbox folder" onClick={chooseOutbox}>
              <Database size={15} />
            </button>
          </div>
        </label>
        <label className="toggleRow">
          <input
            type="checkbox"
            checked={draft.bridge.autonomousOutbound}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                bridge: { ...current.bridge, autonomousOutbound: event.target.checked }
              }))
            }
          />
          <span>Allow autonomous CLI handoff</span>
        </label>
      </div>

      <div className="settingGroup">
        <div className="settingGroupTitle">
          <Send size={15} />
          <span>Direct Chat (CDP)</span>
        </div>
        <label className="toggleRow">
          <input
            type="checkbox"
            checked={draft.bridge.cdp.enabled}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                bridge: {
                  ...current.bridge,
                  cdp: { ...current.bridge.cdp, enabled: event.target.checked }
                }
              }))
            }
          />
          <span>Enable direct Antigravity chat control</span>
        </label>
        <div className="twoColumnSettings">
          <label>
            Host
            <input
              value={draft.bridge.cdp.host}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  bridge: {
                    ...current.bridge,
                    cdp: { ...current.bridge.cdp, host: event.target.value }
                  }
                }))
              }
              placeholder="127.0.0.1"
            />
          </label>
          <label>
            Port
            <input
              type="number"
              min={1}
              max={65535}
              value={draft.bridge.cdp.port}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  bridge: {
                    ...current.bridge,
                    cdp: { ...current.bridge.cdp, port: Number(event.target.value) || 9000 }
                  }
                }))
              }
              placeholder="9000"
            />
          </label>
        </div>
        <label>
          Target hint
          <input
            value={draft.bridge.cdp.targetHint}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                bridge: {
                  ...current.bridge,
                  cdp: { ...current.bridge.cdp, targetHint: event.target.value }
                }
              }))
            }
            placeholder="antigravity"
          />
        </label>
        <p className="settingsHint">
          Start Antigravity with a local remote debugging port, then Agents Council can read and write the active chat via CDP.
        </p>
      </div>

      <button className="secondaryButton" onClick={() => void onSave(draft)}>
        <Save size={15} />
        Save Settings
      </button>
      <p className="settingsHint">API keys are stored locally in data/config.json.</p>
    </section>
  );
}

function getPrimaryAction(
  session: CouncilSession | undefined,
  isDemo: boolean,
  hasDraftTarget: boolean,
  directChatEnabled: boolean
): {
  kind: "start" | "live" | "settings" | "round" | "directive" | "handoff" | "none";
  label: string;
  icon: React.ReactNode;
  disabled: boolean;
} {
  if (!session || isDemo) {
    if (directChatEnabled) {
      return { kind: "live", label: "Start Live Audit", icon: <MessageSquare size={17} />, disabled: false };
    }

    if (hasDraftTarget) {
      return { kind: "start", label: "Start File Audit", icon: <Radio size={17} />, disabled: false };
    }

    return { kind: "settings", label: "Enable Direct Chat", icon: <Settings size={17} />, disabled: false };
  }

  if (session.directivePath) {
    return { kind: "handoff", label: "Send to Antigravity", icon: <Send size={17} />, disabled: false };
  }

  if (session.state === "issue_directive") {
    return { kind: "directive", label: "Write Directive", icon: <MessageSquareWarning size={17} />, disabled: false };
  }

  if (session.state === "approved") {
    return { kind: "none", label: "Approved", icon: <Check size={17} />, disabled: true };
  }

  return {
    kind: "round",
    label: session.roundNumber === 0 ? "Run Round 1" : session.roundNumber === 1 ? "Run Round 2" : "Run Next Round",
    icon: session.roundNumber === 0 ? <Play size={17} /> : <ArrowRight size={17} />,
    disabled: false
  };
}
