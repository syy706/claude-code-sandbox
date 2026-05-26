# Claude Code Sandbox Service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a containerized sandbox service that runs Claude Code CLI in isolated Docker containers, exposing WebSocket and REST APIs for external applications.

**Architecture:** Gateway Service (Express + WebSocket) manages container lifecycle via Docker API. Each session gets an isolated Docker container running Claude Code CLI. WebSocket provides real-time streaming of Claude Code output.

**Tech Stack:** TypeScript, Express, ws, dockerode, zod, winston, Docker

---

## File Structure

```
claude-code-sandbox/
├── src/
│   ├── types.ts                    # Shared type definitions
│   ├── auth/
│   │   └── api-key.ts              # API Key authentication middleware
│   ├── session/
│   │   └── store.ts                # In-memory session store
│   ├── container/
│   │   └── manager.ts              # Docker container lifecycle management
│   ├── config/
│   │   └── manager.ts              # CLAUDE.md and config injection
│   ├── gateway/
│   │   ├── routes.ts               # REST API routes
│   │   └── ws-handler.ts           # WebSocket message handler
│   └── server.ts                   # Express + WebSocket server entry
├── docker/
│   └── Dockerfile                  # Sandbox container image
├── config/
│   └── default.yml                 # Default configuration
├── tests/
│   ├── auth/
│   │   └── api-key.test.ts
│   ├── session/
│   │   └── store.test.ts
│   ├── container/
│   │   └── manager.test.ts
│   ├── config/
│   │   └── manager.test.ts
│   └── gateway/
│       ├── routes.test.ts
│       └── ws-handler.test.ts
├── package.json
├── tsconfig.json
└── docker-compose.yml
```

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `config/default.yml`
- Create: `src/types.ts`

- [ ] **Step 1: Initialize npm project**

```bash
cd /Users/syy/workspace/claude-code-sandbox
npm init -y
```

- [ ] **Step 2: Install production dependencies**

```bash
npm install express ws dockerode zod winston yaml
```

- [ ] **Step 3: Install dev dependencies**

```bash
npm install -D typescript @types/express @types/ws @types/node vitest supertest @types/supertest tsx
```

- [ ] **Step 4: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 5: Add scripts to package.json**

Read `package.json` and update the `"scripts"` section:

```json
{
  "scripts": {
    "build": "tsc",
    "dev": "tsx watch src/server.ts",
    "start": "node dist/server.js",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

- [ ] **Step 6: Create config/default.yml**

```yaml
server:
  port: 3000
  host: "0.0.0.0"

auth:
  apiKeys:
    - "dev-key-change-me"

container:
  image: "claude-code-sandbox:latest"
  cpuLimit: 1
  memoryLimit: "512m"
  diskLimit: "1g"
  idleTimeoutMs: 1800000  # 30 minutes
  networkEnabled: false

session:
  maxSessions: 50
```

- [ ] **Step 7: Create src/types.ts**

```typescript
import { z } from "zod";

// --- Session Types ---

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

// --- WebSocket Protocol ---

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

// --- Config ---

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
```

- [ ] **Step 8: Commit**

```bash
git init
git add package.json tsconfig.json config/ src/types.ts
git commit -m "chore: project scaffolding with types and config"
```

---

### Task 2: Auth Module

**Files:**
- Create: `src/auth/api-key.ts`
- Create: `tests/auth/api-key.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/auth/api-key.test.ts
import { describe, it, expect } from "vitest";
import { createAuthMiddleware } from "../../src/auth/api-key.js";

function mockRes() {
  const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  return res;
}

function mockReq(headers: Record<string, string>) {
  return { headers } as any;
}

describe("createAuthMiddleware", () => {
  const middleware = createAuthMiddleware(["valid-key-1", "valid-key-2"]);

  it("calls next() for valid API key", () => {
    const req = mockReq({ authorization: "Bearer valid-key-1" });
    const res = mockRes();
    const next = vi.fn();
    middleware(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.apiKey).toBe("valid-key-1");
  });

  it("returns 401 for missing Authorization header", () => {
    const req = mockReq({});
    const res = mockRes();
    const next = vi.fn();
    middleware(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 401 for invalid API key", () => {
    const req = mockReq({ authorization: "Bearer wrong-key" });
    const res = mockRes();
    const next = vi.fn();
    middleware(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 401 for malformed Authorization header", () => {
    const req = mockReq({ authorization: "Basic abc" });
    const res = mockRes();
    const next = vi.fn();
    middleware(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/auth/api-key.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the auth middleware**

```typescript
// src/auth/api-key.ts
import { Request, Response, NextFunction } from "express";

export interface AuthenticatedRequest extends Request {
  apiKey?: string;
}

export function createAuthMiddleware(validKeys: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      res.status(401).json({ error: "Missing or invalid Authorization header" });
      return;
    }

    const key = header.slice(7);
    if (!validKeys.includes(key)) {
      res.status(401).json({ error: "Invalid API key" });
      return;
    }

    req.apiKey = key;
    next();
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/auth/api-key.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/auth/api-key.ts tests/auth/api-key.test.ts
git commit -m "feat: API key authentication middleware"
```

---

### Task 3: Session Store

**Files:**
- Create: `src/session/store.ts`
- Create: `tests/session/store.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/session/store.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/session/store.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the session store**

```typescript
// src/session/store.ts
import { randomUUID } from "crypto";
import type { Session, Message } from "../types.js";

export class SessionStore {
  private sessions = new Map<string, Session>();

  create(): Session {
    const session: Session = {
      id: randomUUID(),
      status: "creating",
      containerId: null,
      createdAt: new Date(),
      lastActivityAt: new Date(),
      conversationHistory: [],
    };
    this.sessions.set(session.id, session);
    return session;
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  update(id: string, fields: Partial<Session>): Session | undefined {
    const session = this.sessions.get(id);
    if (!session) return undefined;
    Object.assign(session, fields, { lastActivityAt: new Date() });
    return session;
  }

  addMessage(id: string, message: Message): void {
    const session = this.sessions.get(id);
    if (!session) return;
    session.conversationHistory.push(message);
    session.lastActivityAt = new Date();
  }

  delete(id: string): boolean {
    return this.sessions.delete(id);
  }

  list(): Session[] {
    return Array.from(this.sessions.values());
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/session/store.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/session/store.ts tests/session/store.test.ts
git commit -m "feat: in-memory session store"
```

---

### Task 4: Container Manager

**Files:**
- Create: `src/container/manager.ts`
- Create: `tests/container/manager.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/container/manager.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ContainerManager } from "../../src/container/manager.js";

// Mock dockerode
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
    default: vi.fn().mockImplementation(() => mockDocker),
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/container/manager.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the container manager**

```typescript
// src/container/manager.ts
import Docker from "dockerode";

export interface ContainerConfig {
  image: string;
  cpuLimit: number;
  memoryLimit: string;
  networkEnabled: boolean;
}

export class ContainerManager {
  private docker: Docker;
  private config: ContainerConfig;

  constructor(config: ContainerConfig) {
    this.docker = new Docker({ socketPath: "/var/run/docker.sock" });
    this.config = config;
  }

  async create(sessionId: string, envVars: string): Promise<string> {
    const memoryBytes = this.parseMemory(this.config.memoryLimit);

    const container = await this.docker.createContainer({
      Image: this.config.image,
      Env: [
        envVars,
        `SESSION_ID=${sessionId}`,
      ],
      HostConfig: {
        Memory: memoryBytes,
        NanoCpus: this.config.cpuLimit * 1e9,
        NetworkMode: this.config.networkEnabled ? "bridge" : "none",
        SecurityOpt: ["no-new-privileges"],
      },
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
    });

    return container.id;
  }

  async start(containerId: string): Promise<void> {
    const container = this.docker.getContainer(containerId);
    await container.start();
  }

  async destroy(containerId: string): Promise<void> {
    const container = this.docker.getContainer(containerId);
    try {
      const info = await container.inspect();
      if (info.State.Running) {
        await container.stop();
      }
    } catch {
      // container may already be stopped
    }
    await container.remove();
  }

  async getStatus(containerId: string): Promise<"running" | "stopped" | "not_found"> {
    try {
      const container = this.docker.getContainer(containerId);
      const info = await container.inspect();
      return info.State.Running ? "running" : "stopped";
    } catch {
      return "not_found";
    }
  }

  async sendInput(containerId: string, input: string): Promise<void> {
    const container = this.docker.getContainer(containerId);
    const exec = await container.exec({
      Cmd: ["echo", input],
      AttachStdout: true,
      AttachStderr: true,
    });
    await exec.start({});
  }

  getContainer(containerId: string) {
    return this.docker.getContainer(containerId);
  }

  private parseMemory(mem: string): number {
    const match = mem.match(/^(\d+)(m|g)$/i);
    if (!match) return 512 * 1024 * 1024;
    const value = parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    return unit === "g" ? value * 1024 * 1024 * 1024 : value * 1024 * 1024;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/container/manager.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/container/manager.ts tests/container/manager.test.ts
git commit -m "feat: container manager with Docker lifecycle"
```

---

### Task 5: Config Manager

**Files:**
- Create: `src/config/manager.ts`
- Create: `tests/config/manager.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/config/manager.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/config/manager.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the config manager**

```typescript
// src/config/manager.ts
import { mkdir, writeFile, rm } from "fs/promises";
import { join } from "path";

export class ConfigManager {
  private baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
  }

  async setClaudeMd(sessionId: string, content: string): Promise<void> {
    const dir = this.getSessionDir(sessionId);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "CLAUDE.md"), content);
  }

  getVolumeMount(sessionId: string): { Type: string; Source: string; Target: string } {
    return {
      Type: "bind",
      Source: this.getSessionDir(sessionId),
      Target: "/home/sandbox/workspace/.claude",
    };
  }

  async cleanup(sessionId: string): Promise<void> {
    await rm(this.getSessionDir(sessionId), { recursive: true, force: true });
  }

  private getSessionDir(sessionId: string): string {
    return join(this.baseDir, sessionId);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/config/manager.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/config/manager.ts tests/config/manager.test.ts
git commit -m "feat: config manager for CLAUDE.md injection"
```

---

### Task 6: REST API Routes

**Files:**
- Create: `src/gateway/routes.ts`
- Create: `tests/gateway/routes.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/gateway/routes.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { createRoutes } from "../../src/gateway/routes.js";
import { SessionStore } from "../../src/session/store.js";

// Mock ContainerManager
const mockContainerManager = {
  create: vi.fn().mockResolvedValue("container-id-123"),
  start: vi.fn().mockResolvedValue(undefined),
  destroy: vi.fn().mockResolvedValue(undefined),
  getStatus: vi.fn().mockResolvedValue("running"),
};

// Mock ConfigManager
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/gateway/routes.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the routes**

```typescript
// src/gateway/routes.ts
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

  // POST /sessions — create sandbox
  router.post("/sessions", async (_req: Request, res: Response) => {
    try {
      const session = store.create();
      // Container creation happens async after session is created
      // Client connects via WebSocket to drive the session
      res.status(201).json({
        id: session.id,
        status: session.status,
        createdAt: session.createdAt,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // GET /sessions/:id — get session status
  router.get("/sessions/:id", (req: Request, res: Response) => {
    const session = store.get(req.params.id);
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

  // DELETE /sessions/:id — destroy sandbox
  router.delete("/sessions/:id", async (req: Request, res: Response) => {
    const session = store.get(req.params.id);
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

  // GET /sessions/:id/history — conversation history
  router.get("/sessions/:id/history", (req: Request, res: Response) => {
    const session = store.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json({ messages: session.conversationHistory });
  });

  // POST /sessions/:id/config — update config
  router.post("/sessions/:id/config", async (req: Request, res: Response) => {
    const session = store.get(req.params.id);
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
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/gateway/routes.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/gateway/routes.ts tests/gateway/routes.test.ts
git commit -m "feat: REST API routes for session management"
```

---

### Task 7: WebSocket Handler

**Files:**
- Create: `src/gateway/ws-handler.ts`
- Create: `tests/gateway/ws-handler.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/gateway/ws-handler.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "events";
import { WsHandler } from "../../src/gateway/ws-handler.js";
import { SessionStore } from "../../src/session/store.js";

class MockWebSocket extends EventEmitter {
  send = vi.fn();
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

    // Simulate client message
    ws.emit("message", JSON.stringify({ type: "message", content: "hello" }));

    // Give it a tick to process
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/gateway/ws-handler.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the WebSocket handler**

```typescript
// src/gateway/ws-handler.ts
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

    // Send session info on connect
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

    ws.on("close", () => {
      // Connection closed, session stays alive
    });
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
        // Store user message
        this.store.addMessage(sessionId, {
          role: "user",
          content: msg.content,
          timestamp: new Date(),
        });

        // TODO: Forward to Claude Code CLI in container (P1 integration)
        // For now, acknowledge receipt
        this.send(ws, { type: "assistant_text", content: `[Sandbox ${sessionId}] Received: ${msg.content}` });
        this.send(ws, { type: "done" });
        break;
      }

      case "cancel": {
        // TODO: Cancel running Claude Code process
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
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/gateway/ws-handler.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/gateway/ws-handler.ts tests/gateway/ws-handler.test.ts
git commit -m "feat: WebSocket handler for real-time streaming"
```

---

### Task 8: Server Entry Point

**Files:**
- Create: `src/server.ts`
- Create: `vitest.config.ts`

- [ ] **Step 1: Create vitest config**

```typescript
// vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
  },
});
```

- [ ] **Step 2: Implement the server entry point**

```typescript
// src/server.ts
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

  // Initialize components
  const sessionStore = new SessionStore();
  const containerManager = new ContainerManager(config.container);
  const configManager = new ConfigManager("/tmp/claude-sandbox-configs");
  const wsHandler = new WsHandler(sessionStore, containerManager, configManager);

  // Express app
  const app = express();
  app.use(express.json());

  // Auth middleware
  const authMiddleware = createAuthMiddleware(config.auth.apiKeys);
  app.use("/api", authMiddleware, createRoutes(sessionStore, containerManager, configManager));

  // Health check (no auth)
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // HTTP server + WebSocket
  const server = createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws, req) => {
    // Extract session ID from URL: /ws/sessions/:id
    const match = req.url?.match(/^\/sessions\/([a-f0-9-]+)$/);
    if (!match) {
      ws.send(JSON.stringify({ type: "error", message: "Invalid WebSocket path" }));
      ws.close();
      return;
    }

    // Auth check via query param for WebSocket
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
```

- [ ] **Step 3: Update package.json scripts if needed**

Ensure `"dev"` script points to `tsx watch src/server.ts` and `"start"` to `node dist/server.js`.

- [ ] **Step 4: Run all tests**

```bash
npx vitest run
```

Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/server.ts vitest.config.ts
git commit -m "feat: server entry point with Express + WebSocket"
```

---

### Task 9: Docker Sandbox Image

**Files:**
- Create: `docker/Dockerfile`
- Create: `docker-compose.yml`

- [ ] **Step 1: Create the sandbox Dockerfile**

```dockerfile
# docker/Dockerfile
FROM node:20-slim

# Install common dev tools
RUN apt-get update && apt-get install -y \
    git \
    curl \
    python3 \
    python3-pip \
    && rm -rf /var/lib/apt/lists/*

# Install Claude Code CLI globally
RUN npm install -g @anthropic-ai/claude-code

# Create sandbox user
RUN useradd -m -s /bin/bash sandbox

# Create workspace
RUN mkdir -p /home/sandbox/workspace && chown -R sandbox:sandbox /home/sandbox

USER sandbox
WORKDIR /home/sandbox/workspace

# Default: run claude in interactive mode
CMD ["claude", "--dangerously-skip-permissions"]
```

- [ ] **Step 2: Create docker-compose.yml for development**

```yaml
# docker-compose.yml
version: "3.8"

services:
  gateway:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "3000:3000"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - ./config:/app/config
    environment:
      - NODE_ENV=development
    depends_on:
      - sandbox-base

  sandbox-base:
    build:
      context: .
      dockerfile: docker/Dockerfile
    image: claude-code-sandbox:latest
    # This service exists just to build the image
    entrypoint: ["echo", "Sandbox base image built"]
```

- [ ] **Step 3: Create the gateway Dockerfile**

```dockerfile
# Dockerfile (gateway service)
FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 3000

CMD ["node", "dist/server.js"]
```

- [ ] **Step 4: Commit**

```bash
git add docker/Dockerfile docker-compose.yml Dockerfile
git commit -m "feat: Docker images for sandbox and gateway"
```

---

### Task 10: Integration Smoke Test

**Files:**
- Create: `tests/integration/smoke.test.ts`

- [ ] **Step 1: Write integration smoke test**

```typescript
// tests/integration/smoke.test.ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import { createServer } from "http";
import { WebSocket } from "ws";
import request from "supertest";
import { SessionStore } from "../../src/session/store.js";
import { createRoutes } from "../../src/gateway/routes.js";
import { WsHandler } from "../../src/gateway/ws-handler.js";

// Mock container/config managers for integration test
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
  let app: express.Express;
  let server: ReturnType<typeof createServer>;
  let store: SessionStore;
  let baseUrl: string;

  beforeAll(async () => {
    store = new SessionStore();
    app = express();
    app.use(express.json());
    app.use("/api", createRoutes(store, mockContainerManager as any, mockConfigManager as any));

    server = createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(() => {
    server.close();
  });

  it("full session lifecycle: create → configure → get → delete", async () => {
    // Create session
    const createRes = await request(app).post("/api/sessions").send();
    expect(createRes.status).toBe(201);
    const sessionId = createRes.body.id;

    // Configure
    const configRes = await request(app)
      .post(`/api/sessions/${sessionId}/config`)
      .send({ claudeMd: "# Test Rules" });
    expect(configRes.status).toBe(200);

    // Get status
    const getRes = await request(app).get(`/api/sessions/${sessionId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.id).toBe(sessionId);

    // Delete
    const delRes = await request(app).delete(`/api/sessions/${sessionId}`);
    expect(delRes.status).toBe(200);

    // Verify gone
    const getRes2 = await request(app).get(`/api/sessions/${sessionId}`);
    expect(getRes2.status).toBe(404);
  });

  it("WebSocket connects and exchanges messages", async () => {
    // Create session first
    const createRes = await request(app).post("/api/sessions").send();
    const sessionId = createRes.body.id;
    store.update(sessionId, { status: "running", containerId: "abc" });

    // Connect WebSocket
    const addr = server.address() as any;
    const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws/sessions/${sessionId}`);

    await new Promise<void>((resolve) => {
      ws.on("open", resolve);
    });

    // Should receive session_info
    const info = await new Promise<any>((resolve) => {
      ws.on("message", (data) => resolve(JSON.parse(data.toString())));
    });
    expect(info.type).toBe("session_info");
    expect(info.sessionId).toBe(sessionId);

    // Send a message
    ws.send(JSON.stringify({ type: "message", content: "hello sandbox" }));

    // Should get response
    const response = await new Promise<any>((resolve) => {
      const msgs: any[] = [];
      ws.on("message", (data) => {
        msgs.push(JSON.parse(data.toString()));
        if (msgs.some((m) => m.type === "done")) resolve(msgs);
      });
    });

    expect(response.some((m: any) => m.type === "assistant_text")).toBe(true);
    expect(response.some((m: any) => m.type === "done")).toBe(true);

    ws.close();
  });
});
```

- [ ] **Step 2: Run all tests**

```bash
npx vitest run
```

Expected: All tests PASS

- [ ] **Step 3: Commit**

```bash
git add tests/integration/smoke.test.ts
git commit -m "feat: integration smoke test"
```

---

### Task 11: Final Verification

- [ ] **Step 1: Run full test suite**

```bash
npx vitest run
```

Expected: All tests PASS

- [ ] **Step 2: Build TypeScript**

```bash
npm run build
```

Expected: No compilation errors

- [ ] **Step 3: Build Docker images**

```bash
docker build -f docker/Dockerfile -t claude-code-sandbox:latest .
docker build -f Dockerfile -t claude-code-gateway:latest .
```

Expected: Both images build successfully

- [ ] **Step 4: Final commit**

```bash
git add .
git commit -m "chore: complete P0 implementation of Claude Code Sandbox"
```
