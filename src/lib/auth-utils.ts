/**
 * Authentication Utilities
 * Handles JWT token management, expiration checking, and refresh logic
 */

import { jwtDecode } from "jwt-decode";
import Cookies from "js-cookie";
import { authLogger } from "@/lib/logger";

interface JWTPayload {
  sub: string;
  email: string;
  role: string;
  smealPortal?: "SELECT" | "CORPORATE" | "MANAGER";
  iat: number;
  exp: number;
}

// Cookie configuration
export const COOKIE_OPTIONS = {
  expires: 7, // 7 days
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};

// Token will be considered "expiring soon" if less than this many minutes remain
const TOKEN_EXPIRY_THRESHOLD_MINUTES = 30;

/**
 * Get the current access token from cookies
 */
export function getAccessToken(): string | undefined {
  return Cookies.get("accessToken");
}

/**
 * Set the access token in cookies
 */
export function setAccessToken(token: string): void {
  Cookies.set("accessToken", token, COOKIE_OPTIONS);
}

/**
 * Remove the access token from cookies
 */
export function removeAccessToken(): void {
  Cookies.remove("accessToken", { path: "/" });
}

/**
 * Get the current refresh token from cookies
 */
export function getRefreshToken(): string | undefined {
  return Cookies.get("refreshToken");
}

/**
 * Set the refresh token in cookies
 */
export function setRefreshToken(token: string): void {
  Cookies.set("refreshToken", token, COOKIE_OPTIONS);
}

/**
 * Remove the refresh token from cookies
 */
export function removeRefreshToken(): void {
  Cookies.remove("refreshToken", { path: "/" });
}

/**
 * Decode a JWT token and return its payload
 */
export function decodeToken(token: string): JWTPayload | null {
  try {
    return jwtDecode<JWTPayload>(token);
  } catch (error) {
    authLogger.error("Failed to decode JWT token:", error);
    return null;
  }
}

export function isSmealManagerPortalSession(): boolean {
  const token = getAccessToken();
  const claims = token ? decodeToken(token) : null;
  return claims?.role === "SMEAL" && claims.smealPortal === "MANAGER";
}

/**
 * Check if a token is expired
 */
export function isTokenExpired(token: string): boolean {
  const payload = decodeToken(token);
  if (!payload) return true;

  const now = Date.now() / 1000; // Current time in seconds
  return payload.exp < now;
}

/**
 * Check if a token is about to expire (within threshold)
 */
export function isTokenExpiringSoon(token: string): boolean {
  const payload = decodeToken(token);
  if (!payload) return true;

  const now = Date.now() / 1000;
  const expiresIn = payload.exp - now;
  const thresholdSeconds = TOKEN_EXPIRY_THRESHOLD_MINUTES * 60;

  return expiresIn < thresholdSeconds;
}

/**
 * Get time until token expires (in seconds)
 */
export function getTokenExpiryTime(token: string): number | null {
  const payload = decodeToken(token);
  if (!payload) return null;

  const now = Date.now() / 1000;
  return Math.max(0, payload.exp - now);
}

/**
 * Get a human-readable expiry time
 */
export function getTokenExpiryDisplay(token: string): string {
  const seconds = getTokenExpiryTime(token);
  if (seconds === null) return "Unknown";

  if (seconds <= 0) return "Expired";

  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days} day${days > 1 ? "s" : ""}`;
  if (hours > 0) return `${hours} hour${hours > 1 ? "s" : ""}`;
  if (minutes > 0) return `${minutes} minute${minutes > 1 ? "s" : ""}`;
  return `${Math.floor(seconds)} seconds`;
}

/**
 * Clear both access and refresh tokens from cookies
 */
export function clearAuthTokens(): void {
  removeAccessToken();
  removeRefreshToken();
}

/**
 * Clear stored browser auth/cache state when a session is no longer valid
 */
export function clearStoredSessionState(): void {
  clearAuthTokens();
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem("auth-storage");
      sessionStorage.removeItem("strategic-period-storage");
      sessionStorage.removeItem("strategize-apollo-cache");
      localStorage.removeItem("strategize-apollo-cache-v2");
      localStorage.removeItem("strategize-cache-user-id");
      localStorage.removeItem("strategize-cache-timestamp");
    } catch {
      // Ignore storage access failures in restricted browser contexts.
    }
  }
}

interface AuthErrorLike {
  message?: string | null;
  graphQLErrors?: ReadonlyArray<{
    message?: string | null;
    extensions?: Record<string, unknown>;
  }>;
  networkError?: (Error & { statusCode?: number }) | null;
}

export function isAuthenticationErrorMessage(message?: string | null): boolean {
  if (!message) return false;
  const normalized = message.toLowerCase();
  return (
    normalized.includes("unauthorized") ||
    normalized.includes("not authenticated") ||
    normalized.includes("jwt expired") ||
    normalized.includes("session is no longer valid") ||
    normalized.includes("an access token is required") ||
    normalized.includes("account role has changed")
  );
}

export function isGetMeAuthOrMissingUserError(
  error?: AuthErrorLike | null,
): boolean {
  if (!error) return false;

  if (
    error.networkError &&
    "statusCode" in error.networkError &&
    error.networkError.statusCode === 401
  ) {
    return true;
  }

  const isMissingUserMessage = (message?: string | null) => {
    if (!message) return false;
    const normalized = message.toLowerCase();
    return (
      isAuthenticationErrorMessage(message) ||
      normalized.includes("not found") ||
      normalized.includes("no longer exists")
    );
  };

  if (
    error.graphQLErrors?.some((gqlErr) => {
      const originalStatusCode = (
        gqlErr.extensions?.originalError as { statusCode?: number } | undefined
      )?.statusCode;
      return (
        gqlErr.extensions?.code === "UNAUTHENTICATED" ||
        originalStatusCode === 401 ||
        isMissingUserMessage(gqlErr.message)
      );
    })
  ) {
    return true;
  }

  return isMissingUserMessage(error.message);
}

/**
 * Handle session expiration - clears tokens and redirects to login
 */
export function handleSessionExpired(
  message?: string,
  options?: { redirectCleanly?: boolean },
): void {
  // Check if this is an intentional logout (don't show expired message)
  if (typeof window !== "undefined") {
    const intentionalLogout = sessionStorage.getItem("intentionalLogout");
    if (intentionalLogout) {
      // User is logging out intentionally, don't show expired message
      return;
    }
  }

  clearStoredSessionState();

  // Store message to show on login page
  if (message && typeof window !== "undefined") {
    sessionStorage.setItem("authMessage", message);
  }

  // Redirect to login
  if (typeof window !== "undefined") {
    const currentPath = window.location.pathname;
    if (currentPath !== "/auth") {
      if (options?.redirectCleanly) {
        window.location.replace("/auth");
      } else {
        window.location.href = `/auth?redirect=${encodeURIComponent(
          currentPath
        )}&expired=true`;
      }
    }
  }
}

/**
 * Check token validity and handle expiration
 * Returns true if token is valid, false if expired/invalid
 */
export function validateToken(): boolean {
  const token = getAccessToken();

  if (!token) {
    authLogger.debug("No access token found");
    return false;
  }

  if (isTokenExpired(token)) {
    authLogger.warn("Access token has expired");
    handleSessionExpired("Your session has expired. Please log in again.");
    return false;
  }

  // Log warning if token is expiring soon
  if (isTokenExpiringSoon(token)) {
    const expiryDisplay = getTokenExpiryDisplay(token);
    authLogger.warn(`Token expiring soon (${expiryDisplay} remaining)`);
    // TODO: When backend supports refresh, trigger refresh here
  }

  return true;
}

/**
 * Token refresh with backend support
 * Uses the refresh token to get a new access token
 */
export async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  
  if (!refreshToken) {
    authLogger.warn("❌ No refresh token available for refresh");
    return null;
  }

  authLogger.info("🔄 Attempting to refresh access token...");

  try {
    // Use fetch instead of Apollo Client to avoid CORS issues
    // This will go through the Next.js API proxy
    const response = await fetch('/api/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: `
          mutation RefreshToken($refreshToken: String!) {
            refreshToken(refreshToken: $refreshToken) {
              accessToken
            }
          }
        `,
        variables: { refreshToken },
      }),
    });

    if (!response.ok) {
      authLogger.error("❌ Refresh request failed:", response.status, response.statusText);
      return null;
    }

    const result = await response.json();

    // A portal switch or logout may have replaced this credential in flight.
    if (getRefreshToken() !== refreshToken) return getAccessToken() ?? null;

    if (result.errors) {
      authLogger.error("❌ GraphQL errors in refresh:", result.errors);
      
      // If refresh token is invalid/expired, clear both tokens
      const errorMessage = result.errors[0]?.message || '';
      if (errorMessage.includes('invalid') || errorMessage.includes('expired')) {
        authLogger.warn("🗑️ Refresh token is invalid/expired - clearing all tokens");
        removeAccessToken();
        removeRefreshToken();
      }
      
      return null;
    }

    if (result.data?.refreshToken?.accessToken) {
      const newToken = result.data.refreshToken.accessToken;
      setAccessToken(newToken);
      authLogger.info("✅ Token refreshed successfully - new token stored");
      return newToken;
    }

    authLogger.warn("⚠️ No access token in refresh response");
    return null;
  } catch (error: any) {
    authLogger.error("❌ Failed to refresh token:", error);
    authLogger.error("Error details:", {
      message: error?.message,
      name: error?.name,
    });
    
    return null;
  }
}


/**
 * Setup automatic token expiration checking
 * Call this once when the app initializes
 */
export function setupTokenExpirationChecker(
  onExpired?: () => void
): () => void {
  const CHECK_INTERVAL_MS = 60 * 1000; // Check every minute
  let isRefreshing = false; // Prevent multiple simultaneous refresh attempts

  const intervalId = setInterval(async () => {
    const token = getAccessToken();
    if (!token) return;

    // If token is expired or expiring soon, try to refresh it
    if (isTokenExpired(token) || isTokenExpiringSoon(token)) {
      // Prevent multiple simultaneous refresh attempts
      if (isRefreshing) {
        authLogger.debug("Refresh already in progress, skipping...");
        return;
      }

      const expiryDisplay = getTokenExpiryDisplay(token);
      const status = isTokenExpired(token) ? "expired" : "expiring soon";
      authLogger.info(`Token ${status} (${expiryDisplay} remaining) - attempting refresh`);
      
      isRefreshing = true;
      
      try {
        const newToken = await refreshAccessToken();
        
        if (newToken) {
          authLogger.info("✅ Token refreshed successfully in background");
          isRefreshing = false;
        } else {
          // Refresh failed - check if we have a refresh token
          const refreshToken = getRefreshToken();
          
          if (!refreshToken) {
            authLogger.error("❌ No refresh token available - logging out");
            handleSessionExpired("Your session has expired. Please log in again.");
            onExpired?.();
            clearInterval(intervalId);
          } else {
            authLogger.warn("⚠️ Could not refresh token but refresh token exists - will retry");
            isRefreshing = false;
          }
        }
      } catch (error) {
        authLogger.error("❌ Error during token refresh:", error);
        isRefreshing = false;
        
        // Only log out if we don't have a refresh token
        const refreshToken = getRefreshToken();
        if (!refreshToken) {
          handleSessionExpired("Your session has expired. Please log in again.");
          onExpired?.();
          clearInterval(intervalId);
        }
      }
    }
  }, CHECK_INTERVAL_MS);

  // Return cleanup function
  return () => clearInterval(intervalId);
}

