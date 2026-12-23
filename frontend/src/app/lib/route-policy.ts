export type ShellMode = "public" | "fullscreen" | "app";

/**
 * Public pages (no session needed): sign-in, forgot PIN, invite, the
 * reset-PIN link from the email (R3), and the digital receipt (SPEC 4.9).
 */
export const PUBLIC_ROUTE_PREFIXES = ["/login", "/accept-invite", "/reset-password", "/struk"] as const;
export const FULLSCREEN_ROUTE_PREFIXES = ["/kasir"] as const;

/** The one sign-in page for every role (R3, SPEC 7 Tahap 1R). */
export const LOGIN_PATH = "/login";

/**
 * Old sign-in URLs: the portal choice (`/login/select`) and one page per
 * role (`/login/owner`, ...). `next.config.mjs` redirects them to `/login`
 * (308, query kept) before any page renders, so links and bookmarks keep
 * working. There are no pages for them; any other `/login/*` segment is 404.
 */
export const LEGACY_LOGIN_SEGMENTS = ["select", "owner", "cashier", "admin", "inventory_manager"] as const;

function normalizePathname(pathname: string): string {
  const pathOnly = pathname.split(/[?#]/, 1)[0] || "/";
  const withLeadingSlash = pathOnly.startsWith("/") ? pathOnly : `/${pathOnly}`;
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, "") : withLeadingSlash;
}

export function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  const normalizedPathname = normalizePathname(pathname);
  const normalizedPrefix = normalizePathname(prefix);

  if (normalizedPrefix === "/") {
    return normalizedPathname === "/";
  }

  return normalizedPathname === normalizedPrefix || normalizedPathname.startsWith(`${normalizedPrefix}/`);
}

export function isLoginPath(pathname: string): boolean {
  return matchesRoutePrefix(pathname, "/login");
}

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_ROUTE_PREFIXES.some((prefix) => matchesRoutePrefix(pathname, prefix));
}

export function isFullscreenPath(pathname: string): boolean {
  return FULLSCREEN_ROUTE_PREFIXES.some((prefix) => matchesRoutePrefix(pathname, prefix));
}

export function getShellMode(pathname: string): ShellMode {
  if (isPublicPath(pathname)) return "public";
  if (isFullscreenPath(pathname)) return "fullscreen";
  return "app";
}

export function shouldHydrateAuth(pathname: string): boolean {
  return !isPublicPath(pathname);
}

export function shouldHandleUnauthorizedRedirect(pathname: string): boolean {
  return !isPublicPath(pathname);
}
