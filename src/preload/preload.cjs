const { contextBridge, ipcRenderer } = require("electron");

const api = {
  getWorkspaceInfo: () => ipcRenderer.invoke("workspace:info"),
  getConfig: () => ipcRenderer.invoke("config:get"),
  saveConfig: (config) => ipcRenderer.invoke("config:save", config),
  listSessions: () => ipcRenderer.invoke("sessions:list"),
  listTasks: () => ipcRenderer.invoke("tasks:list"),
  saveTask: (task) => ipcRenderer.invoke("tasks:save", task),
  saveTaskOrder: (tasks) => ipcRenderer.invoke("tasks:saveOrder", tasks),
  createTask: () => ipcRenderer.invoke("tasks:create"),
  deleteTask: (taskId) => ipcRenderer.invoke("tasks:delete", taskId),
  autofillTask: (task) => ipcRenderer.invoke("tasks:autofill", task),
  chooseImages: () => ipcRenderer.invoke("dialog:chooseImages"),
  listTaskConversations: () => ipcRenderer.invoke("taskConversations:list"),
  getTaskConversation: (taskId) => ipcRenderer.invoke("taskConversations:get", taskId),
  runTaskConversation: (task, prompt) => ipcRenderer.invoke("taskConversations:run", task, prompt),
  stopTaskConversation: (taskId) => ipcRenderer.invoke("taskConversations:stop", taskId),
  pauseTaskConversation: (taskId) => ipcRenderer.invoke("taskConversations:pause", taskId),
  sendConversationToAntigravity: (taskId) => ipcRenderer.invoke("taskConversations:sendToAntigravity", taskId),
  sendRawPromptToAntigravity: (taskId, prompt) => ipcRenderer.invoke("taskConversations:sendRawPromptToAntigravity", taskId, prompt),
  readAntigravityIntoConversation: (taskId) => ipcRenderer.invoke("taskConversations:readAntigravity", taskId),
  reviewAntigravityProgress: (task, maxRounds) => ipcRenderer.invoke("taskConversations:reviewAntigravityProgress", task, maxRounds),
  startAudit: (input) => ipcRenderer.invoke("sessions:startAudit", input),
  runRound: (input) => ipcRenderer.invoke("sessions:runRound", input),
  finalizeApproval: (sessionId) => ipcRenderer.invoke("sessions:finalizeApproval", sessionId),
  issueDirective: (sessionId) => ipcRenderer.invoke("sessions:issueDirective", sessionId),
  handoffDirective: (sessionId) => ipcRenderer.invoke("sessions:handoffDirective", sessionId),
  getAntigravityChatStatus: () => ipcRenderer.invoke("antigravity:chatStatus"),
  readAntigravityChat: () => ipcRenderer.invoke("antigravity:readChat"),
  sendAntigravityChatText: (text) => ipcRenderer.invoke("antigravity:sendText", text),
  stopAntigravityChat: () => ipcRenderer.invoke("antigravity:stopChat"),
  testLlmProvider: (provider) => ipcRenderer.invoke("llm:testProvider", provider),
  chooseDirectory: () => ipcRenderer.invoke("dialog:chooseDirectory"),
  onSessionsChanged: (callback) => {
    const listener = (_event, sessions) => callback(sessions);
    ipcRenderer.on("sessions:changed", listener);
    return () => ipcRenderer.off("sessions:changed", listener);
  }
};

contextBridge.exposeInMainWorld("council", api);
