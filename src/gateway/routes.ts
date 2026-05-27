import { Router, Request, Response } from "express";
import type { SessionStore } from "../session/store.js";
import type { ContainerManager } from "../container/manager.js";
import type { ConfigManager } from "../config/manager.js";

export function createRoutes(
  store: SessionStore,
  containerManager: ContainerManager,
  configManager: ConfigManager
): Router {
  const router = Router();

  router.post("/sessions", async (_req: Request, res: Response) => {
    try {
      const session = store.create();
      res.status(201).json({
        id: session.id,
        status: session.status,
        createdAt: session.createdAt,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/sessions/:id", (req: Request, res: Response) => {
    const id = String(req.params.id);
    const session = store.get(id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json({
      id: session.id,
      status: session.status,
      containerId: session.containerId,
      createdAt: session.createdAt,
      lastActivityAt: session.lastActivityAt,
      messageCount: session.conversationHistory.length,
    });
  });

  router.delete("/sessions/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const session = store.get(id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    if (session.containerId) {
      await containerManager.destroy(session.containerId).catch(() => {});
    }
    await configManager.cleanup(session.id).catch(() => {});
    store.delete(session.id);

    res.json({ success: true });
  });

  router.get("/sessions/:id/history", (req: Request, res: Response) => {
    const id = String(req.params.id);
    const session = store.get(id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json({ messages: session.conversationHistory });
  });

  router.post("/sessions/:id/config", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const session = store.get(id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const { claudeMd } = req.body;
    if (claudeMd) {
      await configManager.setClaudeMd(session.id, claudeMd);
    }

    res.json({ success: true });
  });

  return router;
}
