import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProfileSettings, { resolveProfileDepartmentLabel } from "./ProfileSettings";
import type { Employee } from "@/types/graphql";

let mockUser: Partial<Employee> | null = null;

vi.mock("@/stores", () => ({
  useAuthStore: (selector: (s: { user: Partial<Employee> | null; setUser: ReturnType<typeof vi.fn> }) => unknown) =>
    selector({ user: mockUser, setUser: vi.fn() }),
}));

vi.mock("@/hooks/employees/useEmployeeMutations", () => ({
  useEmployeeMutations: () => ({
    updateEmployee: vi.fn(),
    updateLoading: false,
  }),
}));

afterEach(() => {
  cleanup();
});

describe("ProfileSettings department resolution", () => {
  it("displays joined member departments from user.departments", () => {
    mockUser = {
      employeeId: "emp-1",
      fullName: "Hana Dadi",
      email: "hana@icapitalafrica.org",
      role: "NORMAL",
      departments: [{ departmentId: "dept-1", name: "Finance and Portfolio" }],
    };

    render(<ProfileSettings />);
    expect(screen.getByText("Finance and Portfolio")).toBeTruthy();
  });

  it("displays headed organizationalUnit when a manager has empty departments[] (Dawit Solomon case)", () => {
    mockUser = {
      employeeId: "4f5e3eea-1662-4873-bcf3-2b24c6db3216",
      fullName: "Dawit Solomon",
      email: "dawit@icapitalafrica.org",
      role: "MANAGER",
      departments: [],
      organizationalUnit: "Software Development and Innovation",
    };

    render(<ProfileSettings />);
    expect(screen.getByText("Software Development and Innovation")).toBeTruthy();
  });

  it("falls back to Not assigned when neither departments nor organizationalUnit exist", () => {
    expect(
      resolveProfileDepartmentLabel({
        employeeId: "emp-2",
        departments: [],
        organizationalUnit: null,
      }),
    ).toBe("Not assigned");
  });
});
