import { NextRequest, NextResponse } from "next/server";
import { getAuthCookie, getBackendUrl, backendFetch } from "@/app/lib/auth-cookie";
import { clampHistoryLimit } from "@/app/lib/login-history-limit";

export async function GET(request: NextRequest) {
  const token = await getAuthCookie();
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const limit = clampHistoryLimit(searchParams.get("limit"));
  const failed = searchParams.get("failed") === "true";

  let backendResponse: Response;
  try {
    backendResponse = await backendFetch(
      `${getBackendUrl()}/auth/login-history?${new URLSearchParams({ limit: String(limit), failed: String(failed) })}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      }
    );
  } catch (err) {
    console.error("[/api/auth/login-history] Backend unreachable:", err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server" }, { status: 503 });
  }

  const data = await backendResponse.json().catch(() => ([]));
  return NextResponse.json(data, { status: backendResponse.status });
}
