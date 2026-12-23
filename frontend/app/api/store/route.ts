import { NextResponse } from "next/server";
import { backendFetch, getBackendUrl } from "@/app/lib/auth-cookie";

/** Nama toko untuk layar masuk: satu-satunya pengaturan yang boleh dibaca tanpa login (SPEC 4.15). */
export async function GET() {
  try {
    const response = await backendFetch(`${getBackendUrl()}/settings/public`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json({ detail: "Tidak dapat menghubungi server." }, { status: 503 });
  }
}
