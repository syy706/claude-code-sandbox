import { describe, it, expect, vi, beforeEach } from "vitest";
import { ContainerManager } from "../../src/container/manager.js";

const mockContainer = {
  id: "container-abc123",
  start: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn().mockResolvedValue(undefined),
  remove: vi.fn().mockResolvedValue(undefined),
  inspect: vi.fn().mockResolvedValue({ State: { Running: true } }),
  exec: vi.fn().mockResolvedValue({
    start: vi.fn().mockResolvedValue({
      output: { on: vi.fn() },
    }),
  }),
  attach: vi.fn().mockResolvedValue({
    on: vi.fn(),
    destroy: vi.fn(),
  }),
};

const mockDocker = {
  createContainer: vi.fn().mockResolvedValue(mockContainer),
  getContainer: vi.fn().mockReturnValue(mockContainer),
  getImage: vi.fn().mockReturnValue({
    inspect: vi.fn().mockResolvedValue({}),
  }),
  buildImage: vi.fn().mockResolvedValue({
    on: vi.fn((event: string, cb: Function) => {
      if (event === "end") cb();
    }),
  }),
};

vi.mock("dockerode", () => {
  return {
    default: vi.fn().mockImplementation(function () { return mockDocker; }),
  };
});

describe("ContainerManager", () => {
  let manager: ContainerManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new ContainerManager({
      image: "claude-code-sandbox:latest",
      cpuLimit: 1,
      memoryLimit: "512m",
      networkEnabled: false,
    });
  });

  it("creates a container with correct config", async () => {
    const containerId = await manager.create("session-1", "ANTHROPIC_API_KEY=test-key");
    expect(mockDocker.createContainer).toHaveBeenCalled();
    expect(containerId).toBe("container-abc123");
    const callArg = mockDocker.createContainer.mock.calls[0][0];
    expect(callArg.Image).toBe("claude-code-sandbox:latest");
    expect(callArg.HostConfig.Memory).toBe(512 * 1024 * 1024);
    expect(callArg.HostConfig.NetworkMode).toBe("none");
  });

  it("starts a container", async () => {
    await manager.create("session-1", "KEY=val");
    await manager.start("container-abc123");
    expect(mockContainer.start).toHaveBeenCalled();
  });

  it("stops and removes a container", async () => {
    await manager.destroy("container-abc123");
    expect(mockContainer.stop).toHaveBeenCalled();
    expect(mockContainer.remove).toHaveBeenCalled();
  });

  it("gets container status", async () => {
    const status = await manager.getStatus("container-abc123");
    expect(status).toBe("running");
  });
});
