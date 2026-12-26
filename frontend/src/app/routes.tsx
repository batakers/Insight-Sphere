import {
  LayoutDashboard, 
  PackagePlus,
  Lightbulb, 
  Package, 
  BarChart3, 
  Settings,
  Receipt,
  ShoppingCart,
  Wallet,
  ArrowLeftRight,
  ClipboardCheck,
  FileSpreadsheet,
  BadgePercent,
  ListTodo,
  Printer,
  Users,
  User,
  FlaskConical,
  Store,
  Shapes,
} from "lucide-react";
import { ROLE_SETS } from "@/app/domain/constants";

export const NAV_GROUPS = [
  "main",
  "operations",
  "analytics",
  "system",
] as const;

export type NavGroup = typeof NAV_GROUPS[number];

export const routes = [
  {
    id: "dashboard",
    group: "main",
    path: "/",
    labelKey: "nav.dashboard",
    icon: LayoutDashboard,
    allowedRoles: ROLE_SETS.all,
  },
  {
    id: "kasir",
    group: "operations",
    path: "/kasir",
    labelKey: "nav.kasir",
    icon: ShoppingCart,
    layout: "fullscreen",
    allowedRoles: ROLE_SETS.operational,
  },
  {
    id: "restock",
    group: "analytics",
    path: "/saran-restok",
    labelKey: "menu.restock",
    icon: PackagePlus,
    allowedRoles: ROLE_SETS.inventoryAccess,
  },
  {
    id: "xai",
    group: "analytics",
    path: "/penjelasan-ai",
    labelKey: "menu.ai",
    icon: Lightbulb,
    allowedRoles: ROLE_SETS.adminOwner,
  },
  {
    id: "inventory",
    group: "operations",
    path: "/inventaris",
    labelKey: "nav.inventory",
    icon: Package,
    allowedRoles: ROLE_SETS.inventoryAccess,
  },
  {
    id: "transactions",
    group: "operations",
    path: "/riwayat-transaksi",
    labelKey: "nav.transactions",
    icon: Receipt,
    // A cashier sees only their own sales (`GET /transactions/history`).
    allowedRoles: ROLE_SETS.operational,
  },
  {
    id: "reports",
    group: "analytics",
    path: "/laporan",
    labelKey: "nav.reports",
    icon: BarChart3,
    allowedRoles: ROLE_SETS.inventoryAccess,
  },
  {
    id: "mlops",
    group: "analytics",
    path: "/mlops",
    labelKey: "menu.mlops",
    icon: FlaskConical,
    allowedRoles: ROLE_SETS.adminOnly,
  },
  {
    id: "cash_management",
    group: "operations",
    path: "/manajemen-kas",
    labelKey: "nav.cash_management",
    icon: Wallet,
    // The server gives a cashier only their own shifts (SPEC 4.3).
    allowedRoles: ROLE_SETS.operational,
  },
  {
    id: "stock_movement",
    group: "operations",
    path: "/pergerakan-stok",
    labelKey: "nav.stock_movement",
    icon: ArrowLeftRight,
    allowedRoles: ROLE_SETS.inventoryAccess,
  },
  {
    id: "queue",
    group: "operations",
    path: "/antrian",
    labelKey: "nav.queue",
    icon: ListTodo,
    allowedRoles: ROLE_SETS.all,
  },
  {
    id: "promo",
    group: "operations",
    path: "/promo",
    labelKey: "nav.promo",
    icon: BadgePercent,
    allowedRoles: ROLE_SETS.adminOwner,
  },
  // Opened from the header of Inventaris, not from the menu.
  {
    id: "product_import",
    group: "operations",
    path: "/inventaris/impor",
    labelKey: "nav.product_import",
    icon: FileSpreadsheet,
    allowedRoles: ROLE_SETS.inventoryAccess,
  },
  // Opened from the tab row of Inventaris, not from the menu.
  {
    id: "services",
    group: "operations",
    path: "/inventaris/layanan",
    labelKey: "nav.services",
    icon: Printer,
    allowedRoles: ROLE_SETS.inventoryAccess,
  },
  // Opened from Pergerakan stok and from an item in Inventaris, not from the menu.
  {
    id: "stock_count",
    group: "operations",
    path: "/pergerakan-stok/opname",
    labelKey: "nav.stock_count",
    icon: ClipboardCheck,
    allowedRoles: ROLE_SETS.inventoryAccess,
  },
  {
    id: "user_management",
    group: "system",
    path: "/manajemen-pengguna",
    labelKey: "nav.user_management",
    icon: Users,
    allowedRoles: ROLE_SETS.adminOnly,
  },
  {
    id: "branches",
    group: "system",
    path: "/cabang",
    labelKey: "nav.branches",
    icon: Store,
    allowedRoles: ROLE_SETS.adminOwner,
  },
  {
    id: "settings",
    group: "system",
    path: "/pengaturan",
    labelKey: "nav.settings",
    icon: Settings,
    allowedRoles: ROLE_SETS.all,
  },
  // R9: Profil is its own page for every role. The menu reaches it through
  // NAV_PROFILE (sidebar profile row, account menu, last phone tile).
  {
    id: "profile",
    group: "system",
    path: "/profil",
    labelKey: "menu.profile",
    icon: User,
    allowedRoles: ROLE_SETS.all,
  },
  // The standard shapes, only while developing. Not in the menu; a store shows "Halaman Tidak Ditemukan".
  {
    id: "catalog",
    group: "system",
    path: "/katalog",
    labelKey: "katalog.title",
    icon: Shapes,
    allowedRoles: ROLE_SETS.all,
  },
] as const;

export type RouteId = typeof routes[number]["id"];
