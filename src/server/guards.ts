// Pure authorization rules, no I/O, so they are unit-testable. src/server/auth.ts feeds them
// the current user.
import type { RoleCode } from "@/lib/session";

export class HttpError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 413,
    message: string,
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
