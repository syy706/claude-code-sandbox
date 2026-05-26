import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { createRoutes } from "../../src/gateway/routes.js";
import { SessionStore } from "../../src/session/store.js";

const mockContainerManager = {
  create: vi.fn().mockResolvedValue("container-id-123"),
  start: vi.fn().mockResolvedValue(undefined),
  destroy: vi.fn().mockResolvedValue(undefined),
  getStatus: vi.fn().mockResolvedValue("running"),
};

const mockConfigManager = {
  setClaudeMd: vi.fn().mockResolvedValue(undefined),
  getVolumeMount: vi.fn().mockReturnValue({ Type: "bind", Source: "/tmp", Target: "/home" }),
  cleanup: vi.fn().mockResolvedValue(undefined),
};

function createTestApp() {
  const app = express();
  app.use(express.json());
  const store = new SessionStore();
  const routes = createRoutes(store, mockContainerManager as any, mockConfigManager as any);
  app.use("/api", routes);
  return { app, store };
}

describe("REST API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST /api/sessions creates a new session", async () => {
    const { app } = createTestApp();
    const res = await request(app).post("/api/sessions").send();
    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe("creating");
  });

  it("GET /api/sessions/:id returns session", async () => {
    const { app, store } = createTestApp();
    const session = store.create();
    store.update(session.id, { status: "running", containerId: "abc" });

    const res = await request(app).get(`/api/sessions/${session.id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(session.id);
    expect(res.body.status).toBe("running");
  });

  it("GET /api/sessions/:id returns 404 for missing session", async () => {
    const { app } = createTestApp();
    const res = await request(app).get("/api/sessions/nonexistent");
    expect(res.status).toBe(404);
  });

  it("DELETE /api/sessions/:id destroys session", async () => {
    const { app, store } = createTestApp();
    const session = store.create();
    store.update(session.id, { status: "running", containerId: "abc" });

    const res = await request(app).delete(`/api/sessions/${session.id}`);
    expect(res.status).toBe(200);
    expect(mockContainerManager.destroy).toHaveBeenCalledWith("abc");
    expect(store.get(session.id)).toBeUndefined();
  });

  it("POST /api/sessions/:id/config updates CLAUDE.md", async () => {
    const { app, store } = createTestApp();
    const session = store.create();

    const res = await request(app)
      .post(`/api/sessions/${session.id}/config`)
      .send({ claudeMd: "# Rules" });

    expect(res.status).toBe(200);
    expect(mockConfigManager.setClaudeMd).toHaveBeenCalledWith(session.id, "# Rules");
  });

  it("GET /api/sessions/:id/history returns conversation", async () => {
    const { app, store } = createTestApp();
    const session = store.create();
    store.addMessage(session.id, { role: "user", content: "hi", timestamp: new Date() });

    const res = await request(app).get(`/api/sessions/${session.id}/history`);
    expect(res.status).toBe(200);
    expect(res.body.messages).toHaveLength(1);
  });
});
