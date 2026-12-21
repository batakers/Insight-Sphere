/**
 * Session renewal after a PIN or 2FA change (security review R9). Next route
 * handlers only.
 *
 * The backend raises the account's session version, so every other session is
 * signed out, and answers with a new access token for the session that made
 * the change. This sets that token as the httpOnly session cookie (with the
 * route's `setAuthCookie` from `auth-cookie.ts`, the one module allowed to
 * write it) and drops it from the JSON, so the browser never sees a token.
 * Errors pass through as they are.
 */

import { NextResponse } from "next/server";

type SetSessionCookie = (response: NextResponse, accessToken: string) => void;

export function renewSessionCookie(data: unknown, status: number, setSessionCookie: SetSessionCookie): NextResponse {
  if (status < 200 || status >= 300 || !data || typeof data !== "object" || Array.isArray(data)) {
    return NextResponse.json(data ?? {}, { status });
  }
  const body: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  const token = body.access_token;
  delete body.access_token;
  delete body.token_type;
  const response = NextResponse.json(body, { status });
  if (typeof token === "string" && token) setSessionCookie(response, token);
  return response;
}
