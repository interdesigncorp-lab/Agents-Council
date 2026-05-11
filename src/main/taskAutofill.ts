import type { AppLanguage, CouncilTask } from "../shared/types.js";

export function fillMissingTaskFields(task: CouncilTask, language: AppLanguage = "en"): CouncilTask {
  const title = task.title.trim() || "Untitled task";
  const markdown = task.markdown.trim();
  const now = new Date().toISOString();

  return {
    ...task,
    title,
    markdown: markdown || defaultMarkdown(title, language),
    acceptanceCriteria: task.acceptanceCriteria.trim() || defaultAcceptanceCriteria(title, language),
    definitionOfDone: task.definitionOfDone.trim() || defaultDefinitionOfDone(title, language),
    updatedAt: now
  };
}

function defaultMarkdown(title: string, language: AppLanguage): string {
  if (language === "hu") {
    return `## Kontextus\n\n${title}\n\n## Megjegyzések\n\n`;
  }

  return `## Context\n\n${title}\n\n## Notes\n\n`;
}

function defaultAcceptanceCriteria(title: string, language: AppLanguage): string {
  if (language === "hu") {
    return [
      `- A(z) "${title}" kért eredménye egyértelmű és ellenőrizhető.`,
      "- A releváns Antigravity kontextus, képernyőkép vagy jegyzet csatolva vagy linkelve van.",
      "- Az Agents Council el tudja dönteni, hogy a munka jóváhagyható-e vagy direktívát igényel."
    ].join("\n");
  }

  return [
    `- The requested outcome for "${title}" is clear and testable.`,
    "- The relevant Antigravity context, screenshots, or notes are attached or linked.",
    "- Agents Council can decide whether the work is approved or needs a directive."
  ].join("\n");
}

function defaultDefinitionOfDone(title: string, language: AppLanguage): string {
  if (language === "hu") {
    return [
      `- A(z) "${title}" feladatot a bekapcsolt agentek átnézték.`,
      "- Minden blokkoló észrevétel konkrét, végrehajtható direktívává alakult.",
      "- Ha nincs nyitott észrevétel, a feladat készre állítható, és a jóváhagyási artifact megmarad."
    ].join("\n");
  }

  return [
    `- "${title}" has been reviewed by the enabled agents.`,
    "- Any blocking concerns are converted into an actionable directive.",
    "- If no concerns remain, the task is marked done and the approval artifact is preserved."
  ].join("\n");
}
