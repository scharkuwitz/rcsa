// Pure authorization rules, no I/O, so they are unit-testable. src/server/auth.ts feeds them
// the current user.
import type { RoleCode } from "@/lib/session";

export type HttpStatus = 400 | 401 | 403 | 404 | 409 | 413;

/**
 * An error that becomes an HTTP response. `message` is the English code-level reason;
 * `userMessage` (Mongolian) and `details` (a list of Mongolian problems) are shown to users.
 */
export class HttpError extends Error {
  constructor(
    public readonly status: HttpStatus,
    message: string,
    public readonly userMessage?: string,
    public readonly details?: string[],
  ) {
    super(message);
  }
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleCode;
  companyId: string | null;
}

export function assertRole(user: AuthUser, ...roles: RoleCode[]): AuthUser {
  if (!roles.includes(user.role)) throw new HttpError(403, "Forbidden");
  return user;
}

/** Auditors may see every company; a risk manager only their own. */
export function assertCompanyAccess(user: AuthUser, companyId: string): void {
  if (user.role === "group_auditor") return;
  if (user.role === "risk_manager" && user.companyId !== null && user.companyId === companyId) {
    return;
  }
  throw new HttpError(403, "Forbidden");
}
