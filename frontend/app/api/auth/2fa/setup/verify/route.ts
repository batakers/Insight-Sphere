import { NextRequest, NextResponse } from "next/server";
import { getAuthCookie, getBackendUrl, backendFetch, setSignInCookies } from "@/app/lib/auth-cookie";
import { renewSessionCookie } from "@/app/lib/session-renewal";

export async function POST(request: NextRequest) {
  const token = await getAuthCookie();
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body" }, { status: 400 });
  }

  let backendResponse: Response;
  try {
    backendResponse = await backendFetch(`${getBackendUrl()}/auth/2fa/setup/verify`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error("[/api/auth/2fa/setup/verify] Backend unreachable:", err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server" }, { status: 503 });
  }

  const data = await backendResponse.json().catch(() => ({}));
  // PIN or 2FA changed: other sessions are signed out, this one gets the new token as its cookie.
  return renewSessionCookie(data, backendResponse.status, setSignInCookies);
}
