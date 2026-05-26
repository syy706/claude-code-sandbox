# Claude Code Sandbox Service Design

## Overview

A containerized sandbox service that runs Claude Code CLI in isolated Docker containers, exposing WebSocket and REST APIs for external applications to leverage Claude Code's full capabilities (conversation, code execution, skills, agents, MCP servers).

## Goals

- Run Claude Code in isolated containers with independent file systems
- Expose APIs for external applications to use Claude Code capabilities
- Support WebSocket streaming for real-time interaction
- Support skill execution, agent orchestration, and MCP server integration
- Start with single-machine deployment, expand to cluster later

## Non-Goals

- Multi-tenant billing system (future)
- Visual web IDE (future)
- Custom model hosting

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Claude Code Sandbox                   │
│                                                         │
│  ┌──────────────┐    ┌──────────────┐    ┌───────────┐  │
│  │   Gateway    │───▶│  Container   │───▶│  Claude    │  │
│  │   Service    │    │  Manager     │    │  Code CLI  │  │
│  │  (Express +  │    │ (Docker API) │    │  (容器内)   │  │
│  │  WebSocket)  │    └──────────────┘    └───────────┘  │
│  └──────────────┘                                       │
│         │                                               │
│  ┌──────────────┐    ┌──────────────┐                   │
│  │  Session     │    │  Config      │                   │
│  │  Store       │    │  Manager     │                   │
│  │  (内存+Redis) │    │ (CLAUDE.md)  │                   │
│  └──────────────┘    └──────────────┘                   │
└─────────────────────────────────────────────────────────┘
```

## Core Components

### 1. Gateway Service

- **Technology**: Express.js + ws (WebSocket)
- **Responsibilities**:
  - HTTP API endpoints for session management
  - WebSocket connections for real-time streaming
  - API Key authentication
  - Request routing and validation

### 2. Container Manager

- **Technology**: dockerode (Docker API client)
- **Responsibilities**:
  - Container lifecycle: create, start, stop, destroy
  - Resource limits enforcement (CPU, memory, disk)
  - Image building and management
  - Network isolation configuration

### 3. Session Store

- **Technology**: In-memory (Map) for v1, Redis for future scaling
- **Responsibilities**:
  - Session state tracking
  - Container-session mapping
  - Conversation history storage

### 4. Config Manager

- **Responsibilities**:
  - Dynamic CLAUDE.md injection into containers
  - Skill configuration management
  - MCP server configuration

## API Design

### REST API

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/sessions | Create sandbox session |
| GET | /api/sessions/:id | Get session status |
| DELETE | /api/sessions/:id | Destroy sandbox |
| POST | /api/sessions/:id/message | Send message (non-streaming) |
| GET | /api/sessions/:id/history | Get conversation history |
| POST | /api/sessions/:id/config | Update sandbox config |

### WebSocket Protocol

**Connection**: `ws://host/ws/sessions/:id`

**Client → Server**:
```json
{ "type": "message", "content": "user message" }
{ "type": "cancel" }
{ "type": "config_update", "config": { "claudeMd": "..." } }
```

**Server → Client**:
```json
{ "type": "assistant_text", "content": "..." }
{ "type": "tool_use", "tool": "tool_name", "input": {...} }
{ "type": "tool_result", "tool": "tool_name", "output": "..." }
{ "type": "error", "message": "..." }
{ "type": "done" }
```

### Authentication

API Key via HTTP header:
```
Authorization: Bearer <api-key>
```

## Container Design

### Base Image

```dockerfile
FROM node:20-slim
RUN npm install -g @anthropic-ai/claude-code
RUN useradd -m sandbox
USER sandbox
WORKDIR /home/sandbox/workspace
```

### Lifecycle

```
Created → Running → Idle Timeout → Destroyed
              ↓
          Manual Destroy
```

- **Idle timeout**: 30 minutes (configurable)
- **Auto-cleanup**: Container and temp filesystem removed on destroy

### Isolation

- Per-session container with independent filesystem
- Resource limits: 1 CPU, 512MB RAM, 1GB disk
- Network isolation: external access disabled by default
- Non-privileged mode

## Project Structure

```
claude-code-sandbox/
├── src/
│   ├── gateway/
│   │   ├── server.ts
│   │   ├── routes.ts
│   │   └── ws-handler.ts
│   ├── container/
│   │   ├── manager.ts
│   │   ├── lifecycle.ts
│   │   └── image.ts
│   ├── session/
│   │   ├── store.ts
│   │   └── config.ts
│   └── auth/
│       └── api-key.ts
├── docker/
│   ├── Dockerfile
│   └── docker-compose.yml
├── config/
│   └── default.yml
└── tests/
```

## Dependencies

| Package | Purpose |
|---------|---------|
| express | HTTP server |
| ws | WebSocket |
| dockerode | Docker API client |
| zod | Request validation |
| winston | Logging |

## Development Phases

1. **P0**: Gateway + container create/destroy + WebSocket streaming
2. **P1**: Session management + conversation history + idle timeout
3. **P2**: Config Manager (dynamic CLAUDE.md injection)
4. **P3**: Skill/Agent support verification + MCP integration

## Future Considerations

- External skill/plugin loading mechanism
- Enhanced CLAUDE.md capabilities
- Kubernetes deployment for cluster scaling
- Redis-backed session store for multi-instance
- JWT + user system for multi-tenancy
- Billing and usage tracking
