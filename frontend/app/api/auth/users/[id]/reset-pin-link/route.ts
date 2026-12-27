import { NextResponse } from "next/server";
import { getAuthCookie, getBackendUrl, backendFetch } from "@/app/lib/auth-cookie";

// Account ids are UUIDs; anything else never reaches the backend path.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tautan reset PIN untuk pegawai tanpa email (halaman Pengguna):
 * `POST /auth/users/{id}/reset-pin-link`, admin/owner only. backendFetch()
 * sends the browser IP and User-Agent, so the `PIN_RESET_LINK` audit row
 * records who made the link. The body is empty for store staff, and holds the
 * PIN (and code) for an owner or admin who still needs their first PIN.
 */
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
    return NextResponse.json({ detail: "User not found" }, { status: 404 });
  }

  const body: unknown = await request.json().catch(() => ({}));
  let backendResponse: Response;
  try {
    backendResponse = await backendFetch(`${getBackendUrl()}/auth/users/${id}/reset-pin-link`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(`[/api/auth/users/${id}/reset-pin-link POST] Backend unreachable:`, err);
    return NextResponse.json({ detail: "Tidak dapat menghubungi server" }, { status: 503 });
  }

  const data = await backendResponse.json().catch(() => ({}));
  return NextResponse.json(data, { status: backendResponse.status });
}
