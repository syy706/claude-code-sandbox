import { describe, it, expect, beforeEach } from "vitest";
import { SessionStore } from "../../src/session/store.js";

describe("SessionStore", () => {
  let store: SessionStore;

  beforeEach(() => {
    store = new SessionStore();
  });

  it("creates a session with generated id", () => {
    const session = store.create();
    expect(session.id).toBeDefined();
    expect(session.status).toBe("creating");
    expect(session.containerId).toBeNull();
    expect(session.conversationHistory).toEqual([]);
  });

  it("retrieves a session by id", () => {
    const created = store.create();
    const retrieved = store.get(created.id);
    expect(retrieved).toEqual(created);
  });

  it("returns undefined for non-existent session", () => {
    expect(store.get("nonexistent")).toBeUndefined();
  });

  it("updates session fields", () => {
    const session = store.create();
    store.update(session.id, { status: "running", containerId: "abc123" });
    const updated = store.get(session.id);
    expect(updated!.status).toBe("running");
    expect(updated!.containerId).toBe("abc123");
  });

  it("adds messages to conversation history", () => {
    const session = store.create();
    store.addMessage(session.id, { role: "user", content: "hello", timestamp: new Date() });
    store.addMessage(session.id, { role: "assistant", content: "hi", timestamp: new Date() });
    const updated = store.get(session.id);
    expect(updated!.conversationHistory).toHaveLength(2);
    expect(updated!.conversationHistory[0].role).toBe("user");
  });

  it("deletes a session", () => {
    const session = store.create();
    store.delete(session.id);
    expect(store.get(session.id)).toBeUndefined();
  });

  it("lists all sessions", () => {
    store.create();
    store.create();
    expect(store.list()).toHaveLength(2);
  });
});
