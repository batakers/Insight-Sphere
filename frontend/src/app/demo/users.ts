/**
 * Data contoh Pengguna, hanya untuk mode demo (`isDemoDataEnabled()`).
 *
 * Bentuknya sama dengan jawaban `GET /auth/users` dan daftar cabang, jadi
 * halaman memakai aturan yang sama dengan data asli. Nama cabang dan nomornya
 * sama dengan Inventaris contoh (`demo/inventaris.ts`). Email memakai domain
 * uji `example.test`.
 */
import type { BackendUserListItem } from "@/app/lib/auth-client";
import type { BranchResponse } from "@/app/lib/branch-client";

export const DEMO_USER_BRANCHES: Pick<BranchResponse, "store_nbr" | "name" | "is_active">[] = [
  "Cempaka Putih",
  "Rawamangun",
  "Pulogadung",
  "Kelapa Gading",
  "Bekasi Barat",
  "Bekasi Timur",
  "Jatinegara",
  "Matraman",
  "Pondok Kelapa",
  "Duren Sawit",
].map((name, index) => ({ store_nbr: index + 1, name, is_active: true }));

type DemoRole = BackendUserListItem["role"];

function demoUser(
  index: number,
  username: string,
  fullName: string,
  role: DemoRole,
  storeNbr: number | null,
  extra: Partial<BackendUserListItem> = {},
): BackendUserListItem {
  return {
    id: `demo-user-${index}`,
    username,
    full_name: fullName,
    role,
    store_nbr: storeNbr,
    email: `${username}@example.test`,
    phone: null,
    position: null,
    avatar_url: null,
    is_active: true,
    two_factor_enabled: false,
    ...extra,
  };
}

export const DEMO_USERS: BackendUserListItem[] = [
  demoUser(1, "raka", "Raka Pratama", "admin", null, { two_factor_enabled: true, phone: "0812 1000 2001" }),
  demoUser(2, "sari", "Sari Wulandari", "owner", null, { phone: "0812 1000 2002" }),
  demoUser(3, "dedi", "Dedi Saputra", "inventory_manager", 4),
  demoUser(4, "hadi", "Hadi Gunawan", "inventory_manager", 2),
  demoUser(5, "ayu", "Ayu Rahmawati", "cashier", 1, { phone: "0838 2000 4410" }),
  demoUser(6, "dimas", "Dimas Prasetyo", "cashier", 2),
  demoUser(7, "bayu", "Bayu Firmansyah", "cashier", 4),
  demoUser(8, "lia", "Lia Kartika", "cashier", 2, { email: null }),
  demoUser(9, "nanda", "Nanda Putri", "cashier", 5),
  demoUser(10, "fajar", "Fajar Nugroho", "cashier", 7),
  demoUser(11, "joko", "Joko Susilo", "cashier", 6, { is_active: false }),
];
