/**
 * Session renewal after a PIN or 2FA change (security review R9). Next route
 * handlers only.
 *
 * The backend raises the account's session version, so every other session is
 * signed out, and answers with a new access token for the session that made
 * the change, plus a new device token. This sets them as httpOnly cookies (with
 * the route's `setSignInCookies` from `auth-cookie.ts`, the one module allowed to
 * write them) and drops them from the JSON, so the browser never sees a token.
 * Errors pass through as they are.
 */

import { NextResponse } from "next/server";

/** What the backend issues after a sign-in, a new PIN, or a 2FA change. */
export interface IssuedTokens {
  accessToken: string;
  deviceToken?: string;
}

type SetCookies = (response: NextResponse, tokens: IssuedTokens) => void;

export function renewSessionCookie(data: unknown, status: number, setCookies: SetCookies): NextResponse {
  if (status < 200 || status >= 300 || !data || typeof data !== "object" || Array.isArray(data)) {
    return NextResponse.json(data ?? {}, { status });
  }
  const body: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  const { access_token: token, device_token: device } = body;
  delete body.access_token;
  delete body.token_type;
  delete body.device_token;
  const response = NextResponse.json(body, { status });
  if (typeof token === "string" && token) {
    setCookies(response, { accessToken: token, deviceToken: typeof device === "string" ? device : undefined });
  }
  return response;
}
