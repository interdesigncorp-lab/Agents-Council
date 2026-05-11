import type {
  AntigravityCdpConfig,
  AntigravityChatSnapshot,
  AntigravityChatStatus
} from "../shared/types.js";

export interface CdpTarget {
  id: string;
  type: string;
  title: string;
  url: string;
  webSocketDebuggerUrl?: string;
}

interface CdpCommandResponse<T> {
  id: number;
  result?: T;
  error?: {
    code?: number;
    message: string;
    data?: string;
  };
}

interface RuntimeEvaluateResponse {
  result: {
    type: string;
    value?: unknown;
    description?: string;
  };
  exceptionDetails?: {
    text?: string;
    exception?: {
      description?: string;
      value?: unknown;
    };
  };
}

type PendingCommand = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

export function buildCdpJsonUrl(config: Pick<AntigravityCdpConfig, "host" | "port">): string {
  return `http://${config.host}:${config.port}/json`;
}

export function selectBestCdpTarget(targets: CdpTarget[], hint = ""): CdpTarget | undefined {
  const normalizedHint = hint.trim().toLowerCase();
  return targets
    .filter((target) => Boolean(target.webSocketDebuggerUrl))
    .map((target) => ({ target, score: scoreTarget(target, normalizedHint) }))
    .sort((left, right) => right.score - left.score)[0]?.target;
}

export async function getAntigravityChatStatus(config: AntigravityCdpConfig): Promise<AntigravityChatStatus> {
  if (!config.enabled) {
    return {
      enabled: false,
      connected: false,
      message: "Direct Chat is disabled in Settings."
    };
  }

  try {
    const targets = await discoverCdpTargets(config);
    const target = selectBestCdpTarget(targets, config.targetHint);
    if (!target) {
      return {
        enabled: true,
        connected: false,
        message: `CDP is reachable, but no Antigravity chat target was found on ${config.host}:${config.port}.`
      };
    }

    return {
      enabled: true,
      connected: true,
      message: "Antigravity chat target found.",
      targetId: target.id,
      targetTitle: target.title,
      targetUrl: target.url
    };
  } catch (error) {
    return {
      enabled: true,
      connected: false,
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function readAntigravityChat(config: AntigravityCdpConfig): Promise<AntigravityChatSnapshot> {
  const connection = await connectToAntigravityTarget(config);
  try {
    return await connection.evaluate<AntigravityChatSnapshot>(CHAT_SNAPSHOT_EXPRESSION);
  } finally {
    connection.close();
  }
}

export async function sendAntigravityChatText(
  config: AntigravityCdpConfig,
  text: string
): Promise<{ ok: boolean; message: string }> {
  if (!text.trim()) {
    return { ok: false, message: "No text was provided for Antigravity chat." };
  }

  const connection = await connectToAntigravityTarget(config);
  try {
    const focusResult = await connection.evaluate<{ ok: boolean; message: string; selector?: string }>(
      FOCUS_CHAT_EDITOR_EXPRESSION
    );
    if (!focusResult.ok) {
      return focusResult;
    }

    await connection.send("Input.insertText", { text });
    await sleep(180);
    await connection.evaluate(REFRESH_CHAT_EDITOR_STATE_EXPRESSION);

    await dispatchMetaEnter(connection);
    await sleep(160);
    await dispatchCtrlEnter(connection);
    await sleep(160);

    const clickResult = await connection.evaluate<{ ok: boolean; message: string; method?: string; x?: number; y?: number }>(
      CLICK_SEND_BUTTON_EXPRESSION,
      true
    );
    if (clickResult.ok && typeof clickResult.x === "number" && typeof clickResult.y === "number") {
      await clickAt(connection, clickResult.x, clickResult.y);
      await sleep(260);
      return { ok: true, message: `Text sent to Antigravity chat via ${clickResult.method ?? "submit"}.` };
    }

    await dispatchEnter(connection);
    return { ok: false, message: `${clickResult.message} Keyboard submit was attempted, but no send confirmation was available.` };
  } finally {
    connection.close();
  }
}

export async function stopAntigravityChat(config: AntigravityCdpConfig): Promise<{ ok: boolean; message: string }> {
  const connection = await connectToAntigravityTarget(config);
  try {
    const stopResult = await connection.evaluate<{ ok: boolean; message: string; x?: number; y?: number }>(
      STOP_CHAT_BUTTON_EXPRESSION,
      true
    );

    if (stopResult.ok && typeof stopResult.x === "number" && typeof stopResult.y === "number") {
      await clickAt(connection, stopResult.x, stopResult.y);
      await sleep(120);
      return { ok: true, message: stopResult.message };
    }

    await dispatchEscape(connection);
    return {
      ok: false,
      message: `${stopResult.message} Escape was sent as a fallback.`
    };
  } finally {
    connection.close();
  }
}

export async function selectAntigravityChatModel(
  config: AntigravityCdpConfig,
  modelLabel: string
): Promise<{ ok: boolean; message: string }> {
  if (!modelLabel.trim()) {
    return { ok: false, message: "No Antigravity model label was provided." };
  }

  const connection = await connectToAntigravityTarget(config);
  try {
    const menuResult = await connection.evaluate<{ ok: boolean; message: string; alreadySelected?: boolean; x?: number; y?: number }>(
      modelMenuButtonExpression(modelLabel),
      true
    );
    if (menuResult.alreadySelected) {
      return { ok: true, message: `Antigravity already uses ${modelLabel}.` };
    }
    if (!menuResult.ok || typeof menuResult.x !== "number" || typeof menuResult.y !== "number") {
      return { ok: false, message: menuResult.message };
    }

    await clickAt(connection, menuResult.x, menuResult.y);
    await sleep(180);

    const optionResult = await connection.evaluate<{ ok: boolean; message: string; x?: number; y?: number }>(
      modelOptionExpression(modelLabel),
      true
    );
    if (!optionResult.ok || typeof optionResult.x !== "number" || typeof optionResult.y !== "number") {
      return { ok: false, message: optionResult.message };
    }

    await clickAt(connection, optionResult.x, optionResult.y);
    await sleep(180);
    return { ok: true, message: `Antigravity model selected: ${modelLabel}.` };
  } finally {
    connection.close();
  }
}

async function discoverCdpTargets(config: AntigravityCdpConfig): Promise<CdpTarget[]> {
  const response = await fetch(buildCdpJsonUrl(config));
  if (!response.ok) {
    throw new Error(`CDP endpoint returned ${response.status} ${response.statusText}.`);
  }

  const payload = (await response.json()) as unknown;
  if (!Array.isArray(payload)) {
    throw new Error("CDP endpoint did not return a target list.");
  }

  return payload.filter(isCdpTarget);
}

async function connectToAntigravityTarget(config: AntigravityCdpConfig): Promise<CdpConnection> {
  if (!config.enabled) {
    throw new Error("Direct Chat is disabled in Settings.");
  }

  const targets = await discoverCdpTargets(config);
  const target = selectBestCdpTarget(targets, config.targetHint);
  if (!target?.webSocketDebuggerUrl) {
    throw new Error(`No Antigravity chat target found on ${config.host}:${config.port}.`);
  }

  const connection = new CdpConnection(target.webSocketDebuggerUrl);
  await connection.open();
  return connection;
}

function scoreTarget(target: CdpTarget, hint: string): number {
  const haystack = `${target.title} ${target.url} ${target.type}`.toLowerCase();
  let score = 0;

  if (target.type === "page" || target.type === "webview") score += 10;
  if (haystack.includes("antigravity")) score += 40;
  if (haystack.includes("chat")) score += 35;
  if (haystack.includes("cascade")) score += 35;
  if (hint && haystack.includes(hint)) score += 100;

  return score;
}

function isCdpTarget(value: unknown): value is CdpTarget {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CdpTarget>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.type === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.url === "string"
  );
}

async function dispatchEnter(connection: CdpConnection): Promise<void> {
  await dispatchEnterWithModifiers(connection, 0);
}

async function dispatchMetaEnter(connection: CdpConnection): Promise<void> {
  await dispatchEnterWithModifiers(connection, 4);
}

async function dispatchCtrlEnter(connection: CdpConnection): Promise<void> {
  await dispatchEnterWithModifiers(connection, 2);
}

async function dispatchEscape(connection: CdpConnection): Promise<void> {
  const params = {
    windowsVirtualKeyCode: 27,
    nativeVirtualKeyCode: 27,
    code: "Escape",
    key: "Escape",
    text: "",
    unmodifiedText: "",
    modifiers: 0
  };
  await connection.send("Input.dispatchKeyEvent", { ...params, type: "rawKeyDown" });
  await connection.send("Input.dispatchKeyEvent", { ...params, type: "keyUp" });
}

async function dispatchEnterWithModifiers(connection: CdpConnection, modifiers: number): Promise<void> {
  const params = {
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
    code: "Enter",
    key: "Enter",
    text: modifiers === 0 ? "\r" : "",
    unmodifiedText: modifiers === 0 ? "\r" : "",
    modifiers
  };
  await connection.send("Input.dispatchKeyEvent", { ...params, type: "rawKeyDown" });
  await connection.send("Input.dispatchKeyEvent", { ...params, type: "keyUp", text: "", unmodifiedText: "" });
}

async function clickAt(connection: CdpConnection, x: number, y: number): Promise<void> {
  await connection.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await connection.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await connection.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

class CdpConnection {
  private socket: WebSocket | undefined;
  private nextId = 1;
  private pending = new Map<number, PendingCommand>();

  constructor(private readonly url: string) {}

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const WebSocketCtor = globalThis.WebSocket;
      if (!WebSocketCtor) {
        reject(new Error("This Electron runtime does not expose WebSocket in the main process."));
        return;
      }

      const socket = new WebSocketCtor(this.url);
      const timeout = setTimeout(() => {
        reject(new Error("Timed out while connecting to Antigravity CDP websocket."));
        socket.close();
      }, 5000);

      socket.addEventListener("open", () => {
        clearTimeout(timeout);
        this.socket = socket;
        resolve();
      });
      socket.addEventListener("message", (event) => this.handleMessage(event.data));
      socket.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("Failed to connect to Antigravity CDP websocket."));
      });
      socket.addEventListener("close", () => {
        for (const pending of this.pending.values()) {
          pending.reject(new Error("Antigravity CDP websocket closed before the command completed."));
        }
        this.pending.clear();
      });
    });
  }

  send<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("Antigravity CDP websocket is not connected."));
    }

    const id = this.nextId;
    this.nextId += 1;

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.socket?.send(JSON.stringify({ id, method, params }));
    }) as Promise<T>;
  }

  async evaluate<T>(expression: string, awaitPromise = false): Promise<T> {
    const result = await this.send<RuntimeEvaluateResponse>("Runtime.evaluate", {
      expression,
      awaitPromise,
      returnByValue: true
    });

    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text ??
          "Antigravity page evaluation failed."
      );
    }

    return result.result.value as T;
  }

  close(): void {
    this.socket?.close();
    this.socket = undefined;
  }

  private handleMessage(data: unknown): void {
    const text = typeof data === "string" ? data : undefined;
    if (!text) return;

    const message = JSON.parse(text) as Partial<CdpCommandResponse<unknown>>;
    if (typeof message.id !== "number") return;

    const pending = this.pending.get(message.id);
    if (!pending) return;

    this.pending.delete(message.id);
    if (message.error) {
      pending.reject(new Error(message.error.data ?? message.error.message));
      return;
    }

    pending.resolve(message.result);
  }
}

const CHAT_SNAPSHOT_EXPRESSION = String.raw`
(() => {
  const rootSelectors = ["#conversation", "#chat", "#cascade", "[role='main']", "main", "body"];
  const roots = rootSelectors.map((selector) => document.querySelector(selector)).filter(Boolean);
  const root = roots[0] || document.body;
  const text = ((root.innerText || root.textContent || "") + "").trim();
  const candidates = Array.from(
    root.querySelectorAll("[data-message-author-role], [data-testid*='message'], article, [role='listitem'], .message")
  );
  const messages = candidates
    .map((node) => ((node.innerText || node.textContent || "") + "").trim())
    .filter((item) => item.length > 0)
    .filter((item, index, list) => list.indexOf(item) === index)
    .slice(-40);

  return {
    ok: true,
    title: document.title || "",
    url: location.href,
    text,
    messages: messages.length > 0 ? messages : text.split("\n").map((line) => line.trim()).filter(Boolean).slice(-80),
    capturedAt: new Date().toISOString()
  };
})()
`;

const FOCUS_CHAT_EDITOR_EXPRESSION = String.raw`
(() => {
  const selectors = [
    "#conversation [contenteditable='true']",
    "#chat [contenteditable='true']",
    "#cascade [contenteditable='true']",
    "[data-lexical-editor='true']",
    "[contenteditable='true']",
    "textarea",
    "input[type='text']",
    "[role='textbox']"
  ];
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const editor = selectors
    .flatMap((selector) => Array.from(document.querySelectorAll(selector)).map((element) => ({ selector, element })))
    .filter(({ element }) => isVisible(element))
    .at(-1);

  if (!editor) {
    return { ok: false, message: "Could not find an editable Antigravity chat input." };
  }

  const element = editor.element;
  element.focus();
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
    element.value = "";
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  } else {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand("delete", false);
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  }

  return { ok: true, message: "Chat editor focused.", selector: editor.selector };
})()
`;

const REFRESH_CHAT_EDITOR_STATE_EXPRESSION = String.raw`
(() => {
  const element = document.activeElement;
  if (!element) return { ok: false, message: "No active Antigravity editor after text insertion." };

  element.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText" }));
  element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  element.focus();

  return { ok: true, message: "Editor input events refreshed." };
})()
`;

const CLICK_SEND_BUTTON_EXPRESSION = String.raw`
(async () => {
  await new Promise((resolve) => setTimeout(resolve, 220));
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const labels = ["send", "submit", "send message", "küld", "küldés", "arrow", "run", "go", "start", "indítás"];
  const editor = document.activeElement;
  const editorRect = editor?.getBoundingClientRect?.();
  const editorContainer = editor?.closest?.("form, [role='main'], main, [data-testid], [class*='chat'], [class*='composer']") || document.body;
  const localButtons = Array.from(editorContainer.querySelectorAll("button, [role='button'], input[type='submit']"));
  const globalButtons = Array.from(document.querySelectorAll("button, [role='button'], input[type='submit']"));
  const buttons = Array.from(new Set([...localButtons, ...globalButtons]))
    .filter((button) => isVisible(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true")
    .map((button) => {
      const rect = button.getBoundingClientRect();
      const label = [
        button.innerText,
        button.textContent,
        button.getAttribute("aria-label"),
        button.getAttribute("title"),
        button.getAttribute("data-testid"),
        button.getAttribute("data-test-id"),
        button.getAttribute("type"),
        button.className
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      let score = labels.some((item) => label.includes(item)) ? 100 : 0;
      if (label.includes("stop") || label.includes("cancel") || label.includes("settings")) score -= 200;
      if (button.closest("form")) score += 24;
      if (editorContainer.contains(button)) score += 28;
      if (editorRect) {
        const verticalDistance = Math.abs(rect.top - editorRect.top);
        const horizontalDistance = Math.abs(rect.left - editorRect.right);
        if (rect.left >= editorRect.left - 20) score += Math.max(0, 80 - verticalDistance / 4);
        score += Math.max(0, 40 - horizontalDistance / 10);
      }
      return { button, score, label };
    })
    .sort((left, right) => right.score - left.score);

  const sendButton = buttons[0]?.score > 0 ? buttons[0].button : undefined;

  if (!sendButton) {
    return { ok: false, message: "No visible Antigravity send/run button was found." };
  }

  sendButton.scrollIntoView({ block: "center", inline: "center" });
  const rect = sendButton.getBoundingClientRect();

  return {
    ok: true,
    message: "Send button found.",
    method: "button",
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
})()
`;

const STOP_CHAT_BUTTON_EXPRESSION = String.raw`
(async () => {
  await new Promise((resolve) => setTimeout(resolve, 120));
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const stopWords = ["stop", "cancel", "abort", "interrupt", "megszak", "leáll", "állj", "stop generating", "cancel generation"];
  const buttons = Array.from(document.querySelectorAll("button, [role='button']"))
    .filter((button) => isVisible(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true")
    .map((button) => {
      const rect = button.getBoundingClientRect();
      const label = [
        button.innerText,
        button.textContent,
        button.getAttribute("aria-label"),
        button.getAttribute("title"),
        button.getAttribute("data-testid"),
        button.getAttribute("data-test-id"),
        button.className
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      let score = stopWords.some((word) => label.includes(word)) ? 120 : 0;
      if (label.includes("settings") || label.includes("send") || label.includes("küld")) score -= 200;
      score += Math.max(0, 35 - Math.abs(window.innerHeight - rect.bottom) / 20);
      return { button, score };
    })
    .sort((left, right) => right.score - left.score);

  const stopButton = buttons[0]?.score > 0 ? buttons[0].button : undefined;
  if (!stopButton) {
    return { ok: false, message: "No visible Antigravity stop/cancel button was found." };
  }

  stopButton.scrollIntoView({ block: "center", inline: "center" });
  const rect = stopButton.getBoundingClientRect();
  return {
    ok: true,
    message: "Antigravity stop button clicked.",
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
})()
`;

function modelMenuButtonExpression(modelLabel: string): string {
  const label = JSON.stringify(modelLabel);
  return String.raw`
(async () => {
  const wanted = ${label};
  const normalize = (value) => (value || "")
    .toString()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\u2010-\u2015]/g, "-")
    .trim();
  const wantedText = normalize(wanted);
  const knownModelWords = ["gemini", "claude", "gpt", "opus", "sonnet", "flash", "thinking", "high", "low", "medium", "model"];
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const textOf = (element) => [
    element.innerText,
    element.textContent,
    element.getAttribute?.("aria-label"),
    element.getAttribute?.("title"),
    element.getAttribute?.("data-testid"),
    element.getAttribute?.("data-test-id"),
    element.className
  ].filter(Boolean).join(" ");
  const candidates = Array.from(document.querySelectorAll("button, [role='button'], [role='combobox'], [aria-haspopup='listbox'], [aria-haspopup='menu']"))
    .filter((element) => isVisible(element))
    .map((element) => {
      const rect = element.getBoundingClientRect();
      const text = normalize(textOf(element));
      const containsWanted = text.includes(wantedText);
      let score = containsWanted ? 300 : 0;
      if (knownModelWords.some((word) => text.includes(word))) score += 120;
      if (element.getAttribute?.("aria-haspopup")) score += 60;
      if (element.getAttribute?.("role") === "combobox") score += 80;
      score += Math.max(0, 60 - Math.abs(window.innerHeight - rect.bottom) / 12);
      score += Math.max(0, 40 - rect.left / 30);
      return { element, rect, text, score, containsWanted };
    })
    .filter((candidate) => candidate.score > 0)
    .sort((left, right) => right.score - left.score);
  const selected = candidates.find((candidate) => candidate.containsWanted);
  if (selected) {
    return { ok: true, alreadySelected: true, message: "Requested Antigravity model already appears selected." };
  }
  const button = candidates[0];
  if (!button) {
    return { ok: false, message: "Could not find the Antigravity model dropdown." };
  }
  button.element.scrollIntoView({ block: "center", inline: "center" });
  const rect = button.element.getBoundingClientRect();
  return {
    ok: true,
    message: "Antigravity model dropdown found.",
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
})()
`;
}

function modelOptionExpression(modelLabel: string): string {
  const label = JSON.stringify(modelLabel);
  return String.raw`
(async () => {
  await new Promise((resolve) => setTimeout(resolve, 140));
  const wanted = ${label};
  const normalize = (value) => (value || "")
    .toString()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\u2010-\u2015]/g, "-")
    .trim();
  const wantedText = normalize(wanted);
  const compact = (value) => normalize(value).replace(/[^a-z0-9]+/g, "");
  const wantedCompact = compact(wanted);
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const textOf = (element) => [
    element.innerText,
    element.textContent,
    element.getAttribute?.("aria-label"),
    element.getAttribute?.("title"),
    element.getAttribute?.("data-testid"),
    element.getAttribute?.("data-test-id")
  ].filter(Boolean).join(" ");
  const options = Array.from(document.querySelectorAll("[role='option'], [role='menuitem'], button, li, div"))
    .filter((element) => isVisible(element))
    .map((element) => {
      const text = normalize(textOf(element));
      const textCompact = compact(text);
      const rect = element.getBoundingClientRect();
      const exact = text.includes(wantedText) || textCompact.includes(wantedCompact);
      let score = exact ? 300 : 0;
      for (const part of wantedText.split(" ").filter(Boolean)) {
        if (text.includes(part)) score += 20;
      }
      return { element, rect, text, score };
    })
    .filter((candidate) => candidate.score >= 180)
    .sort((left, right) => right.score - left.score);
  const option = options[0];
  if (!option) {
    return { ok: false, message: "Could not find Antigravity model option: " + wanted + "." };
  }
  option.element.scrollIntoView({ block: "center", inline: "center" });
  const rect = option.element.getBoundingClientRect();
  return {
    ok: true,
    message: "Antigravity model option found: " + wanted + ".",
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
})()
`;
}
