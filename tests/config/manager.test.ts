import { describe, it, expect, vi, beforeEach } from "vitest";
import { ConfigManager } from "../../src/config/manager.js";
import * as fs from "fs/promises";

vi.mock("fs/promises");

describe("ConfigManager", () => {
  let configManager: ConfigManager;

  beforeEach(() => {
    vi.clearAllMocks();
    configManager = new ConfigManager("/tmp/sandbox-configs");
  });

  it("writes CLAUDE.md to session config directory", async () => {
    vi.mocked(fs.mkdir).mockResolvedValue(undefined);
    vi.mocked(fs.writeFile).mockResolvedValue(undefined);

    await configManager.setClaudeMd("session-1", "# Project Rules\nBe helpful.");

    expect(fs.mkdir).toHaveBeenCalledWith("/tmp/sandbox-configs/session-1", { recursive: true });
    expect(fs.writeFile).toHaveBeenCalledWith(
      "/tmp/sandbox-configs/session-1/CLAUDE.md",
      "# Project Rules\nBe helpful."
    );
  });

  it("returns config volume mount spec", () => {
    const mount = configManager.getVolumeMount("session-1");
    expect(mount).toEqual({
      Type: "bind",
      Source: "/tmp/sandbox-configs/session-1",
      Target: "/home/sandbox/workspace/.claude",
    });
  });

  it("cleans up session config directory", async () => {
    vi.mocked(fs.rm).mockResolvedValue(undefined);

    await configManager.cleanup("session-1");

    expect(fs.rm).toHaveBeenCalledWith("/tmp/sandbox-configs/session-1", {
      recursive: true,
      force: true,
    });
  });
});
