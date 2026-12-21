import { NextRequest, NextResponse } from "next/server";
import { backendFetch, clearAuthCookie, getAuthCookie, getBackendUrl } from "@/app/lib/auth-cookie";

// IP browser dan User-Agent untuk audit Mode Cermin ikut lewat backendFetch()
// (X-Ritma-Client-IP + rahasia proxy), bukan X-Forwarded-For dari browser.
function baseHeaders(token: string, hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  if (hasBody) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

async function forwardMirror(method: "GET" | "POST" | "DELETE", body?: unknown) {
  const token = await getAuthCookie();
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  let backendResponse: Response;
  try {
    backendResponse = await backendFetch(`${getBackendUrl()}/auth/mirror`, {
      method,
      headers: baseHeaders(token, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (err) {
    console.error(`[/api/auth/mirror ${method}] Backend unreachable:`, err);
    return NextResponse.json(
      { detail: "Tidak dapat menghubungi server" },
      { status: 503 }
    );
  }

  if (backendResponse.status === 204) {
    return new NextResponse(null, { status: 204 });
  }

  const data = await backendResponse.json().catch(() => ({}));
  const response = NextResponse.json(data, { status: backendResponse.status });
  if (backendResponse.status === 401) {
    clearAuthCookie(response);
  }
  return response;
}

export async function GET() {
  return forwardMirror("GET");
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body" }, { status: 400 });
  }
  return forwardMirror("POST", body);
}

export async function DELETE() {
  return forwardMirror("DELETE");
}