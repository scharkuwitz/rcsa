import "server-only";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { SESSION_COOKIE, homePathFor, verifySession, type RoleCode } from "@/lib/session";
import { HttpError, assertCompanyAccess, assertRole, type AuthUser } from "./guards";

export { HttpError, assertCompanyAccess };

// Compared against when the email is unknown, so a miss costs the same as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

function toAuthUser(u: {
  id: string;
  email: string;
  fullName: string;
  companyId: string | null;
  role: { code: string };
}): AuthUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role.code as RoleCode,
    companyId: u.companyId,
  };
}

/** Checks the credentials. Returns null for an unknown email, inactive user or wrong password. */
export async function authenticate(email: string, password: string): Promise<AuthUser | null> {
  const user = await db.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    include: { role: true },
  });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.isActive || !ok) return null;
  return toAuthUser(user);
}

/** The signed-in user, loaded fresh from the DB (so deactivation takes effect at once), or null. */
export async function getCurrentUser(): Promise<AuthUser | null> {
  await connection(); // request-time only: never prerender a handler that reads the session
  const store = await cookies();
  const claims = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const user = await db.user.findUnique({ where: { id: claims.userId }, include: { role: true } });
  if (!user || !user.isActive) return null;
  return toAuthUser(user);
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Unauthorized");
  return user;
}

export async function requireRole(...roles: RoleCode[]): Promise<AuthUser> {
  return assertRole(await requireUser(), ...roles);
}

/**
 * For pages: the signed-in user of the given role. A signed-out (or deactivated) user goes to the
 * login page, a user of the other role to their own home.
 */
export async function requirePageUser(role: RoleCode): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?expired=1");
  if (user.role !== role) redirect(homePathFor(user.role));
  return user;
}
