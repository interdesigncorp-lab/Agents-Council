import crypto from "node:crypto";
import type {
  AgentDefinition,
  AppLanguage,
  CouncilTask,
  TaskConversation,
  TaskConversationMessage
} from "../shared/types.js";

export function createTaskConversation(taskId: string, language: AppLanguage = "en"): TaskConversation {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    taskId,
    status: "idle",
    messages: [
      createMessage(taskId, "system", "Agents Council", copy(language).conversationCreated)
    ],
    createdAt: now,
    updatedAt: now
  };
}

export function runTaskConversationRound(
  conversation: TaskConversation,
  task: CouncilTask,
  agents: AgentDefinition[],
  prompt: string,
  language: AppLanguage = "en"
): TaskConversation {
  const text = copy(language);
  if (conversation.status === "stopped") {
    return appendMessages(conversation, [
      createMessage(task.id, "system", "Agents Council", text.stoppedCannotRun)
    ]);
  }

  const enabledAgents = agents.filter((agent) => agent.enabled);
  const messages: TaskConversationMessage[] = [];

  if (prompt.trim()) {
    messages.push(createMessage(task.id, "human", "Human", prompt.trim()));
  }

  messages.push(
    createMessage(
      task.id,
      "pm",
      "Project Manager",
      text.pmStart(task.title)
    )
  );

  const directive = buildAntigravityDirective(task, enabledAgents, language, prompt);
  messages.push(
    createMessage(task.id, "antigravity_out", "To Antigravity", directive)
  );

  return appendMessages({ ...conversation, status: "running" }, messages);
}

export function stopTaskConversation(conversation: TaskConversation, language: AppLanguage = "en"): TaskConversation {
  return appendMessages({ ...conversation, status: "stopped" }, [
    createMessage(conversation.taskId, "system", "Agents Council", copy(language).conversationStopped)
  ]);
}

export function pauseTaskConversation(conversation: TaskConversation, language: AppLanguage = "en"): TaskConversation {
  return appendMessages({ ...conversation, status: "paused" }, [
    createMessage(conversation.taskId, "system", "Agents Council", copy(language).automationPaused)
  ]);
}

export function appendAntigravityReply(conversation: TaskConversation, reply: string, language: AppLanguage = "en"): TaskConversation {
  const compactedConversation = compactTaskConversation(conversation);
  const content = (reply || copy(language).emptyAntigravityReply).trim();
  const latestAntigravityIndex = findLatestAntigravityMessageIndex(compactedConversation);
  const latestAntigravityMessage = latestAntigravityIndex >= 0 ? compactedConversation.messages[latestAntigravityIndex] : undefined;

  if (latestAntigravityMessage && isSameAntigravitySnapshot(latestAntigravityMessage.content, content)) {
    return compactedConversation;
  }

  if (latestAntigravityIndex === compactedConversation.messages.length - 1 && latestAntigravityMessage) {
    const messages = compactedConversation.messages.map((message, index) =>
      index === latestAntigravityIndex
        ? {
            ...message,
            content
          }
        : message
    );

    return {
      ...compactedConversation,
      status: "running",
      messages,
      updatedAt: new Date().toISOString()
    };
  }

  return appendMessages({ ...compactedConversation, status: "running" }, [
    createMessage(compactedConversation.taskId, "antigravity_in", "Antigravity", content)
  ]);
}

export function compactTaskConversation(conversation: TaskConversation): TaskConversation {
  const conversationWithoutHumanLoop = { ...conversation } as TaskConversation & { humanInLoop?: unknown };
  delete conversationWithoutHumanLoop.humanInLoop;
  const messages: TaskConversationMessage[] = [];

  for (const message of conversationWithoutHumanLoop.messages) {
    if (message.label === "Human-in-loop") continue;
    const previous = messages[messages.length - 1];
    if (
      message.actor === "antigravity_in" &&
      previous?.actor === "antigravity_in" &&
      isSameAntigravitySnapshot(previous.content, message.content)
    ) {
      continue;
    }

    messages.push(message);
  }

  return messages.length === conversationWithoutHumanLoop.messages.length ? conversationWithoutHumanLoop : { ...conversationWithoutHumanLoop, messages };
}

export function latestAntigravityDirective(conversation: TaskConversation): string | undefined {
  return [...conversation.messages].reverse().find((message) => message.actor === "antigravity_out")?.content;
}

export function appendAntigravityOutbound(conversation: TaskConversation, prompt: string): TaskConversation {
  const content = prompt.trim();
  if (!content) return conversation;

  return appendMessages({ ...conversation, status: "running" }, [
    createMessage(conversation.taskId, "antigravity_out", "To Antigravity", content)
  ]);
}

export function runAutonomousProgressReview(
  conversation: TaskConversation,
  task: CouncilTask,
  agents: AgentDefinition[],
  maxRounds: number,
  language: AppLanguage = "en"
): TaskConversation {
  const text = copy(language);
  const enabledAgents = agents.filter((agent) => agent.enabled);
  const latestReply = latestAntigravityReply(conversation);
  const completed = latestReply ? looksComplete(latestReply) : false;
  const sentRounds = conversation.messages.filter((message) => message.actor === "antigravity_out").length;
  const roundLimit = Math.min(50, Math.max(1, Math.round(maxRounds || 10)));
  const messages: TaskConversationMessage[] = [
    createMessage(task.id, "pm", "Project Manager", text.reviewAntigravityReply(sentRounds, roundLimit))
  ];

  if (!latestReply) {
    messages.push(createMessage(task.id, "system", "Agents Council", text.noAntigravityReply));
    return appendMessages({ ...conversation, status: "running" }, messages);
  }

  for (const agent of enabledAgents) {
    const marker = completed ? "no_concern" : agent.isDevilAdvocate ? "question" : "concern";
    messages.push(
      createMessage(
        task.id,
        "agent",
        agent.name,
        progressAgentResponse(agent, task, completed, language),
        agent.id,
        marker
      )
    );
  }

  if (completed) {
    messages.push(
      createMessage(task.id, "pm", "Project Manager", text.autonomousDone),
      createMessage(task.id, "system", "Agents Council", text.taskCompleted)
    );
    return appendMessages({ ...conversation, status: "done" }, messages);
  }

  if (sentRounds >= roundLimit) {
    messages.push(createMessage(task.id, "system", "Agents Council", text.maxRoundsReached(roundLimit)));
    return appendMessages({ ...conversation, status: "paused" }, messages);
  }

  const directive = buildAntigravityDirective(task, enabledAgents, language, text.followUpPrompt(latestReply));
  messages.push(
    createMessage(task.id, "pm", "Project Manager", text.followUpReady),
    createMessage(task.id, "antigravity_out", "To Antigravity", directive)
  );

  return appendMessages({ ...conversation, status: "running" }, messages);
}

export function latestAntigravityReply(conversation: TaskConversation): string | undefined {
  return [...conversation.messages].reverse().find((message) => message.actor === "antigravity_in")?.content;
}

function appendMessages(conversation: TaskConversation, messages: TaskConversationMessage[]): TaskConversation {
  return {
    ...conversation,
    messages: [...conversation.messages, ...messages],
    updatedAt: new Date().toISOString()
  };
}

function findLatestAntigravityMessageIndex(conversation: TaskConversation): number {
  for (let index = conversation.messages.length - 1; index >= 0; index -= 1) {
    if (conversation.messages[index]?.actor === "antigravity_in") return index;
  }

  return -1;
}

function isSameAntigravitySnapshot(left: string, right: string): boolean {
  return normalizeAntigravitySnapshot(left) === normalizeAntigravitySnapshot(right);
}

function normalizeAntigravitySnapshot(content: string): string {
  return content
    .replace(/^#{1,3}\s*Antigravity (?:update|current chat)\s*$/gim, "")
    .replace(/^\*\*Source:\*\* .*$/gim, "")
    .replace(/^\*\*Captured:\*\* .*$/gim, "")
    .replace(/^Source:\s.*$/gim, "")
    .replace(/^Captured:\s.*$/gim, "")
    .replace(/^AI may make mistakes\. Double-check all generated code\.$/gim, "")
    .replace(/^---$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function createMessage(
  taskId: string,
  actor: TaskConversationMessage["actor"],
  label: string,
  content: string,
  agentId?: string,
  statusMarker?: TaskConversationMessage["statusMarker"]
): TaskConversationMessage {
  return {
    id: crypto.randomUUID(),
    taskId,
    actor,
    label,
    content,
    ...(agentId ? { agentId } : {}),
    ...(statusMarker ? { statusMarker } : {}),
    createdAt: new Date().toISOString()
  };
}

function progressAgentResponse(agent: AgentDefinition, task: CouncilTask, completed: boolean, language: AppLanguage): string {
  if (completed) {
    if (language === "hu") {
      return `A(z) "${task.title}" feladat Antigravity válasza alapján lezárhatónak tűnik: van kész állapot és ellenőrzési jel. Nincs további blokkoló észrevételem.\n\n🟢 NO CONCERN — Készre tehető`;
    }

    return `Based on Antigravity's response, "${task.title}" appears complete: there is a done state and verification signal. I have no further blocking feedback.\n\n🟢 NO CONCERN — Ready to mark done`;
  }

  if (agent.isDevilAdvocate) {
    if (language === "hu") {
      return `Még nem látok elég erős kész-jelzést a(z) "${task.title}" feladathoz. Kérjünk konkrétabb bizonyítékot: mi változott, milyen teszt futott, és maradt-e kockázat.\n\n🟡 QUESTION — Van elég bizonyíték a lezáráshoz?`;
    }

    return `I do not see a strong enough completion signal for "${task.title}" yet. Ask for clearer evidence: what changed, what test ran, and whether risk remains.\n\n🟡 QUESTION — Is there enough evidence to close?`;
  }

  if (language === "hu") {
    return `A válasz alapján még kell egy célzott follow-up Antigravity felé. Kérjünk konkrét lezárási bizonyítékot és hiányzó részleteket.\n\n🔴 CONCERN — Következő direktíva szükséges`;
  }

  return `The response still needs a targeted follow-up to Antigravity. Ask for concrete closure evidence and missing details.\n\n🔴 CONCERN — Next directive required`;
}

function agentResponse(agent: AgentDefinition, task: CouncilTask, language: AppLanguage): string {
  if (agent.isDevilAdvocate) {
    if (language === "hu") {
      return `Lehetséges gyenge pont: a(z) "${task.title}" feladatnál explicit acceptance criteria és visszamérhető kész állapot kell. Ha ezek hiányoznak, Antigravity könnyen túl általános választ ad.\n\n🟡 QUESTION — A feladat elég mérhető Antigravity számára?`;
    }

    return `Potential weakness: "${task.title}" needs explicit acceptance criteria and a measurable done state. Without those, Antigravity may answer too generally.\n\n🟡 QUESTION — Is the task measurable enough for Antigravity?`;
  }

  if (language === "hu") {
    return `Átnéztem a feladatot a saját szerepem szerint. A következő lépéshez Antigravitynek konkrét, ellenőrizhető utasítást kell kapnia, és a válaszban bizonyítékot kell kérnünk.\n\n🟢 NO CONCERN — Mehet a közös direktíva előkészítése`;
  }

  return `I reviewed the task from my role. For the next step, Antigravity needs a concrete, verifiable instruction, and the response should include evidence.\n\n🟢 NO CONCERN — Ready to prepare the shared directive`;
}

function looksComplete(reply: string): boolean {
  const normalized = reply.toLowerCase();
  const blocker = /(cannot|can't|nem tud|nem siker|failed|hiba|error|blocked|blokkol|várakoz|question|kérdés)/i.test(reply);
  if (blocker) return false;

  const completion = /(done|completed|finished|implemented|fixed|ready|kész|elkészült|megcsinált|javítva|lezárható|összefoglalás|summary)/i.test(
    normalized
  );
  const evidence = /(test|tests|tested|verified|verification|ellenőrz|teszt|files modified|fájl|changed|módosított|diff|build|typecheck)/i.test(
    normalized
  );
  return completion && evidence;
}

function buildAntigravityDirective(task: CouncilTask, agents: AgentDefinition[], language: AppLanguage, runPrompt = ""): string {
  const chatRequest = runPrompt.trim();
  if (language === "hu") {
    return `# Antigravity direktíva

Feladat: ${task.title}

${chatRequest ? `## Aktuális chat kérés\n\n${chatRequest}\n\n` : ""}

## Leírás

${task.markdown || "Nem lett feladatleírás megadva."}

## Acceptance criteria

${task.acceptanceCriteria || "- Töltsd ki a hiányzó acceptance criteria pontokat implementáció előtt."}

## Definition of done

${task.definitionOfDone || "- Foglald össze a változtatásokat, teszteket és fennmaradó kockázatokat."}

## Antigravity modell

${task.antigravityModel ? `- ${task.antigravityModel}` : "- A feladatnál nincs külön Antigravity modell kiválasztva."}

## Résztvevő Agents Council agentek

${agents.map((agent) => `- ${agent.name}: ${agent.role}`).join("\n") || "- Nincs bekapcsolt agent."}

## Elvárt válasz

1. Írd le pontosan, mit változtattál.
2. Adj tesztbizonyítékot, vagy magyarázd el, miért nem volt tesztelhető.
3. Sorold fel a fennmaradó kockázatokat vagy nyitott kérdéseket.
`;
  }

  return `# Antigravity directive

Task: ${task.title}

${chatRequest ? `## Current chat request\n\n${chatRequest}\n\n` : ""}

## Description

${task.markdown || "No task description was provided."}

## Acceptance criteria

${task.acceptanceCriteria || "- Fill missing acceptance criteria before implementation."}

## Definition of done

${task.definitionOfDone || "- Summarize changes, tests, and remaining risks."}

## Antigravity model

${task.antigravityModel ? `- ${task.antigravityModel}` : "- No task-specific Antigravity model selected."}

## Agents Council agents involved

${agents.map((agent) => `- ${agent.name}: ${agent.role}`).join("\n") || "- No enabled agents configured."}

## Required response

1. Describe exactly what you changed.
2. Include test evidence or explain why testing was not possible.
3. List any remaining risk or open question.
`;
}

function copy(language: AppLanguage) {
  if (language === "hu") {
    return {
      conversationCreated: "Feladat chat létrehozva. Írj egy indító üzenetet, vagy indítsd a munkát.",
      stoppedCannotRun: "A folyamat le van állítva. Indításhoz hozz létre új futást vagy kapcsold vissza.",
      pmStart: (title: string) =>
        `Elindítom a feladat feldolgozását: "${title}". A feladatot először egyből beküldöm Antigravitynek, a részletes ellenőrzést a válasza alapján kezdjük.`,
      directiveReady:
        "Az Agents Council összerakta a következő Antigravity utasítást. A direktíva küldhető Antigravitynek.",
      conversationStopped: "Folyamat leállítva. A beszélgetés mentve marad, később visszatölthető.",
      automationPaused: "Automata futtatás szüneteltetve. A task státusza nem változott, később innen folytatható.",
      emptyAntigravityReply: "Antigravity válasz még nem olvasható.",
      reviewAntigravityReply: (round: number, maxRounds: number) =>
        `Antigravity válaszát elemzem. Autonóm kör: ${round}/${maxRounds}.`,
      noAntigravityReply: "Még nincs értékelhető Antigravity válasz, folytatom a figyelést.",
      autonomousDone: "Minden aktív agent lezárhatónak látja a feladatot. Készre állítom.",
      taskCompleted: "Autonóm döntés: a feladat kész.",
      maxRoundsReached: (maxRounds: number) =>
        `Elértük az autonóm körlimitet (${maxRounds}). A futás szünetel, hogy ne alakuljon ki végtelen loop.`,
      followUpReady: "A tanács következő javítási/ellenőrzési direktívát készített Antigravitynek.",
      followUpPrompt: (reply: string) =>
        `Antigravity legutóbbi válasza alapján folytasd. Ha a feladat kész, adj rövid, ellenőrizhető lezárást tesztbizonyítékkal. Ha nem kész, javítsd a hiányokat.\n\nLegutóbbi Antigravity válasz:\n\n${reply}`
    };
  }

  return {
    conversationCreated: "Task chat created. Send a starter message or run the work.",
    stoppedCannotRun: "The process is stopped. Create a new run or enable it again to continue.",
    pmStart: (title: string) =>
      `Starting work on "${title}". Sending the task directly to Antigravity first, we will start the detailed review based on its response.`,
    directiveReady: "Agents Council prepared the following Antigravity instruction. The directive is ready to send to Antigravity.",
    conversationStopped: "Process stopped. The conversation remains saved and can be loaded later.",
    automationPaused: "Autonomous automation paused. The task status was not changed and can continue later.",
    emptyAntigravityReply: "Antigravity reply is not readable yet.",
    reviewAntigravityReply: (round: number, maxRounds: number) =>
      `Reviewing Antigravity's response. Autonomous round: ${round}/${maxRounds}.`,
    noAntigravityReply: "No useful Antigravity response is readable yet, continuing to watch.",
    autonomousDone: "Every active agent is comfortable closing the task. Marking it done.",
    taskCompleted: "Autonomous decision: the task is done.",
    maxRoundsReached: (maxRounds: number) =>
      `The autonomous round limit (${maxRounds}) was reached. The run is paused to avoid an infinite loop.`,
    followUpReady: "The council prepared the next correction/verification directive for Antigravity.",
    followUpPrompt: (reply: string) =>
      `Continue based on Antigravity's latest response. If the task is complete, provide a short verifiable closure with test evidence. If it is not complete, fix the missing parts.\n\nLatest Antigravity response:\n\n${reply}`
  };
}
