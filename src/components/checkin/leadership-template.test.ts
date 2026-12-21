import { describe, expect, it } from "vitest";
import {
  type TemplatePlaceholder,
  isOwnedByCaller,
  matchAssignedKpi,
  ownershipLabel,
  parseStoredValues,
  prefillValues,
  renderPreview,
  validateValues,
} from "./leadership-template";

const ph = (
  key: string,
  over: Partial<TemplatePlaceholder> = {},
): TemplatePlaceholder => ({
  key,
  label: key,
  hint: `Name the ${key}`,
  type: "text",
  prefill: null,
  fillAt: "PLANNING",
  required: true,
  ...over,
});

describe("renderPreview", () => {
  it("fills known values and keeps the rest visible as the original wording", () => {
    const placeholders = [ph("product"), ph("client")];
    expect(
      renderPreview("Present {{product}} to {{client}}", placeholders, {
        product: "  Smart   Loan ",
      }),
    ).toBe("Present Smart Loan to [Name the client]");
  });

  it("formats dates and ETB amounts like the server", () => {
    const placeholders = [
      ph("due", { type: "date" }),
      ph("amount", { type: "currency" }),
    ];
    expect(
      renderPreview("{{due}} {{amount}}", placeholders, {
        due: "2027-01-05",
        amount: "1,250,000",
      }),
    ).toBe("5 Jan 2027 ETB 1,250,000");
  });
});

describe("validateValues", () => {
  it("requires planning placeholders and ignores checkout ones", () => {
    const placeholders = [
      ph("product"),
      ph("etbAmount", { fillAt: "CHECKOUT", required: false, type: "currency" }),
    ];
    expect(Object.keys(validateValues(placeholders, {}))).toEqual(["product"]);
    expect(validateValues(placeholders, { product: "x" })).toEqual({});
  });

  it("rejects impossible dates and non-whole numbers", () => {
    const placeholders = [ph("d", { type: "date" }), ph("n", { type: "number" })];
    expect(validateValues(placeholders, { d: "2027-02-30", n: "2.5" })).toEqual({
      d: "Pick a valid date",
      n: "Enter a whole number of 1 or more",
    });
  });
});

describe("ownership helpers", () => {
  it("words ownership like the guide", () => {
    expect(ownershipLabel(["SBU"], ["PS_SMEAL"])).toBe("SBU owns · PS (SMEAL) supports");
    expect(ownershipLabel(["RG", "SBU"], [])).toBe("RG and SBU jointly own");
    expect(ownershipLabel(["SBU"], ["RG", "FP"])).toBe("SBU owns · RG and FP support");
    expect(ownershipLabel(["SBU"], ["SSU"])).toBe("SBU owns · Relevant SSUs support");
  });

  it("knows whether the caller owns a task", () => {
    expect(isOwnedByCaller(["FP"], ["SBU"])).toBe(false);
    expect(isOwnedByCaller(["RG", "SBU"], ["SBU"])).toBe(true);
  });
});

describe("prefill and KPI matching", () => {
  it("prefills only what the app knows", () => {
    expect(
      prefillValues(
        [ph("sbu", { prefill: "sbuName" }), ph("year", { prefill: "planYear" })],
        { sbuName: "Amare Institute" },
      ),
    ).toEqual({ sbu: "Amare Institute" });
  });

  it("matches an assigned KPI only when exactly one name fits", () => {
    const tpl = { nameKeywords: ["proposal win"] };
    expect(
      matchAssignedKpi(tpl, [
        { kpiId: "a", name: "Proposal Win Rate" },
        { kpiId: "b", name: "Delivery rate" },
      ]),
    ).toBe("a");
    expect(
      matchAssignedKpi(tpl, [
        { kpiId: "a", name: "Proposal Win Rate" },
        { kpiId: "c", name: "SBU Proposal Win Rate" },
      ]),
    ).toBeNull();
  });

  it("reads stored values defensively", () => {
    expect(parseStoredValues('{"a":"x","b":3}')).toEqual({ a: "x" });
    expect(parseStoredValues("nope")).toEqual({});
    expect(parseStoredValues(null)).toEqual({});
  });
});
