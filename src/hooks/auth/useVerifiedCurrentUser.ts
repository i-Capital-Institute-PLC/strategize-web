"use client";

import { useEffect } from "react";
import { useQuery } from "@apollo/client";
import { GET_ME } from "@/lib/graphql/queries/auth";
import {
  clearAuthTokens,
  handleSessionExpired,
  isGetMeAuthOrMissingUserError,
} from "@/lib/auth-utils";
import { useAuthStore } from "@/stores";

export function useVerifiedCurrentUser() {
  const { data, loading, error } = useQuery(GET_ME, {
    fetchPolicy: "network-only",
  });
  const setUser = useAuthStore((state) => state.setUser);
  const setLoading = useAuthStore((state) => state.setLoading);
  const logout = useAuthStore((state) => state.logout);

  const shouldRedirectToAuth =
    !loading &&
    (isGetMeAuthOrMissingUserError(error) || (!error && !data?.me));

  useEffect(() => {
    setLoading(loading);
    if (data?.me) {
      setUser(data.me);
      return;
    }
    if (shouldRedirectToAuth) {
      logout();
      clearAuthTokens();
      handleSessionExpired(
        "Session is no longer valid. Please sign in again.",
        { redirectCleanly: true },
      );
    }
  }, [data, loading, setLoading, setUser, logout, shouldRedirectToAuth]);

  return {
    data,
    loading,
    error,
    shouldRedirectToAuth,
  };
}
