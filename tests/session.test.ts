import { SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { homePathFor, signSession, verifySession } from "@/lib/session";

const SECRET = "test-secret-test-secret-test-secret-123";
const key = () => new TextEncoder().encode(SECRET);
const claims = { userId: "u1", role: "risk_manager" as const, companyId: "c1" };

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

describe("session token", () => {
  it("round-trips the claims", async () => {
    expect(await verifySession(await signSession(claims))).toEqual(claims);
  });

  it("keeps a null company for auditors", async () => {
    const a = { userId: "a1", role: "group_auditor" as const, companyId: null };
    expect(await verifySession(await signSession(a))).toEqual(a);
  });

  it("rejects missing, malformed and tampered tokens", async () => {
    expect(await verifySession(undefined)).toBeNull();
    expect(await verifySession("")).toBeNull();
    expect(await verifySession("not.a.jwt")).toBeNull();
    const [h, p, s] = (await signSession(claims)).split(".");
    const otherPayload = Buffer.from(
      JSON.stringify({ sub: "u1", role: "group_auditor", companyId: null }),
    ).toString("base64url");
    expect(await verifySession(`${h}.${otherPayload}.${s}`)).toBeNull();
    expect(p).not.toBe(otherPayload);
  });

  it("rejects a token signed with another secret", async () => {
    const forged = await new SignJWT({ role: "group_auditor", companyId: null })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("another-secret-another-secret-123456"));
    expect(await verifySession(forged)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const now = Math.floor(Date.now() / 1000);
    const expired = await new SignJWT({ role: "risk_manager", companyId: "c1" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setIssuedAt(now - 7200)
      .setExpirationTime(now - 3600)
      .sign(key());
    expect(await verifySession(expired)).toBeNull();
  });

  it("rejects an unknown role", async () => {
    const t = await new SignJWT({ role: "admin", companyId: null })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setExpirationTime("1h")
      .sign(key());
    expect(await verifySession(t)).toBeNull();
  });

  it("expires in 8 hours", async () => {
    const [, p] = (await signSession(claims)).split(".");
    const { iat, exp } = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(exp - iat).toBe(8 * 60 * 60);
  });

  it("refuses to run with a short secret", async () => {
    process.env.JWT_SECRET = "short";
    await expect(signSession(claims)).rejects.toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = SECRET;
  });

  it("refuses the .env.example placeholder secret", async () => {
    process.env.JWT_SECRET = "change-me-to-a-long-random-string";
    await expect(signSession(claims)).rejects.toThrow(/placeholder/);
    process.env.JWT_SECRET = SECRET;
  });

  it("maps roles to home pages", () => {
    expect(homePathFor("group_auditor")).toBe("/auditor");
    expect(homePathFor("risk_manager")).toBe("/company");
  });
});
