"use client";

import { useState } from "react";
import { gql, useMutation, useQuery } from "@apollo/client";
import { Building2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setAccessToken, setRefreshToken } from "@/lib/auth-utils";
import { useAuthStore } from "@/stores/authStore";
import { useOrgUnitStore } from "@/stores/orgUnitStore";
import { useTransferViewStore } from "@/stores/transferViewStore";
import { useAuthContext } from "@/providers/AuthProvider";

const OPTIONS = gql`query SmealPortalOptions { smealPortalOptions }`;
const SELECT = gql`
  mutation SelectSmealPortal($portal: SmealPortal!) {
    selectSmealPortal(portal: $portal) { accessToken refreshToken }
  }
`;

const portals = [
  { id: "CORPORATE", title: "Corporate / SMEAL", icon: Building2,
    description: "Open the corporate workspace with Super Admin access." },
  { id: "MANAGER", title: "Manager / SMEAL Unit Lead", icon: Users,
    description: "Manage KPIs, check-ins, logbooks, and approvals for your assigned unit." },
] as const;

export default function ChoosePortalPage() {
  const { logout } = useAuthContext();
  const { data, loading, error, refetch } = useQuery<{ smealPortalOptions: string[] }>(OPTIONS, { fetchPolicy: "no-cache" });
  const [select] = useMutation(SELECT, { fetchPolicy: "no-cache" });
  const [opening, setOpening] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function enter(portal: (typeof portals)[number]["id"]) {
    setOpening(portal);
    setMessage("");
    try {
      const { data: result } = await select({ variables: { portal } });
      const session = result?.selectSmealPortal;
      if (!session?.accessToken || !session?.refreshToken) throw new Error("The API did not start the portal session.");
      setAccessToken(session.accessToken);
      setRefreshToken(session.refreshToken);
      useAuthStore.getState().setUser(null);
      useOrgUnitStore.getState().clearSelection();
      useTransferViewStore.getState().clearHistorySelection();
      try {
        localStorage.removeItem("strategize-apollo-cache-v2");
        localStorage.setItem("strategize-portal-session", crypto.randomUUID());
      } catch {
        // Browser storage may be disabled. Full navigation still starts a fresh client.
      }
      window.location.replace("/dashboard");
    } catch (failure) {
      setMessage(failure instanceof Error ? failure.message : "Could not open the portal.");
      setOpening(null);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-muted/40 p-6">
      <div className="w-full max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">Choose a portal</h1>
          <Button variant="ghost" onClick={() => void logout()}>Sign out</Button>
        </div>
        {loading && <p role="status">Checking your portal access…</p>}
        {error && <div role="alert" className="space-y-2"><p>Portal access could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>}
        {data?.smealPortalOptions.length === 0 && <p>No SMEAL portal is available for this account.</p>}
        {!!data?.smealPortalOptions.length && (
          <div className="grid gap-4 sm:grid-cols-2">
            {portals.map(({ id, title, icon: Icon, description }) => {
              const available = data.smealPortalOptions.includes(id);
              return (
                <button key={id} type="button" disabled={!available || opening !== null}
                  onClick={() => void enter(id)}
                  className="flex min-h-44 flex-col items-start gap-3 rounded-xl border bg-background p-6 text-left shadow-sm transition enabled:hover:border-primary enabled:hover:shadow-md disabled:opacity-65">
                  <Icon className="h-6 w-6 text-primary" aria-hidden="true" />
                  <span className="text-lg font-semibold">{title}</span>
                  <span className="text-sm text-muted-foreground">{description}</span>
                  {!available && <span className="text-sm">Requires an active unit or department lead assignment.</span>}
                  {opening === id && <span role="status" className="text-sm">Opening portal…</span>}
                </button>
              );
            })}
          </div>
        )}
        {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      </div>
    </main>
  );
}
