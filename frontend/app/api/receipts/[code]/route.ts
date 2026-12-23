import { NextResponse } from "next/server";
import { backendFetch, getBackendUrl } from "@/app/lib/auth-cookie";

/** Struk digital untuk pembeli, tanpa login (SPEC 4.9). Jawabannya tidak disimpan di mana pun. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const response = await backendFetch(`${getBackendUrl()}/receipts/${encodeURIComponent(code)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status, headers });
  } catch {
    return NextResponse.json({ detail: "Tidak dapat menghubungi server." }, { status: 503, headers });
  }
}
