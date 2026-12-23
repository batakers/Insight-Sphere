import {
  ArrowLeftRight,
  BadgePercent,
  Banknote,
  ChartColumn,
  LayoutDashboard,
  ListTodo,
  Package,
  Receipt,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  User,
  Users,
  type LucideIcon,
  PackagePlus,
  Lightbulb,
  FlaskConical,
} from "lucide-react";

/**
 * Ikon menu Ritma (papan Sidebar), per id route di `routes.tsx`
 * ditambah "profile". Ikon garis tipis Lucide (SPEC 4.11).
 */
export const NAV_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  kasir: ShoppingCart,
  transactions: Receipt,
  cash_management: Banknote,
  queue: ListTodo,
  promo: BadgePercent,
  inventory: Package,
  restock: PackagePlus,
  stock_movement: ArrowLeftRight,
  reports: ChartColumn,
  xai: Lightbulb,
  mlops: FlaskConical,
  branches: Store,
  user_management: Users,
  settings: SlidersHorizontal,
  profile: User,
};
