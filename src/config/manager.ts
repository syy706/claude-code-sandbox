import { mkdir, writeFile, rm } from "fs/promises";
import { join } from "path";

export class ConfigManager {
  private baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
  }

  async setClaudeMd(sessionId: string, content: string): Promise<void> {
    const dir = this.getSessionDir(sessionId);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "CLAUDE.md"), content);
  }

  getVolumeMount(sessionId: string): { Type: string; Source: string; Target: string } {
    return {
      Type: "bind",
      Source: this.getSessionDir(sessionId),
      Target: "/home/sandbox/workspace/.claude",
    };
  }

  async cleanup(sessionId: string): Promise<void> {
    await rm(this.getSessionDir(sessionId), { recursive: true, force: true });
  }

  private getSessionDir(sessionId: string): string {
    return join(this.baseDir, sessionId);
  }
}
