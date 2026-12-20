/**
 * POST /api/auth/login — Proxy ke backend `/auth/login`.
 *
 * Flow:
 *   1. Client POST JSON { username, pin }
 *   2. Next route convert ke form-urlencoded (FastAPI OAuth2PasswordRequestForm)
 *   3. Forward ke backend /auth/login
 *   4a. Backend return { access_token, token_type } → set httpOnly cookie,
 *       return { user: UserResponse } (fetched dari /auth/me dengan fresh token)
 *   4b. Backend return { requires_2fa, challenge_token } → forward ke client
 *       TANPA set cookie (auth belum selesai). Langkah 2 ada di
 *       /api/auth/login/verify-2fa.
 *   4c. Backend 401/other error → forward error + clear cookie (jaga-jaga)
 */

import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookie, getBackendUrl } from "@/app/lib/auth-cookie";
import { completeSignIn } from "@/app/lib/auth-session";

interface LoginRequestBody {
  username: string;
  pin: string;
}

interface BackendLoginSuccess {
  access_token: string;
  token_type: string;
}

interface Backend2FAChallenge {
  requires_2fa: true;
  challenge_token: string;
  message?: string;
}

type BackendLoginResponse = BackendLoginSuccess | Backend2FAChallenge;

export async function POST(request: NextRequest) {
  let body: LoginRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.username || !body.pin) {
    return NextResponse.json(
      { detail: "username dan pin wajib diisi" },
      { status: 422 }
    );
  }

  // FastAPI OAuth2PasswordRequestForm expects form-urlencoded.
  const formData = new URLSearchParams();
  formData.append("username", body.username);
  formData.append("password", body.pin);
  formData.append("grant_type", "password");

  // The browser's user agent goes to the login history ("Chrome · Windows" on
  // Profil, R9); without it the backend only sees the Next server's fetch.
  const userAgent = request.headers.get("user-agent");
  const forwardedUserAgent: Record<string, string> = userAgent ? { "User-Agent": userAgent } : {};

  let backendResponse: Response;
  try {
    backendResponse = await fetch(`${getBackendUrl()}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        ...forwardedUserAgent,
      },
      body: formData.toString(),
      // IP klien belum diteruskan: backend masih melihat alamat server Next.
      // Itu urusan PR keamanan tersendiri (SPEC 3, "Batas percobaan login").
    });
  } catch (err) {
    console.error("[/api/auth/login] Backend unreachable:", err);
    return NextResponse.json(
      { detail: "Tidak dapat menghubungi server. Periksa koneksi Anda." },
      { status: 503 }
    );
  }

  // Non-JSON error pages (proxy 502, crash) must not throw here.
  const data = (await backendResponse.json().catch(() => ({}))) as BackendLoginResponse & {
    detail?: string;
  };

  // Case 4c: auth failure. Clear cookie as safety + forward error.
  if (!backendResponse.ok) {
    const errorResp = NextResponse.json(
      { detail: data.detail || "Login gagal" },
      { status: backendResponse.status }
    );
    clearAuthCookie(errorResp);
    return errorResp;
  }

  // Case 4b: 2FA required — forward challenge, DON'T set cookie.
  if ("requires_2fa" in data && data.requires_2fa) {
    return NextResponse.json(
      {
        requires_2fa: true,
        challenge_token: data.challenge_token,
        message: data.message,
      },
      { status: 200 }
    );
  }

  // Case 4a: success — fetch user profile dengan fresh token, then set cookie.
  // Sama dengan akhir langkah 2FA (verify-2fa/route.ts).
  return completeSignIn((data as BackendLoginSuccess).access_token, "/api/auth/login");
}
