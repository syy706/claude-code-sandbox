import { WebSocket } from "ws";
import type { SessionStore } from "../session/store.js";
import type { ContainerManager } from "../container/manager.js";
import type { ConfigManager } from "../config/manager.js";
import { WsClientMessageSchema, type WsServerMessage } from "../types.js";

export class WsHandler {
  constructor(
    private store: SessionStore,
    private containerManager: ContainerManager,
    private configManager: ConfigManager
  ) {}

  async handleConnection(ws: WebSocket, sessionId: string): Promise<void> {
    const session = this.store.get(sessionId);
    if (!session) {
      this.send(ws, { type: "error", message: `Session ${sessionId} not found` });
      ws.close();
      return;
    }

    this.send(ws, {
      type: "session_info" as any,
      sessionId: session.id,
      status: session.status,
    });

    ws.on("message", async (data) => {
      try {
        const raw = JSON.parse(data.toString());
        const msg = WsClientMessageSchema.parse(raw);
        await this.handleMessage(ws, sessionId, msg);
      } catch (err: any) {
        this.send(ws, { type: "error", message: `Invalid message: ${err.message}` });
      }
    });

    ws.on("close", () => {});
  }

  private async handleMessage(
    ws: WebSocket,
    sessionId: string,
    msg: { type: string; [key: string]: any }
  ): Promise<void> {
    const session = this.store.get(sessionId);
    if (!session) return;

    switch (msg.type) {
      case "message": {
        this.store.addMessage(sessionId, {
          role: "user",
          content: msg.content,
          timestamp: new Date(),
        });

        // TODO: Forward to Claude Code CLI in container (P1 integration)
        this.send(ws, { type: "assistant_text", content: `[Sandbox ${sessionId}] Received: ${msg.content}` });
        this.send(ws, { type: "done" });
        break;
      }

      case "cancel": {
        this.send(ws, { type: "done" });
        break;
      }

      case "config_update": {
        if (msg.config?.claudeMd) {
          await this.configManager.setClaudeMd(sessionId, msg.config.claudeMd);
          this.send(ws, { type: "assistant_text", content: "CLAUDE.md updated." });
        }
        break;
      }
    }
  }

  private send(ws: WebSocket, msg: WsServerMessage | Record<string, any>): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }
}
