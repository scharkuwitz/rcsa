import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { homePathFor, type AuthUser, type Lookups, type RoleCode } from "./types";

// Server Components cannot fetch a relative URL: call the backend directly and pass the
// browser's cookie along. In the browser, use relative `/api/...` (lib/api-client.ts).
const BASE = process.env.API_INTERNAL_URL ?? "http://localhost:8000";

/** GET a backend path for the current request. 401 → login, 403/404 → not-found page. */
export async function apiGet<T>(path: string): Promise<T> {
  const cookie = (await cookies()).toString();
  const res = await fetch(BASE + path, { headers: { cookie }, cache: "no-store" });
  if (res.status === 401) redirect("/login?expired=1");
  if (res.status === 403 || res.status === 404) notFound();
  if (!res.ok) throw new Error(`GET ${path} failed with ${res.status}`);
  return res.json() as Promise<T>;
}

export async function getMe(): Promise<AuthUser> {
  return (await apiGet<{ user: AuthUser }>("/api/me")).user;
}

/** The signed-in user of the given role; a user of the other role goes to their own home. */
export async function requirePageUser(role: RoleCode): Promise<AuthUser> {
  const user = await getMe();
  if (user.role !== role) redirect(homePathFor(user.role));
  return user;
}

export async function getLookups(): Promise<Lookups> {
  return (await apiGet<{ lookups: Lookups }>("/api/lookups")).lookups;
}
