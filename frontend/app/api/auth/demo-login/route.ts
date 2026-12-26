import { NextRequest, NextResponse } from "next/server";
import { backendFetch, getBackendUrl } from "@/app/lib/auth-cookie";
import { completeSignIn } from "@/app/lib/auth-session";

/** Masuk tanpa PIN sebagai akun demo (SPEC 4.14). Di database toko, backend menjawab 404. */
export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null);

  let response: Response;
  try {
    response = await backendFetch(`${getBackendUrl()}/auth/demo-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error("[/api/auth/demo-login] Backend unreachable:", err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server." }, { status: 503 });
  }

  const data = (await response.json().catch(() => ({}))) as { access_token?: string; detail?: unknown };
  if (!response.ok || !data.access_token) {
    return NextResponse.json({ detail: data.detail ?? "Login gagal" }, { status: response.ok ? 502 : response.status });
  }
  return completeSignIn({ access_token: data.access_token }, "/api/auth/demo-login");
}
