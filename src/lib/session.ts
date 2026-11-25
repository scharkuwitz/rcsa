// Session JWT helpers. Edge-safe (jose only, no DB), so proxy.ts can use them too.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "rcsa_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export type RoleCode = "group_auditor" | "risk_manager";

export interface SessionClaims {
  userId: string;
  role: RoleCode;
  companyId: string | null;
}

const ROLES: readonly string[] = ["group_auditor", "risk_manager"];

function secretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith("change-me")) {
    throw new Error(
      "JWT_SECRET must be set to a random string of at least 32 characters (not the .env.example placeholder)",
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(claims: SessionClaims): Promise<string> {
  return new SignJWT({ role: claims.role, companyId: claims.companyId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

/** Returns the claims, or null for a missing, malformed, tampered or expired token. */
export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    const { sub, role, companyId } = payload as {
      sub?: string;
      role?: string;
      companyId?: string | null;
    };
    if (!sub || !role || !ROLES.includes(role)) return null;
    return { userId: sub, role: role as RoleCode, companyId: companyId ?? null };
  } catch {
    return null;
  }
}

export function homePathFor(role: RoleCode): string {
  return role === "group_auditor" ? "/auditor" : "/company";
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};
