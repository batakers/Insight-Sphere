/**
 * POST /api/auth/forgot-password — proxy publik ke backend (R3, Lupa PIN).
 *
 * Backend selalu menjawab pesan yang sama, terdaftar atau tidak, supaya
 * email tidak bisa ditebak. Proxy ini meneruskan jawaban apa adanya.
 */

import { NextRequest, NextResponse } from "next/server";
import { getBackendUrl } from "@/app/lib/auth-cookie";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body" }, { status: 400 });
  }

  let backendResponse: Response;
  try {
    backendResponse = await fetch(`${getBackendUrl()}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch (err) {
    console.error("[/api/auth/forgot-password] Backend unreachable:", err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server." }, { status: 503 });
  }

  const data = await backendResponse.json().catch(() => ({}));
  return NextResponse.json(data, { status: backendResponse.status });
}
