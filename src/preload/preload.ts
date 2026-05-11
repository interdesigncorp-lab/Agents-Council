import { contextBridge, ipcRenderer } from "electron";
import type { AppConfig, CouncilSession, CouncilTask, IpcApi, RunRoundInput, StartAuditInput, WorkspaceInfo } from "../shared/types.js";

const api: IpcApi = {
  getWorkspaceInfo: () => ipcRenderer.invoke("workspace:info") as Promise<WorkspaceInfo>,
  getConfig: () => ipcRenderer.invoke("config:get") as Promise<AppConfig>,
  saveConfig: (config) => ipcRenderer.invoke("config:save", config) as Promise<AppConfig>,
  listSessions: () => ipcRenderer.invoke("sessions:list") as Promise<CouncilSession[]>,
  listTasks: () => ipcRenderer.invoke("tasks:list"),
  saveTask: (task: CouncilTask) => ipcRenderer.invoke("tasks:save", task),
  saveTaskOrder: (tasks: CouncilTask[]) => ipcRenderer.invoke("tasks:saveOrder", tasks),
  createTask: () => ipcRenderer.invoke("tasks:create"),
  deleteTask: (taskId: string) => ipcRenderer.invoke("tasks:delete", taskId),
  autofillTask: (task: CouncilTask) => ipcRenderer.invoke("tasks:autofill", task),
  chooseImages: () => ipcRenderer.invoke("dialog:chooseImages"),
  listTaskConversations: () => ipcRenderer.invoke("taskConversations:list"),
  getTaskConversation: (taskId: string) => ipcRenderer.invoke("taskConversations:get", taskId),
  runTaskConversation: (task: CouncilTask, prompt: string) => ipcRenderer.invoke("taskConversations:run", task, prompt),
  stopTaskConversation: (taskId: string) => ipcRenderer.invoke("taskConversations:stop", taskId),
  pauseTaskConversation: (taskId: string) => ipcRenderer.invoke("taskConversations:pause", taskId),
  sendConversationToAntigravity: (taskId: string) => ipcRenderer.invoke("taskConversations:sendToAntigravity", taskId),
  sendRawPromptToAntigravity: (taskId: string, prompt: string) =>
    ipcRenderer.invoke("taskConversations:sendRawPromptToAntigravity", taskId, prompt),
  readAntigravityIntoConversation: (taskId: string) => ipcRenderer.invoke("taskConversations:readAntigravity", taskId),
  reviewAntigravityProgress: (task: CouncilTask, maxRounds: number) =>
    ipcRenderer.invoke("taskConversations:reviewAntigravityProgress", task, maxRounds),
  startAudit: (input: StartAuditInput) => ipcRenderer.invoke("sessions:startAudit", input) as Promise<CouncilSession>,
  runRound: (input: RunRoundInput) => ipcRenderer.invoke("sessions:runRound", input) as Promise<CouncilSession>,
  finalizeApproval: (sessionId: string) => ipcRenderer.invoke("sessions:finalizeApproval", sessionId) as Promise<CouncilSession>,
  issueDirective: (sessionId: string) => ipcRenderer.invoke("sessions:issueDirective", sessionId) as Promise<CouncilSession>,
  handoffDirective: (sessionId: string) => ipcRenderer.invoke("sessions:handoffDirective", sessionId) as Promise<{ ok: boolean; message: string }>,
  getAntigravityChatStatus: () => ipcRenderer.invoke("antigravity:chatStatus"),
  readAntigravityChat: () => ipcRenderer.invoke("antigravity:readChat"),
  sendAntigravityChatText: (text: string) => ipcRenderer.invoke("antigravity:sendText", text),
  stopAntigravityChat: () => ipcRenderer.invoke("antigravity:stopChat"),
  testLlmProvider: (provider) => ipcRenderer.invoke("llm:testProvider", provider),
  chooseDirectory: () => ipcRenderer.invoke("dialog:chooseDirectory") as Promise<string | null>,
  onSessionsChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, sessions: CouncilSession[]) => callback(sessions);
    ipcRenderer.on("sessions:changed", listener);
    return () => ipcRenderer.off("sessions:changed", listener);
  }
};

contextBridge.exposeInMainWorld("council", api);
