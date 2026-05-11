import fs from "node:fs/promises";
import path from "node:path";
import { clipboard } from "electron";
import { spawn } from "node:child_process";
import type { AppConfig, CouncilSession } from "../shared/types.js";
import { sendAntigravityChatText } from "./antigravityCdp.js";
import { workspaceRoot } from "./paths.js";

export async function handoffDirective(session: CouncilSession, config: AppConfig): Promise<{ ok: boolean; message: string }> {
  if (!session.directivePath) {
    return { ok: false, message: "No directive exists for this session." };
  }

  const directive = await fs.readFile(session.directivePath, "utf8");

  if (config.bridge.outboundAdapter === "direct_chat") {
    const prompt = `Agents Council issued a correction directive for audit target ${session.auditTarget ?? "unknown"}.\n\n${directive}`;
    return sendAntigravityChatText(config.bridge.cdp, prompt);
  }

  if (config.bridge.outboundAdapter === "file_drop") {
    const outbox = path.resolve(workspaceRoot(), config.bridge.directiveOutbox);
    await fs.mkdir(outbox, { recursive: true });
    const target = path.join(outbox, `${session.slug}.md`);
    await fs.writeFile(target, directive, "utf8");
    await fs.writeFile(
      path.join(outbox, `${session.slug}.json`),
      `${JSON.stringify(
        {
          schema: "council.antigravity_handoff.v1",
          mode: session.mode,
          sessionSlug: session.slug,
          auditTarget: session.auditTarget,
          kind: "directive",
          artifactPath: session.directivePath,
          createdAt: new Date().toISOString()
        },
        null,
        2
      )}\n`,
      "utf8"
    );
    return { ok: true, message: `Directive written to ${target}` };
  }

  if (config.bridge.outboundAdapter === "cli_chat" && config.bridge.autonomousOutbound) {
    const prompt = `Agents Council issued a correction directive for audit target ${session.auditTarget ?? "unknown"}.\n\n${directive}`;
    const result = await runAntigravityCli(config.bridge.antigravityCommand, prompt);
    return result;
  }

  clipboard.writeText(directive);
  return { ok: true, message: "Directive copied to clipboard for manual Antigravity handoff." };
}

function runAntigravityCli(command: string, prompt: string): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, ["chat", "--mode", "agent", "--reuse-window", prompt], {
      cwd: workspaceRoot(),
      stdio: "ignore",
      detached: true
    });

    child.on("error", (error) => {
      resolve({ ok: false, message: `Antigravity CLI failed: ${error.message}` });
    });

    child.on("spawn", () => {
      child.unref();
      resolve({ ok: true, message: "Directive sent to Antigravity CLI." });
    });
  });
}
