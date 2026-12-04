import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../../../proxy";

function request(
  path: string,
  portal?: "SELECT" | "MANAGER" | "CORPORATE",
  method = "GET",
  role = "SMEAL",
) {
  const payload = Buffer.from(JSON.stringify({
    role, smealPortal: portal, exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  return new NextRequest(`https://strategize.example.test${path}`, {
    method,
    headers: { cookie: `accessToken=e30.${payload}.test` },
  });
}

describe("SMEAL portal routes", () => {
  it("sends an unselected session to the chooser, including on dashboard deep links", () => {
    expect(proxy(request("/dashboard/checkin", "SELECT")).headers.get("location"))
      .toBe("https://strategize.example.test/choose-portal");
    expect(proxy(request("/choose-portal", "SELECT")).headers.get("location")).toBeNull();
  });

  it("lets a portal-selection session send GraphQL POST requests", () => {
    const response = proxy(request("/api/graphql", "SELECT", "POST"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("shows the admin formula route only from the Corporate workspace", () => {
    const path = "/dashboard/admin/kpi-formulas";
    expect(proxy(request(path, "MANAGER")).headers.get("location")).toContain("access_denied=true");
    expect(proxy(request(path, "CORPORATE")).headers.get("location")).toBeNull();
    expect(proxy(request("/dashboard/admin/evidence-approvers", "CORPORATE")).headers.get("location")).toBeNull();
    expect(proxy(request("/dashboard/admin/evidence-approvers", "MANAGER")).headers.get("location")).toContain("access_denied=true");
    expect(proxy(request("/dashboard/checkin", "MANAGER")).headers.get("location")).toBeNull();
  });

  it.each(["/dashboard/flagged-kpis", "/dashboard/task-requests"])(
    "restricts %s in the SMEAL Manager workspace only",
    (path) => {
      expect(proxy(request(path, "MANAGER")).headers.get("location"))
        .toBe("https://strategize.example.test/dashboard?access_denied=true");
      expect(proxy(request(path, "CORPORATE")).headers.get("location")).toBeNull();
      expect(proxy(request(path, undefined, "GET", "MANAGER")).headers.get("location"))
        .toBeNull();
    },
  );
});
