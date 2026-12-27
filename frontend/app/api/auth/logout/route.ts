/**
 * POST /api/auth/logout — akhiri sesi di server, lalu hapus cookie-nya.
 *
 * Kalau server tidak mengakhiri sesinya, jawabannya 503 dan cookie-nya tetap ada. Tokennya masih
 * berlaku sampai 7 hari, jadi layar mengatakan "Belum keluar" dan orangnya bisa mencoba lagi.
 */

import { NextResponse } from "next/server";
import { backendFetch, clearAuthCookie, getAuthCookie, getBackendUrl } from "@/app/lib/auth-cookie";

async function endBackendSession(token: string): Promise<boolean> {
  try {
    const response = await backendFetch(`${getBackendUrl()}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    // 401: sesinya memang sudah berakhir.
    return response.ok || response.status === 401;
  } catch (err) {
    console.error("[/api/auth/logout] Backend unreachable:", err);
    return false;
  }
}

export async function POST() {
  const token = await getAuthCookie();
  if (token && !(await endBackendSession(token))) {
    return NextResponse.json({ detail: "Session not ended" }, { status: 503 });
  }
  const resp = NextResponse.json({ success: true }, { status: 200 });
  clearAuthCookie(resp);
  return resp;
}
