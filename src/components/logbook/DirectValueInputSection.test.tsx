import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DirectValueInputSection } from "./DirectValueInputSection";

afterEach(() => {
  cleanup();
});

describe("DirectValueInputSection", () => {
  it("displays 0.00 quarter target with annual reference and avoids falsy zero JSX text", () => {
    render(
      <DirectValueInputSection
        value=""
        onChange={vi.fn()}
        targetValue={0}
        quarterNumber={2}
        annualTargetValue={5}
        unitType="NUMBER"
        measurementUnit="NUMBER"
      />,
    );

    expect(screen.getByText("Q2 Target:")).toBeTruthy();
    expect(screen.getByText(/0\.00 NUMBER/)).toBeTruthy();
    expect(
      screen.getByText(/Counts toward annual target \(5\.00 NUMBER\)/i),
    ).toBeTruthy();
    expect(
      screen.getByText(/No planned target for Q2 \(0 NUMBER\)/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Your target is/i)).toBeNull();
  });
});
