/**
 * Finishing a sign-in on the server (Next route handlers only).
 *
 * Both `/api/auth/login` (accounts without 2FA) and
 * `/api/auth/login/verify-2fa` (after the code) end the same way: as soon as
 * the backend issued an access token, the httpOnly session cookie is set.
 * The profile is fetched with the fresh token for convenience; if that fails,
 * the answer is still a success with `{ user: null }` and the browser loads
 * `/auth/me` itself. The sign-in (and a used backup code) is never thrown
 * away because of the profile call. The browser never sees the token.
 */

import { NextResponse } from "next/server";
import { getBackendUrl, setAuthCookie } from "@/app/lib/auth-cookie";
import { signedInBody } from "@/app/lib/sign-in";

/** Profile for a fresh access token, or null when it could not be loaded. */
async function fetchProfile(accessToken: string, logLabel: string): Promise<unknown | null> {
  try {
    const response = await fetch(`${getBackendUrl()}/auth/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    if (!response.ok) {
      console.error(`[${logLabel}] /auth/me answered ${response.status}; the browser will load the profile`);
      return null;
    }
    return await response.json();
  } catch (err) {
    console.error(`[${logLabel}] /auth/me fetch failed; the browser will load the profile:`, err);
    return null;
  }
}

export async function completeSignIn(accessToken: string, logLabel: string): Promise<NextResponse> {
  const profile = await fetchProfile(accessToken, logLabel);
  const response = NextResponse.json(signedInBody(profile), { status: 200 });
  setAuthCookie(response, accessToken);
  return response;
}
