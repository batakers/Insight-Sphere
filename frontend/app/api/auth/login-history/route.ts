import { NextRequest, NextResponse } from "next/server";
import { getAuthCookie, getBackendUrl } from "@/app/lib/auth-cookie";

/** Backend accepts 1-100 (default 10); only a whole number is forwarded. */
function clampHistoryLimit(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed)) return 20;
  return Math.min(100, Math.max(1, parsed));
}

export async function GET(request: NextRequest) {
  const token = await getAuthCookie();
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const limit = clampHistoryLimit(searchParams.get("limit"));

  let backendResponse: Response;
  try {
    backendResponse = await fetch(
      `${getBackendUrl()}/auth/login-history?${new URLSearchParams({ limit: String(limit) })}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        cache: "no-store",
      }
    );
  } catch (err) {
    console.error("[/api/auth/login-history] Backend unreachable:", err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server" }, { status: 503 });
  }

  const data = await backendResponse.json().catch(() => ([]));
  return NextResponse.json(data, { status: backendResponse.status });
}
