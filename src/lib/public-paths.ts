/** Pages that must stay reachable without signing in (legal pages linked from Google OAuth). */
export const PUBLIC_PAGE_PATHS = ["/privacy", "/terms"] as const;

export const isPublicPagePath = (pathname: string): boolean =>
  PUBLIC_PAGE_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
