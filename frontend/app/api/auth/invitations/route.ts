import { NextRequest, NextResponse } from "next/server";
import { getAuthCookie, getBackendUrl, backendFetch } from "@/app/lib/auth-cookie";

/** Undangan yang menunggu, lengkap dengan tautannya: `GET /auth/invitations` (admin/owner). */
export async function GET(request: NextRequest) {
  const token = await getAuthCookie();
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  const limit = new URL(request.url).searchParams.get("limit");
  const query = limit === null ? "" : `?${new URLSearchParams({ limit })}`;

  let backendResponse: Response;
  try {
    backendResponse = await backendFetch(`${getBackendUrl()}/auth/invitations${query}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
  } catch (err) {
    console.error("[/api/auth/invitations] Backend unreachable:", err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server" }, { status: 503 });
  }

  const data = await backendResponse.json().catch(() => []);
  return NextResponse.json(data, { status: backendResponse.status });
}
