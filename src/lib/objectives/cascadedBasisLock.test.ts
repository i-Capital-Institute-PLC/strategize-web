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

  it("locks cascaded formula KPIs for the assignee", () => {
    const formula = {
      ...cascaded,
      calculationBasisSource: "NONE",
      calculationType: "RATIO_FORMULA",
    };
    expect(
      isCascadedBasisLockedFor(formula, { employeeId: "employee", role: "NORMAL" }),
    ).toBe(true);
    expect(
      isCascadedBasisLockedFor(
        { ...formula, calculationType: "MANUAL_VALUE" },
        { employeeId: "employee", role: "NORMAL" },
      ),
    ).toBe(false);
  });

  it("locks the head of a department that received a cascaded KPI", () => {
    const dept = {
      ...cascaded,
      assigneeType: "DEPARTMENT",
      assigneeId: "department-1",
      calculationBasisSource: "NONE",
      calculationType: "RATIO_FORMULA",
    };
    expect(
      isCascadedBasisLockedFor(dept, { employeeId: "dept-head", role: "MANAGER" }),
    ).toBe(true);
    expect(
      isCascadedBasisLockedFor(dept, { employeeId: "manager", role: "MANAGER" }),
    ).toBe(false);
  });

  it("does not lock the assignee when the parent KPI uses NONE / MANUAL_VALUE", () => {
    const user = { employeeId: "employee", role: "NORMAL" };
    expect(
      isCascadedBasisLockedFor(
        {
          ...cascaded,
          parent: {
            kpiId: "parent",
            calculationBasisSource: "NONE",
            calculationType: "MANUAL_VALUE",
          },
        },
        user,
      ),
    ).toBe(false);
    expect(
      isCascadedBasisLockedFor(cascaded, user, {
        kpiId: "parent",
        calculationBasisSource: "NONE",
        calculationType: "MANUAL_VALUE",
      }),
    ).toBe(false);
    expect(
      isCascadedBasisLockedFor(cascaded, user, {
        kpiId: "parent",
        calculationBasisSource: "DIRECT_VALUE",
        calculationType: "MANUAL_VALUE",
      }),
    ).toBe(true);
  });
});
