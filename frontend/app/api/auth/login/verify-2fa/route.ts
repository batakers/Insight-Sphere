/**
 * POST /api/auth/login/verify-2fa — langkah 2 masuk untuk akun ber-2FA (R3).
 *
 * Flow:
 *   1. Client POST JSON { challenge_token, code } (code: 6 angka authenticator
 *      atau 8 karakter kode cadangan).
 *   2. Forward ke backend /auth/login/verify-2fa.
 *   3a. Sukses { access_token } → ambil profil, set cookie httpOnly, balas
 *       { user } (sama dengan /api/auth/login, lewat completeSignIn).
 *   3b. Gagal → teruskan status dan detail (401 kode salah atau challenge
 *       kedaluwarsa, 400 alur tidak valid, 429 terlalu sering) dan hapus cookie.
 *
 * Challenge token tidak disimpan di cookie: masa berlakunya 5 menit dan hanya
 * dipakai sekali di halaman /login.
 */

import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookie, getBackendUrl, backendFetch } from "@/app/lib/auth-cookie";
import { completeSignIn } from "@/app/lib/auth-session";

interface VerifyRequestBody {
  challenge_token?: unknown;
  code?: unknown;
}

export async function POST(request: NextRequest) {
  let body: VerifyRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body" }, { status: 400 });
  }

  const challengeToken = typeof body.challenge_token === "string" ? body.challenge_token : "";
  const code = typeof body.code === "string" ? body.code : "";
  if (!challengeToken || !code) {
    return NextResponse.json(
      { detail: "challenge_token dan code wajib diisi" },
      { status: 422 }
    );
  }

  let backendResponse: Response;
  try {
    backendResponse = await backendFetch(`${getBackendUrl()}/auth/login/verify-2fa`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ challenge_token: challengeToken, code }),
    });
  } catch (err) {
    console.error("[/api/auth/login/verify-2fa] Backend unreachable:", err);
    return NextResponse.json(
      { detail: "Tidak dapat menghubungi server. Periksa koneksi Anda." },
      { status: 503 }
    );
  }

  const data = (await backendResponse.json().catch(() => ({}))) as {
    access_token?: string;
    device_token?: string | null;
    detail?: unknown;
  };

  if (!backendResponse.ok || !data.access_token) {
    const errorResp = NextResponse.json(
      { detail: data.detail || "Verifikasi 2FA gagal" },
      { status: backendResponse.ok ? 502 : backendResponse.status }
    );
    clearAuthCookie(errorResp);
    return errorResp;
  }

  return completeSignIn(
    { access_token: data.access_token, device_token: data.device_token },
    "/api/auth/login/verify-2fa",
  );
}
