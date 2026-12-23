/**
 * Akun demo untuk pengunjung (SPEC 4.14). Nilainya sama dengan
 * `backend/domains/identity/demo.py`; PIN-nya bukan rahasia.
 */
export const DEMO_ROLES = ["owner", "cashier", "inventory_manager"] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];

/** Atasan yang bisa menyetujui diskon dan refund di semua cabang demo. */
export const DEMO_APPROVER = "demo_pemilik";
export const DEMO_PIN = "2468";
