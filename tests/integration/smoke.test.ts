import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import { createServer, type Server } from "http";
import { WebSocket, WebSocketServer } from "ws";
import request from "supertest";
import { SessionStore } from "../../src/session/store.js";
import { createRoutes } from "../../src/gateway/routes.js";
import { WsHandler } from "../../src/gateway/ws-handler.js";

const mockContainerManager = {
  create: vi.fn().mockResolvedValue("c-123"),
  start: vi.fn().mockResolvedValue(undefined),
  destroy: vi.fn().mockResolvedValue(undefined),
  getStatus: vi.fn().mockResolvedValue("running"),
  getContainer: vi.fn(),
};

const mockConfigManager = {
  setClaudeMd: vi.fn().mockResolvedValue(undefined),
  getVolumeMount: vi.fn(),
  cleanup: vi.fn().mockResolvedValue(undefined),
};

describe("Integration Smoke Test", () => {
  let server: Server;
  let wss: WebSocketServer;
  let store: SessionStore;
  let port: number;

  beforeAll(async () => {
    store = new SessionStore();
    const app = express();
    app.use(express.json());
    app.use("/api", createRoutes(store, mockContainerManager as any, mockConfigManager as any));

    const wsHandler = new WsHandler(store, mockContainerManager as any, mockConfigManager as any);

    server = createServer(app);
    wss = new WebSocketServer({ noServer: true });

    wss.on("connection", (ws, req) => {
      const url = new URL(req.url!, `http://${req.headers.host}`);
      const match = url.pathname.match(/^\/ws\/sessions\/([^/]+)$/);
      if (match) {
        wsHandler.handleConnection(ws, match[1]);
      }
    });

    server.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url!, `http://${req.headers.host}`);
      if (/^\/ws\/sessions\/[^/]+$/.test(url.pathname)) {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
      } else {
        socket.destroy();
      }
    });

    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address() as { port: number };
        port = addr.port;
        resolve();
      });
    });
  });

  afterAll(() => {
    wss.close();
    server.close();
  });

  it("full session lifecycle: create -> configure -> get -> delete", async () => {
    const createRes = await request(server).post("/api/sessions").send();
    expect(createRes.status).toBe(201);
    const sessionId = createRes.body.id;

    const configRes = await request(server)
      .post(`/api/sessions/${sessionId}/config`)
      .send({ claudeMd: "# Test Rules" });
    expect(configRes.status).toBe(200);

    const getRes = await request(server).get(`/api/sessions/${sessionId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.id).toBe(sessionId);

    const delRes = await request(server).delete(`/api/sessions/${sessionId}`);
    expect(delRes.status).toBe(200);

    const getRes2 = await request(server).get(`/api/sessions/${sessionId}`);
    expect(getRes2.status).toBe(404);
  });

  it("WebSocket connects and exchanges messages", { timeout: 10000 }, async () => {
    const createRes = await request(server).post("/api/sessions").send();
    const sessionId = createRes.body.id;
    store.update(sessionId, { status: "running", containerId: "abc" });

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/sessions/${sessionId}`);

    await new Promise<void>((resolve, reject) => {
      ws.on("open", resolve);
      ws.on("error", reject);
    });

    const info = await new Promise<any>((resolve) => {
      ws.on("message", (data) => resolve(JSON.parse(data.toString())));
    });
    expect(info.type).toBe("session_info");
    expect(info.sessionId).toBe(sessionId);

    ws.send(JSON.stringify({ type: "message", content: "hello sandbox" }));

    const response = await new Promise<any[]>((resolve) => {
      const msgs: any[] = [];
      ws.on("message", (data) => {
        msgs.push(JSON.parse(data.toString()));
        if (msgs.some((m) => m.type === "done")) resolve(msgs);
      });
    });

    expect(response.some((m: any) => m.type === "assistant_text")).toBe(true);
    expect(response.some((m) => m.type === "done")).toBe(true);

    ws.close();
  });
});
