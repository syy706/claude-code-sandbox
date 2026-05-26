import { describe, it, expect, vi } from "vitest";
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
