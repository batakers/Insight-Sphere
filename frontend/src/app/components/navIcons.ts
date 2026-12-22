import {
  ArrowLeftRight,
  Banknote,
  ChartColumn,
  Cpu,
  LayoutDashboard,
  Lightbulb,
  Package,
  Receipt,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Store,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * Ikon menu Ritma (papan Sidebar dan Menu HP), per id route di `routes.tsx`
 * ditambah "profile". Ikon garis tipis Lucide (SPEC 4.11).
 */
export const NAV_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  kasir: ShoppingCart,
  transactions: Receipt,
  cash_management: Banknote,
  inventory: Package,
  stock_movement: ArrowLeftRight,
  predictions: Lightbulb,
  reports: ChartColumn,
  xai: Sparkles,
  mlops: Cpu,
  branches: Store,
  user_management: Users,
  settings: SlidersHorizontal,
  profile: User,
};
