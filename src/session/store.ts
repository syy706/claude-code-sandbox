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
