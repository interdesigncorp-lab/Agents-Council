import path from "node:path";
import chokidar, { type FSWatcher } from "chokidar";
import type { AppConfig, StartAuditInput } from "../shared/types.js";
import { loadArtifactFromPath } from "./sessionEngine.js";

export class AntigravityWatcher {
  private watcher: FSWatcher | undefined;
  private timers = new Map<string, NodeJS.Timeout>();

  async start(config: AppConfig, onArtifact: (input: StartAuditInput) => Promise<void>): Promise<void> {
    await this.stop();

    if (!config.bridge.inboundEnabled || config.bridge.outputRoots.length === 0) {
      return;
    }

    this.watcher = chokidar.watch(config.bridge.outputRoots, {
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: config.bridge.quietPeriodMs,
        pollInterval: 250
      }
    });

    const schedule = (targetPath: string) => {
      const existing = this.timers.get(targetPath);
      if (existing) clearTimeout(existing);

      const timer = setTimeout(async () => {
        this.timers.delete(targetPath);
        const artifact = await loadArtifactFromPath(targetPath);
        await onArtifact({
          targetPath,
          title: artifact.title ?? path.basename(targetPath),
          ...(artifact.summary ? { summary: artifact.summary } : {}),
          ...(artifact.log ? { log: artifact.log } : {}),
          ...(artifact.diff ? { diff: artifact.diff } : {})
        });
      }, config.bridge.quietPeriodMs);

      this.timers.set(targetPath, timer);
    };

    this.watcher.on("add", schedule);
    this.watcher.on("change", schedule);
  }

  async stop(): Promise<void> {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();

    if (this.watcher) {
      await this.watcher.close();
      this.watcher = undefined;
    }
  }
}
