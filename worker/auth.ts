import { verifyToken } from "@clerk/backend";

export interface User {
  id: string;
}

export type UserVerifier = (req: Request, env: Env) => Promise<User | null>;

/**
 * The Clerk session token in `Authorization: Bearer`, checked against the instance's public key with no request to
 * Clerk. The token must come from a page on this same origin.
 */
export const verifyClerkUser: UserVerifier = async (req, env) => {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  try {
    const payload = await verifyToken(token, {
      jwtKey: env.CLERK_JWT_KEY,
      authorizedParties: [new URL(req.url).origin],
    });
    return typeof payload.sub === "string" && payload.sub ? { id: payload.sub } : null;
  } catch {
    return null;
  }
};
