/**
 * POST /api/auth/logout — akhiri sesi di server, lalu hapus cookie-nya.
 *
 * Cookie tetap dihapus kalau backend tidak menjawab: perangkat ini harus keluar.
 */

import { NextResponse } from "next/server";
import { backendFetch, clearAuthCookie, getAuthCookie, getBackendUrl } from "@/app/lib/auth-cookie";

export async function POST() {
  const token = await getAuthCookie();
  if (token) {
    try {
      const response = await backendFetch(`${getBackendUrl()}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      // 401: sesinya memang sudah berakhir.
      if (!response.ok && response.status !== 401) {
        console.error("[/api/auth/logout] Session not ended on the backend, status", response.status);
      }
    } catch (err) {
      console.error("[/api/auth/logout] Backend unreachable:", err);
    }
  }
  const resp = NextResponse.json({ success: true }, { status: 200 });
  clearAuthCookie(resp);
  return resp;
}
