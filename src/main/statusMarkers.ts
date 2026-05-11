import type { AgentStatus } from "../shared/types.js";

const MARKERS: Array<{ prefix: string; status: AgentStatus }> = [
  { prefix: "🔴 CONCERN —", status: "concern" },
  { prefix: "🟡 QUESTION —", status: "question" },
  { prefix: "🟢 NO CONCERN —", status: "no_concern" }
];

export function parseStatusMarker(content: string): { status: AgentStatus; reason?: string } {
  const lines = content.trimEnd().split(/\r?\n/);
  const lastLine = lines.at(-1)?.trim();

  if (!lastLine) {
    return { status: "missing" };
  }

  for (const marker of MARKERS) {
    if (lastLine.startsWith(marker.prefix)) {
      const reason = lastLine.slice(marker.prefix.length).trim();
      return reason ? { status: marker.status, reason } : { status: marker.status };
    }
  }

  return { status: "missing" };
}

export function isConsensusSignal(message: string): boolean {
  const trimmed = message.trimEnd();
  const lines = trimmed.split(/\r?\n/);
  return lines.length >= 2 && lines.at(-1) === ".";
}

export function statusGlyph(status: AgentStatus): string {
  if (status === "concern") return "🔴";
  if (status === "question") return "🟡";
  if (status === "no_concern") return "🟢";
  return "⚪";
}
