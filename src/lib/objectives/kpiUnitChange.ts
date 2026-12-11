import type { KpiUnitType } from "@/types/graphql";

/**
 * Editing a KPI's unit is a structural change: targets typed in the old unit
 * are never converted or kept silently. These helpers are shared by the edit
 * form so validation always follows the CURRENTLY selected unit.
 */

/** Percent-style targets are bounded to 0-100 (same rule the backend applies on a unit change). */
export const isBoundedPercentUnit = (unitType?: KpiUnitType | null): boolean =>
  unitType === "PERCENT" || unitType === "PERCENTAGE_POINTS";

/**
 * Validate the targets entered after a unit change against the NEW unit.
 * Returns a user-facing error message, or null when the targets are valid.
 */
export function validateTargetsForUnit(
  unitType: KpiUnitType,
  values: number[],
): string | null {
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    return "Targets must be non-negative numbers.";
  }
  if (values.every((value) => value === 0)) {
    return "Enter a new target for the new unit before saving.";
  }
  if (isBoundedPercentUnit(unitType) && values.some((value) => value > 100)) {
    return `A percentage target cannot exceed 100 (got ${Math.max(...values)}). Enter a new target for the new unit.`;
  }
  return null;
}

/** Warning shown in the form while the unit differs from the saved one. */
export const UNIT_CHANGE_WARNING =
  "You changed the unit. Existing targets were set in the old unit and are not converted automatically: enter a new target for the new unit. Cascaded child KPIs keep their current targets and must be re-assigned.";
