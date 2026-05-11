import path from "node:path";
import { app } from "electron";

export function workspaceRoot(): string {
  return app.isPackaged ? path.dirname(process.execPath) : process.cwd();
}

export function dataPath(...parts: string[]): string {
  return path.join(workspaceRoot(), "data", ...parts);
}

export function docsPath(...parts: string[]): string {
  return path.join(workspaceRoot(), "docs", ...parts);
}
