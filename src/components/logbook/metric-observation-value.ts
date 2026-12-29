/**
 * Convert a user-facing exact decimal into the canonical value sent to the API.
 * Thousands separators are accepted only in valid groups so a typo such as
 * `12,34` cannot silently become a different number.
 */
export function normalizeMetricObservationValue(value: string): string | null {
  const input = value.trim().replace(/^\+/, "");
  const plainDecimal = /^-?\d+(?:\.\d+)?$/;
  const groupedDecimal = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

  if (!plainDecimal.test(input) && !groupedDecimal.test(input)) return null;
  const cleaned = input.replace(/,/g, "");
  const dotIndex = cleaned.indexOf(".");
  if (dotIndex === -1) return cleaned;
  const fractionLength = cleaned.length - dotIndex - 1;
  if (fractionLength <= 4) return cleaned;
  const trimmed = cleaned.replace(/\.?0+$/, "");
  return trimmed === "-0" ? "0" : trimmed;
}
