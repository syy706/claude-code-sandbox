import express from "express";
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { readFileSync } from "fs";
import { parse } from "yaml";
import { join } from "path";

import { createAuthMiddleware } from "./auth/api-key.js";
import { SessionStore } from "./session/store.js";
import { ContainerManager } from "./container/manager.js";
import { ConfigManager } from "./config/manager.js";
import { createRoutes } from "./gateway/routes.js";
import { WsHandler } from "./gateway/ws-handler.js";
import type { ServerConfig } from "./types.js";

function loadConfig(): ServerConfig {
  const configPath = join(__dirname, "../config/default.yml");
  const raw = readFileSync(configPath, "utf-8");
  return parse(raw) as ServerConfig;
}

async function main() {
  const config = loadConfig();

  const sessionStore = new SessionStore();
  const containerManager = new ContainerManager(config.container);
  const configManager = new ConfigManager("/tmp/claude-sandbox-configs");
  const wsHandler = new WsHandler(sessionStore, containerManager, configManager);

  const app = express();
  app.use(express.json());

  const authMiddleware = createAuthMiddleware(config.auth.apiKeys);
  app.use("/api", authMiddleware, createRoutes(sessionStore, containerManager, configManager));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  const server = createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws, req) => {
    const match = req.url?.match(/^\/sessions\/([a-f0-9-]+)$/);
    if (!match) {
      ws.send(JSON.stringify({ type: "error", message: "Invalid WebSocket path" }));
      ws.close();
      return;
    }

    const url = new URL(req.url || "", `http://${req.headers.host}`);
    const apiKey = url.searchParams.get("key");
    if (!config.auth.apiKeys.includes(apiKey || "")) {
      ws.send(JSON.stringify({ type: "error", message: "Unauthorized" }));
      ws.close();
      return;
    }

    wsHandler.handleConnection(ws, match[1]);
  });

  server.listen(config.server.port, config.server.host, () => {
    console.log(`Claude Code Sandbox running on ${config.server.host}:${config.server.port}`);
    console.log(`WebSocket endpoint: ws://${config.server.host}:${config.server.port}/ws/sessions/:id`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
