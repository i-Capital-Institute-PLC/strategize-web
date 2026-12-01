import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ChoosePortalPage from "./page";

const api = vi.hoisted(() => ({
  choices: ["CORPORATE", "MANAGER"] as string[],
  select: vi.fn(),
}));

vi.mock("@apollo/client", () => ({
  gql: (parts: TemplateStringsArray) => parts.join(""),
  useQuery: () => ({ data: { smealPortalOptions: api.choices } }),
  useMutation: () => [api.select],
}));

vi.mock("@/providers/AuthProvider", () => ({
  useAuthContext: () => ({ logout: vi.fn() }),
}));

describe("Choose SMEAL portal", () => {
  beforeEach(() => {
    api.choices = ["CORPORATE", "MANAGER"];
    api.select.mockReset();
  });

  it("shows both authorized portals and asks the API for the selected scope", async () => {
    api.select.mockRejectedValue(new Error("Portal access changed. Try again."));
    render(<ChoosePortalPage />);
    expect(screen.getByRole("button", { name: /Corporate \/ SMEAL/ }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Manager/ }));
    expect(api.select).toHaveBeenCalledWith({ variables: { portal: "MANAGER" } });
    expect((await screen.findByRole("alert")).textContent).toContain("Portal access changed");
  });

  it("disables the Manager card when the API finds no leadership assignment", () => {
    api.choices = ["CORPORATE"];
    render(<ChoosePortalPage />);
    const manager = screen.getByRole("button", { name: /Manager/ });
    expect(manager.hasAttribute("disabled")).toBe(true);
    fireEvent.click(manager);
    expect(api.select).not.toHaveBeenCalled();
  });
});
