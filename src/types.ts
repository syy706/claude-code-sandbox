import { z } from "zod";

export type SessionStatus = "creating" | "running" | "idle" | "destroyed";

export interface Session {
  id: string;
  status: SessionStatus;
  containerId: string | null;
  createdAt: Date;
  lastActivityAt: Date;
  conversationHistory: Message[];
}

export interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

export const WsClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("message"), content: z.string() }),
  z.object({ type: z.literal("cancel") }),
  z.object({
    type: z.literal("config_update"),
    config: z.object({ claudeMd: z.string().optional() }),
  }),
]);

export type WsClientMessage = z.infer<typeof WsClientMessageSchema>;

export type WsServerMessage =
  | { type: "assistant_text"; content: string }
  | { type: "tool_use"; tool: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool: string; output: string }
  | { type: "error"; message: string }
  | { type: "done" };

export interface ServerConfig {
  server: { port: number; host: string };
  auth: { apiKeys: string[] };
  container: {
    image: string;
    cpuLimit: number;
    memoryLimit: string;
    diskLimit: string;
    idleTimeoutMs: number;
    networkEnabled: boolean;
  };
  session: { maxSessions: number };
}
