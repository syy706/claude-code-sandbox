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
