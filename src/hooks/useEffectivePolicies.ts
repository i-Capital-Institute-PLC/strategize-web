"use client";

import { useContext, useEffect, useState } from "react";
import { getApolloContext } from "@apollo/client";
import { GET_EFFECTIVE_POLICIES } from "@/lib/graphql/queries/adminPolicy";

export interface EffectivePolicyItem {
  policyKey: string;
  module: string;
  label: string;
  valueType: string;
  valueJson: string;
  sourceScope: string;
  matchedScopeType: string;
  matchedRuleId?: string | null;
}

export function parseBoolPolicy(
  items: EffectivePolicyItem[] | undefined,
  key: string,
  fallback = true,
): boolean {
  const item = items?.find((p) => p.policyKey === key);
  if (!item) return fallback;
  try {
    return Boolean(JSON.parse(item.valueJson));
  } catch {
    return fallback;
  }
}

/**
 * Parses an effective STRING_ARRAY policy. Returns `null` when the policy is
 * not loaded or missing so callers keep default (visible) behavior.
 */
export function parseStringArrayPolicy(
  items: EffectivePolicyItem[] | undefined,
  key: string,
): string[] | null {
  const item = items?.find((p) => p.policyKey === key);
  if (!item) return null;
  try {
    const parsed = JSON.parse(item.valueJson);
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch {
    return null;
  }
}

export function useEffectivePolicies(employeeId?: string, kpiId?: string) {
  const apolloCtx = useContext(getApolloContext());
  const client = apolloCtx?.client;
  const [policies, setPolicies] = useState<EffectivePolicyItem[]>([]);

  useEffect(() => {
    if (!client || !employeeId) return;
    let cancelled = false;
    void client
      .query<{ effectivePolicies: EffectivePolicyItem[] }>({
        query: GET_EFFECTIVE_POLICIES,
        variables: { employeeId, kpiId },
        fetchPolicy: "network-only",
      })
      .then((res) => {
        if (!cancelled && res.data?.effectivePolicies) {
          setPolicies(res.data.effectivePolicies);
        }
      })
      .catch(() => {
        // Keep safe defaults when query is unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [client, employeeId, kpiId]);

  return policies;
}
