import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KpiCarryPolicy } from "@/types/graphql";
import { KpiAggregationSelector } from "./KpiAggregationSelector";
import { resolveBasisSourceUpdate } from "@/lib/objectives/kpiAggregationOptions";

type SelectorProps = React.ComponentProps<typeof KpiAggregationSelector>;

const defaultProps: SelectorProps = {
  method: "SUM",
  onMethodChange: vi.fn(),
  onBasisChange: vi.fn(),
  weightSource: "PLANNED_TARGET",
  onWeightSourceChange: vi.fn(),
  carryPolicy: "NONE",
  onCarryPolicyChange: vi.fn(),
  candidateKpis: [],
  quarterlyAggregationMethod: "SUM",
};

afterEach(cleanup);

describe("Quarter carry-forward", () => {
  it("selects additive carry-forward for a percentage-point KPI", () => {
    function Form() {
      const [carryPolicy, setCarryPolicy] = useState<KpiCarryPolicy>("NONE");
      return (
        <KpiAggregationSelector
          {...defaultProps}
          unitType="PERCENTAGE_POINTS"
          carryPolicy={carryPolicy}
          onCarryPolicyChange={setCarryPolicy}
        />
      );
    }

    render(<Form />);

    expect(screen.getByText("Sum child values")).toBeTruthy();
    const carryControl = screen.getByRole("combobox", { name: "Quarter carry-forward" });
    expect(carryControl).not.toHaveProperty("disabled", true);
    fireEvent.keyDown(carryControl, { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "Add variance to next quarter" }));
    expect(carryControl.textContent).toContain("Add variance to next quarter");
  });

  it.each([
    { unitType: "NUMBER", method: "SIMPLE_AVERAGE", reason: /Score Average uses the mean/ },
    { unitType: "PERCENT", method: "DENOMINATOR_WEIGHTED_AVERAGE", reason: /numerator and denominator/ },
    { unitType: "RATIO", method: "SUM", reason: /Percent and ratio rates/ },
    { unitType: "PERCENTAGE_POINTS", method: "SUM", disabled: true, reason: /locked for this approved KPI/ },
  ] as const)("explains why carry-forward is disabled for $unitType with $method", ({ reason, ...props }) => {
    render(<KpiAggregationSelector {...defaultProps} {...props} carryPolicy="ADDITIVE" />);

    const control = screen.getByRole("combobox", { name: "Quarter carry-forward" });
    expect(control).toHaveProperty("disabled", true);
    expect(screen.getByText(reason).id).toBe(control.getAttribute("aria-describedby"));
  });

  it("resets denominator-weighted aggregation to SUM when switching basis source back to NONE", () => {
    expect(
      resolveBasisSourceUpdate({
        source: "NONE",
        actualBasisSource: "USE_APPROVED_BASIS",
        aggregationMethod: "DENOMINATOR_WEIGHTED_AVERAGE",
        weightingBasisKpiId: "basis-kpi-1",
      }),
    ).toEqual({
      calculationBasisSource: "NONE",
      aggregationMethod: "SUM",
      weightingBasisKpiId: "",
    });
  });
});
