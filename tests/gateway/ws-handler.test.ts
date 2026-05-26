import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "events";
import { WsHandler } from "../../src/gateway/ws-handler.js";
import { SessionStore } from "../../src/session/store.js";

class MockWebSocket extends EventEmitter {
  send = vi.fn();
  close = vi.fn();
  readyState = 1; // OPEN
}

const mockContainerManager = {
  create: vi.fn().mockResolvedValue("container-123"),
  start: vi.fn().mockResolvedValue(undefined),
  destroy: vi.fn().mockResolvedValue(undefined),
  getContainer: vi.fn().mockReturnValue({
    attach: vi.fn().mockResolvedValue(new EventEmitter()),
  }),
};

const mockConfigManager = {
  setClaudeMd: vi.fn().mockResolvedValue(undefined),
  getVolumeMount: vi.fn().mockReturnValue({ Type: "bind", Source: "/tmp", Target: "/home" }),
  cleanup: vi.fn().mockResolvedValue(undefined),
};

describe("WsHandler", () => {
  let handler: WsHandler;
  let store: SessionStore;

  beforeEach(() => {
    vi.clearAllMocks();
    store = new SessionStore();
    handler = new WsHandler(store, mockContainerManager as any, mockConfigManager as any);
  });

  it("handles connection and sends session info", async () => {
    const session = store.create();
    store.update(session.id, { status: "running", containerId: "abc" });

    const ws = new MockWebSocket();
    await handler.handleConnection(ws as any, session.id);

    expect(ws.send).toHaveBeenCalled();
    const sent = JSON.parse(ws.send.mock.calls[0][0]);
    expect(sent.type).toBe("session_info");
    expect(sent.sessionId).toBe(session.id);
  });

  it("returns error for non-existent session", async () => {
    const ws = new MockWebSocket();
    await handler.handleConnection(ws as any, "nonexistent");

    expect(ws.send).toHaveBeenCalled();
    const sent = JSON.parse(ws.send.mock.calls[0][0]);
    expect(sent.type).toBe("error");
    expect(sent.message).toContain("not found");
  });

  it("handles message and stores in history", async () => {
    const session = store.create();
    store.update(session.id, { status: "running", containerId: "abc" });

    const ws = new MockWebSocket();
    await handler.handleConnection(ws as any, session.id);

    ws.emit("message", JSON.stringify({ type: "message", content: "hello" }));

    await new Promise((r) => setTimeout(r, 10));

    const updated = store.get(session.id);
    expect(updated!.conversationHistory).toHaveLength(1);
    expect(updated!.conversationHistory[0].role).toBe("user");
    expect(updated!.conversationHistory[0].content).toBe("hello");
  });

  it("rejects invalid WebSocket messages", async () => {
    const session = store.create();
    store.update(session.id, { status: "running", containerId: "abc" });

    const ws = new MockWebSocket();
    await handler.handleConnection(ws as any, session.id);

    ws.emit("message", "not json");

    await new Promise((r) => setTimeout(r, 10));

    const sent = ws.send.mock.calls.find((c: any) => {
      const parsed = JSON.parse(c[0]);
      return parsed.type === "error";
    });
    expect(sent).toBeDefined();
  });
});
