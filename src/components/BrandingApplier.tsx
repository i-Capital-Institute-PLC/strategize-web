"use client";

import { useContext, useEffect } from "react";
import { getApolloContext, gql } from "@apollo/client";

const GET_ORG_BRANDING = gql`
  query GetOrganizationBranding {
    organizationBranding {
      appDisplayName
      primaryColor
      logoUrl
      faviconUrl
    }
  }
`;

export function BrandingApplier() {
  const ctx = useContext(getApolloContext());
  const client = ctx?.client;

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    void client
      .query<{
        organizationBranding?: {
          appDisplayName?: string | null;
          primaryColor?: string | null;
          faviconUrl?: string | null;
        } | null;
      }>({ query: GET_ORG_BRANDING, fetchPolicy: "network-only" })
      .then((res) => {
        if (cancelled) return;
        const b = res.data?.organizationBranding;
        if (!b) return;
        if (b.primaryColor && /^#[0-9a-fA-F]{6}$/.test(b.primaryColor)) {
          document.documentElement.style.setProperty("--primary", b.primaryColor);
        }
        if (b.appDisplayName?.trim()) {
          document.title = b.appDisplayName.trim();
        }
        if (b.faviconUrl?.trim()) {
          let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
          if (!link) {
            link = document.createElement("link");
            link.rel = "icon";
            document.head.appendChild(link);
          }
          link.href = b.faviconUrl.trim();
        }
      })
      .catch(() => {
        // Keep default branding if unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [client]);

  return null;
}
