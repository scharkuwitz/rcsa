import { describe, expect, it } from "vitest";
import { HttpError, assertCompanyAccess, assertRole, type AuthUser } from "@/server/guards";

const auditor: AuthUser = {
  id: "a",
  email: "a@x",
  fullName: "A",
  role: "group_auditor",
  companyId: null,
};
const rm: AuthUser = {
  id: "r",
  email: "r@x",
  fullName: "R",
  role: "risk_manager",
  companyId: "c1",
};

function status(fn: () => unknown): number | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof HttpError ? e.status : -1;
  }
}

describe("assertRole", () => {
  it("lets a matching role through and returns the user", () => {
    expect(assertRole(auditor, "group_auditor")).toBe(auditor);
    expect(assertRole(rm, "group_auditor", "risk_manager")).toBe(rm);
  });
  it("gives 403 to a risk manager on an auditor-only guard", () => {
    expect(status(() => assertRole(rm, "group_auditor"))).toBe(403);
  });
  it("gives 403 to an auditor on a risk-manager-only guard", () => {
    expect(status(() => assertRole(auditor, "risk_manager"))).toBe(403);
  });
});

describe("assertCompanyAccess", () => {
  it("lets an auditor see any company", () => {
    expect(status(() => assertCompanyAccess(auditor, "c1"))).toBeNull();
    expect(status(() => assertCompanyAccess(auditor, "c2"))).toBeNull();
  });
  it("lets a risk manager see their own company", () => {
    expect(status(() => assertCompanyAccess(rm, "c1"))).toBeNull();
  });
  it("gives 403 for another company", () => {
    expect(status(() => assertCompanyAccess(rm, "c2"))).toBe(403);
  });
  it("gives 403 to a risk manager without a company", () => {
    expect(status(() => assertCompanyAccess({ ...rm, companyId: null }, "c1"))).toBe(403);
  });
});
