import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Tray } from "electron";
import type {
  AppConfig,
  CouncilSession,
  CouncilTask,
  RunRoundInput,
  StartAuditInput,
  TaskConversation
} from "../shared/types.js";
import {
  getAntigravityChatStatus,
  readAntigravityChat,
  selectAntigravityChatModel,
  sendAntigravityChatText,
  stopAntigravityChat
} from "./antigravityCdp.js";
import { handoffDirective } from "./antigravityBridge.js";
import { AntigravityWatcher } from "./antigravityWatcher.js";
import { workspaceRoot } from "./paths.js";
import {
  createDefaultTask,
  importTaskImages,
  loadConfig,
  loadSessions,
  loadTaskConversations,
  loadTasks,
  saveConfig,
  saveSessions,
  saveTaskConversations,
  saveTasks
} from "./storage.js";
import { normalizeTasks } from "./taskOrdering.js";
import { createAuditSession, loadArtifactFromPath, runCouncilRound, writeApproval, writeDirective } from "./sessionEngine.js";
import { testLlmProviderConnection } from "./llm.js";
import { fillMissingTaskFields } from "./taskAutofill.js";
import {
  appendAntigravityOutbound,
  appendAntigravityReply,
  compactTaskConversation,
  createTaskConversation,
  latestAntigravityDirective,
  pauseTaskConversation,
  runAutonomousProgressReview,
  runTaskConversationRound,
  stopTaskConversation
} from "./taskConversation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | undefined;
let tray: Tray | undefined;
let config: AppConfig;
let sessions: CouncilSession[] = [];
let tasks: CouncilTask[] = [];
let taskConversations: TaskConversation[] = [];
const watcher = new AntigravityWatcher();

async function bootstrap(): Promise<void> {
  config = await loadConfig();
  sessions = await loadSessions();
  tasks = await loadTasks();
  taskConversations = await loadTaskConversations();
  const icon = createAppIcon();
  if (!icon.isEmpty() && process.platform === "darwin") {
    app.dock?.setIcon(icon);
  }
  createWindow();
  createTray();
  registerIpc();
  await restartWatcher();
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 1080,
    minHeight: 680,
    title: "Agents Council",
    icon: appIconPath(),
    backgroundColor: "#f6f7fb",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 18 },
    webPreferences: {
      preload: path.join(workspaceRoot(), "src/preload/preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (!app.isPackaged) {
    mainWindow.loadURL("http://127.0.0.1:5173");
    if (process.env.COUNCIL_DEBUG === "1") {
      mainWindow.webContents.openDevTools({ mode: "detach" });
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedUrl) => {
    console.error("Renderer failed to load", { errorCode, errorDescription, validatedUrl });
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    console.error("Renderer process gone", details);
  });

  mainWindow.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
  });
}

function appIconPath(): string {
  return path.join(workspaceRoot(), "src/img/icon.png");
}

function createAppIcon() {
  return nativeImage.createFromPath(appIconPath());
}

function createTray(): void {
  const icon = createAppIcon();
  tray = new Tray(icon.resize({ width: 18, height: 18 }));
  tray.setToolTip("Agents Council");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Show Agents Council", click: () => mainWindow?.show() },
      { label: "Hide", click: () => mainWindow?.hide() },
      { type: "separator" },
      { label: "Quit", click: () => app.quit() }
    ])
  );
}

function registerIpc(): void {
  ipcMain.handle("workspace:info", async () => {
    const root = workspaceRoot();
    return {
      root,
      name: path.basename(root)
    };
  });

  ipcMain.handle("config:get", async () => config);
  ipcMain.handle("config:save", async (_event, nextConfig: AppConfig) => {
    config = await saveConfig(nextConfig);
    await restartWatcher();
    return config;
  });

  ipcMain.handle("sessions:list", async () => sessions);

  ipcMain.handle("tasks:list", async () => tasks);

  ipcMain.handle("tasks:create", async () => {
    const provider = defaultTaskProvider();
    const task = {
      ...createDefaultTask(config.language, provider?.id, provider?.model, defaultAntigravityModel()?.label),
      order: nextTaskOrder(tasks)
    };
    tasks = normalizeTasks([task, ...tasks]);
    await saveTasks(tasks);
    return tasks;
  });

  ipcMain.handle("tasks:save", async (_event, task: CouncilTask) => {
    const now = new Date().toISOString();
    const nextTask = { ...task, order: task.order ?? nextTaskOrder(tasks), updatedAt: now };
    tasks = tasks.map((item) => (item.id === task.id ? nextTask : item));
    if (!tasks.some((item) => item.id === task.id)) {
      tasks = [nextTask, ...tasks];
    }
    if (nextTask.status === "in_progress") {
      tasks = tasks.map((item) => (item.id === nextTask.id || item.status !== "in_progress" ? item : { ...item, status: "waiting" }));
    }
    tasks = normalizeTasks(tasks);
    await saveTasks(tasks);
    return tasks;
  });

  ipcMain.handle("tasks:saveOrder", async (_event, nextTasks: CouncilTask[]) => {
    const now = new Date().toISOString();
    const incoming = new Map(nextTasks.map((task) => [task.id, task]));
    tasks = normalizeTasks(
      tasks.map((task) => {
        const nextTask = incoming.get(task.id);
        return nextTask ? { ...task, ...nextTask, updatedAt: now } : task;
      })
    );
    await saveTasks(tasks);
    return tasks;
  });

  ipcMain.handle("tasks:delete", async (_event, taskId: string) => {
    tasks = tasks.filter((task) => task.id !== taskId);
    if (tasks.length === 0) {
      const provider = defaultTaskProvider();
      tasks = [createDefaultTask(config.language, provider?.id, provider?.model, defaultAntigravityModel()?.label)];
    }
    tasks = normalizeTasks(tasks);
    await saveTasks(tasks);
    return tasks;
  });

  ipcMain.handle("tasks:autofill", async (_event, task: CouncilTask) => {
    return fillMissingTaskFields(task, config.language);
  });

  ipcMain.handle("taskConversations:list", async () => taskConversations);

  ipcMain.handle("taskConversations:get", async (_event, taskId: string) => {
    const conversation = ensureTaskConversation(taskId);
    await saveTaskConversations(taskConversations);
    return conversation;
  });

  ipcMain.handle("taskConversations:run", async (_event, task: CouncilTask, prompt: string) => {
    const conversation = ensureTaskConversation(task.id);
    const next = runTaskConversationRound(conversation, task, config.agentDefinitions, prompt, config.language);
    replaceTaskConversation(next);
    await saveTaskConversations(taskConversations);
    return next;
  });

  ipcMain.handle("taskConversations:stop", async (_event, taskId: string) => {
    const next = stopTaskConversation(ensureTaskConversation(taskId), config.language);
    replaceTaskConversation(next);
    await saveTaskConversations(taskConversations);
    return next;
  });

  ipcMain.handle("taskConversations:pause", async (_event, taskId: string) => {
    const next = pauseTaskConversation(ensureTaskConversation(taskId), config.language);
    replaceTaskConversation(next);
    await saveTaskConversations(taskConversations);
    return next;
  });

  ipcMain.handle("taskConversations:sendToAntigravity", async (_event, taskId: string) => {
    const conversation = ensureTaskConversation(taskId);
    const directive = latestAntigravityDirective(conversation);
    const task = tasks.find((item) => item.id === taskId);
    if (directive) {
      if (task?.antigravityModel) {
        try {
          const modelResult = await selectAntigravityChatModel(config.bridge.cdp, task.antigravityModel);
          if (!modelResult.ok) console.warn(modelResult.message);
        } catch (error) {
          console.warn("Could not switch Antigravity model before sending directive", error);
        }
      }
      await sendAntigravityChatText(config.bridge.cdp, withAlwaysAttachedPrompts(directive));
    }
    const snapshot = await readAntigravityChat(config.bridge.cdp);
    const next = appendAntigravitySnapshot(conversation, snapshot);
    replaceTaskConversation(next);
    await saveTaskConversations(taskConversations);
    return next;
  });

  ipcMain.handle("taskConversations:sendRawPromptToAntigravity", async (_event, taskId: string, prompt: string) => {
    const cleanPrompt = prompt.trim();
    const task = tasks.find((item) => item.id === taskId);
    let conversation = ensureTaskConversation(taskId);

    if (cleanPrompt) {
      if (task?.antigravityModel) {
        try {
          const modelResult = await selectAntigravityChatModel(config.bridge.cdp, task.antigravityModel);
          if (!modelResult.ok) console.warn(modelResult.message);
        } catch (error) {
          console.warn("Could not switch Antigravity model before sending raw prompt", error);
        }
      }

      await sendAntigravityChatText(config.bridge.cdp, cleanPrompt);
      conversation = appendAntigravityOutbound(conversation, cleanPrompt);
      replaceTaskConversation(conversation);
    }

    const snapshot = await readAntigravityChat(config.bridge.cdp);
    const next = appendAntigravitySnapshot(conversation, snapshot);
    replaceTaskConversation(next);
    await saveTaskConversations(taskConversations);
    return next;
  });

  ipcMain.handle("taskConversations:readAntigravity", async (_event, taskId: string) => {
    const conversation = ensureTaskConversation(taskId);
    const snapshot = await readAntigravityChat(config.bridge.cdp);
    const next = appendAntigravitySnapshot(conversation, snapshot);
    replaceTaskConversation(next);
    await saveTaskConversations(taskConversations);
    return next;
  });

  ipcMain.handle("taskConversations:reviewAntigravityProgress", async (_event, task: CouncilTask, maxRounds: number) => {
    const next = await runAutonomousProgressReview(
      ensureTaskConversation(task.id),
      task,
      config.agentDefinitions,
      config.llmProviders,
      maxRounds,
      config.language
    );
    replaceTaskConversation(next);
    await saveTaskConversations(taskConversations);
    return next;
  });

  ipcMain.handle("sessions:startAudit", async (_event, input: StartAuditInput) => {
    const loaded = await loadArtifactFromPath(input.targetPath);
    const session = await createAuditSession({ ...loaded, ...input }, config);
    sessions = [session, ...sessions];
    await persist();
    return session;
  });

  ipcMain.handle("sessions:runRound", async (_event, input: RunRoundInput) => {
    const session = findSession(input.sessionId);
    let next = await runCouncilRound(session, config);

    if (next.state === "consensus_pending") {
      next = await writeApproval(next);
    } else if (next.state === "issue_directive") {
      next = await writeDirective(next);
    }

    replaceSession(next);
    await persist();
    return next;
  });

  ipcMain.handle("sessions:finalizeApproval", async (_event, sessionId: string) => {
    const next = await writeApproval(findSession(sessionId));
    replaceSession(next);
    await persist();
    return next;
  });

  ipcMain.handle("sessions:issueDirective", async (_event, sessionId: string) => {
    const next = await writeDirective(findSession(sessionId));
    replaceSession(next);
    await persist();
    return next;
  });

  ipcMain.handle("sessions:handoffDirective", async (_event, sessionId: string) => {
    return handoffDirective(findSession(sessionId), config);
  });

  ipcMain.handle("antigravity:chatStatus", async () => {
    return getAntigravityChatStatus(config.bridge.cdp);
  });

  ipcMain.handle("antigravity:readChat", async () => {
    return readAntigravityChat(config.bridge.cdp);
  });

  ipcMain.handle("antigravity:sendText", async (_event, text: string) => {
    return sendAntigravityChatText(config.bridge.cdp, withAlwaysAttachedPrompts(text));
  });

  ipcMain.handle("antigravity:stopChat", async () => {
    return stopAntigravityChat(config.bridge.cdp);
  });

  ipcMain.handle("llm:testProvider", async (_event, provider: AppConfig["llmProviders"][number]) => {
    return testLlmProviderConnection(provider);
  });

  ipcMain.handle("dialog:chooseImages", async () => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }]
    });
    if (result.canceled) return [];
    return importTaskImages(result.filePaths);
  });

  ipcMain.handle("dialog:chooseDirectory", async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openDirectory", "createDirectory"]
    });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });
}

function appendAntigravitySnapshot(
  conversation: TaskConversation,
  snapshot: Awaited<ReturnType<typeof readAntigravityChat>>
): TaskConversation {
  const content = formatAntigravitySnapshot(snapshot);
  if (!content.trim()) return compactTaskConversation(conversation);
  return appendAntigravityReply(conversation, content, config.language);
}

function formatAntigravitySnapshot(snapshot: Awaited<ReturnType<typeof readAntigravityChat>>): string {
  const rawMessages = snapshot.messages.length > 0 ? snapshot.messages : [snapshot.text];
  const messages = rawMessages
    .map(formatAntigravityMessage)
    .filter(Boolean)
    .filter((message, index, list) => list.indexOf(message) === index)
    .filter((message, _index, list) => !list.some((other) => other !== message && other.length > message.length && other.includes(message)))
    .join("\n\n---\n\n");

  if (!hasMeaningfulAntigravityContent(messages, snapshot.title || snapshot.url || "")) {
    return "";
  }

  return [
    `## Antigravity update`,
    ``,
    `**Source:** ${snapshot.title || snapshot.url || "active Antigravity tab"}`,
    `**Captured:** ${snapshot.capturedAt}`,
    ``,
    messages || "No readable Antigravity response was found yet."
  ].join("\n");
}

function hasMeaningfulAntigravityContent(content: string, sourceTitle: string): boolean {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*]\s+/, "").replace(/[`*_#>]/g, "").trim())
    .filter(Boolean)
    .filter((line) => line !== "---")
    .filter((line) => !isAntigravityChromeLine(line))
    .filter((line) => !/^AI may make mistakes\. Double-check all generated code\.$/i.test(line));

  if (lines.length === 0) return false;
  if (lines.length === 1 && normalizeLooseText(sourceTitle).includes(normalizeLooseText(lines[0] ?? ""))) return false;
  return true;
}

function normalizeLooseText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9áéíóöőúüű]+/gi, "");
}

function formatAntigravityMessage(raw: string): string {
  const lines = cleanAntigravityLines(raw);
  const output: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (/^files modified$/i.test(line)) {
      const { markdown, nextIndex } = parseFilesModifiedBlock(lines, index);
      if (markdown) {
        output.push(markdown);
        index = nextIndex - 1;
        continue;
      }
    }

    output.push(line);
  }

  return collapseAntigravityParagraphs(output).trim();
}

function cleanAntigravityLines(raw: string): string[] {
  return raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !isAntigravityChromeLine(line))
    .filter((line, index, list) => index === 0 || line !== list[index - 1]);
}

function isAntigravityChromeLine(line: string): boolean {
  const normalized = line.trim().toLowerCase();
  const chromeLabels = new Set([
    "chevron_left",
    "chevron_right",
    "content_copy",
    "thumb_up",
    "thumb_down",
    "mic",
    "send",
    "review changes"
  ]);

  return (
    chromeLabels.has(normalized) ||
    /^\d{1,2}:\d{2}$/.test(normalized) ||
    /^\d+\s+files?\s+with\s+changes$/i.test(line) ||
    /^ask anything\b/i.test(line) ||
    /^(gemini|claude|gpt)[\w\s().-]*$/i.test(line)
  );
}

function parseFilesModifiedBlock(lines: string[], startIndex: number): { markdown: string; nextIndex: number } {
  let index = startIndex + 1;
  const declaredCount = /^\d+$/.test(lines[index] ?? "") ? Number(lines[index]) : undefined;
  if (declaredCount !== undefined) index += 1;

  const files: Array<{ name: string; added: string; removed: string }> = [];
  while (index < lines.length) {
    const name = lines[index] ?? "";
    const added = lines[index + 1] ?? "";
    const removed = lines[index + 2] ?? "";
    if (!isLikelyChangedFile(name) || !/^\+\d+$/.test(added) || !/^-\d+$/.test(removed)) break;

    files.push({ name, added, removed });
    index += 3;
    if (declaredCount !== undefined && files.length >= declaredCount) break;
  }

  if (files.length === 0) {
    return { markdown: "", nextIndex: startIndex + 1 };
  }

  return {
    markdown: [
      `### Files modified (${files.length})`,
      ``,
      ...files.map((file) => `- \`${file.name}\` ${file.added} ${file.removed}`)
    ].join("\n"),
    nextIndex: index
  };
}

function isLikelyChangedFile(value: string): boolean {
  return (
    /[./\\]/.test(value) ||
    /\.[a-z0-9]{1,8}$/i.test(value) ||
    /^[A-Z][\w.-]+\.(tsx?|jsx?|php|py|rs|go|java|css|scss|md|json|ya?ml)$/i.test(value)
  );
}

function collapseAntigravityParagraphs(lines: string[]): string {
  const blocks: string[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push(paragraph.join(" "));
      paragraph = [];
    }
  };

  for (const line of lines) {
    if (/^(#{1,6}\s|[-*]\s|>\s|---$)/.test(line)) {
      flushParagraph();
      blocks.push(line);
      continue;
    }
    paragraph.push(line);
  }

  flushParagraph();
  return blocks.join("\n\n");
}

async function restartWatcher(): Promise<void> {
  await watcher.start(config, async (input) => {
    const session = await createAuditSession(input, config);
    sessions = [session, ...sessions];
    await persist();
  });
}

async function persist(): Promise<void> {
  await saveSessions(sessions);
  mainWindow?.webContents.send("sessions:changed", sessions);
}

function findSession(sessionId: string): CouncilSession {
  const session = sessions.find((item) => item.id === sessionId);
  if (!session) {
    throw new Error(`Unknown session: ${sessionId}`);
  }
  return session;
}

function replaceSession(session: CouncilSession): void {
  sessions = sessions.map((item) => (item.id === session.id ? session : item));
}

function ensureTaskConversation(taskId: string): TaskConversation {
  const existing = taskConversations.find((conversation) => conversation.taskId === taskId);
  if (existing) return existing;

  const conversation = createTaskConversation(taskId, config.language);
  taskConversations = [conversation, ...taskConversations];
  return conversation;
}

function replaceTaskConversation(conversation: TaskConversation): void {
  taskConversations = taskConversations.map((item) => (item.id === conversation.id ? conversation : item));
  if (!taskConversations.some((item) => item.id === conversation.id)) {
    taskConversations = [conversation, ...taskConversations];
  }
}

function defaultTaskProvider(): AppConfig["llmProviders"][number] | undefined {
  return config.llmProviders.find((provider) => provider.enabled) ?? config.llmProviders[0];
}

function defaultAntigravityModel(): AppConfig["antigravityModels"][number] | undefined {
  return config.antigravityModels.find((model) => model.enabled) ?? config.antigravityModels[0];
}

function nextTaskOrder(currentTasks: CouncilTask[]): number {
  const orders = currentTasks.map((task) => task.order).filter((order): order is number => typeof order === "number");
  return orders.length > 0 ? Math.min(...orders) - 1 : 0;
}

function withAlwaysAttachedPrompts(text: string): string {
  const baseText = text.trim();
  const attachments = config.quickPrompts
    .filter((prompt) => prompt.attachToEveryChatRequest && prompt.markdown.trim())
    .filter((prompt) => !baseText.includes(prompt.markdown.trim()))
    .map((prompt) => {
      const title = prompt.title.trim() || (config.language === "hu" ? "Csatolt prompt" : "Attached prompt");
      return `### ${title}\n\n${prompt.markdown.trim()}`;
    });

  if (attachments.length === 0) return text;

  const heading = config.language === "hu" ? "Mindig csatolt promptok" : "Always-attached prompts";
  const attachmentBlock = `## ${heading}\n\n${attachments.join("\n\n")}`;
  return baseText ? `${baseText}\n\n---\n\n${attachmentBlock}` : attachmentBlock;
}

app.whenReady().then(() => {
  bootstrap().catch((error) => {
    dialog.showErrorBox("Agents Council failed to start", error instanceof Error ? error.message : String(error));
    app.quit();
  });
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("before-quit", () => {
  void watcher.stop();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
