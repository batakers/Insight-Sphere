import { NextResponse } from "next/server";
import { getAuthCookie, getBackendUrl, backendFetch } from "@/app/lib/auth-cookie";

// Invite ids are UUIDs; anything else never reaches the backend path.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tautan undangan pemilik atau admin yang masih menunggu, setelah PIN: `POST /auth/invitations/{id}/link`. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const token = await getAuthCookie();
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ detail: "Invite not found" }, { status: 404 });
  }

  const body: unknown = await request.json().catch(() => ({}));
  let backendResponse: Response;
  try {
    backendResponse = await backendFetch(`${getBackendUrl()}/auth/invitations/${id}/link`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(`[/api/auth/invitations/${id}/link POST] Backend unreachable:`, err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server" }, { status: 503 });
  }

  const data = await backendResponse.json().catch(() => ({}));
  return NextResponse.json(data, { status: backendResponse.status });
}
