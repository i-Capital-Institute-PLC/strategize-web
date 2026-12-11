import { describe, expect, it } from "vitest";
import { isCascadedBasisLockedFor } from "./cascadedBasisLock";

const cascaded = {
  parent: { kpiId: "parent" },
  calculationBasisSource: "DIRECT_VALUE",
  assigneeId: "employee",
  assignerId: "manager",
  createdBy: { employeeId: "manager" },
};

describe("isCascadedBasisLockedFor", () => {
  it("locks target, numerator and denominator for the assignee", () => {
    expect(
      isCascadedBasisLockedFor(cascaded, {
        employeeId: "employee",
        role: "EMPLOYEE",
      }),
    ).toBe(true);
  });

  it("keeps the assigner, creator and super admin able to edit", () => {
    expect(
      isCascadedBasisLockedFor(cascaded, { employeeId: "manager", role: "MANAGER" }),
    ).toBe(false);
    expect(
      isCascadedBasisLockedFor(cascaded, { employeeId: "admin", role: "SUPER_ADMIN" }),
    ).toBe(false);
  });

  it("does not lock non-cascaded or non numerator/denominator KPIs", () => {
    const user = { employeeId: "employee", role: "EMPLOYEE" };
    expect(isCascadedBasisLockedFor({ ...cascaded, parent: null }, user)).toBe(false);
    expect(
      isCascadedBasisLockedFor({ ...cascaded, calculationBasisSource: "NONE" }, user),
    ).toBe(false);
    expect(isCascadedBasisLockedFor(null, user)).toBe(false);
  });
});
