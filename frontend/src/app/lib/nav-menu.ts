/**
 * Ritma navigation menu (SPEC 4.11, R2)
 * =====================================
 * Which pages the sidebar and the phone menu show, in which group, and with
 * which label. Access rules are NOT defined here: every item points to a
 * route in `src/app/routes.tsx`, and `buildNavMenu` keeps only the items whose
 * route allows the current role. Hiding a link is not security; the route
 * guard and the backend still enforce access.
 *
 * Pages without a route yet (Antrian, Promo, Cabang) are not listed. They join
 * the menu in the stage that builds them (SPEC 7). Until Tahap 6, "Saran
 * restok" opens the existing Prediksi stok route.
 *
 * This file has no imports, so `node --test` can load it directly.
 *
 * Usage:
 *   import { routes } from "@/app/routes";
 *   import { buildNavMenu, buildMenuSections } from "@/app/lib/nav-menu";
 *
 *   const groups = buildNavMenu(routes, role);      // desktop sidebar
 *   const sections = buildMenuSections(groups);    // phone and tablet menu
 */

/** The part of a `routes.tsx` entry the menu needs. */
export interface NavRouteLike {
  readonly id: string;
  readonly path: string;
  readonly allowedRoles?: readonly string[];
}

/** Badges a menu item may carry. Each one is fed by real data in the shell. */
export type NavBadge = "stockAlerts";

interface NavMenuItemConfig {
  readonly routeId: string;
  readonly labelKey: string;
  readonly badge?: NavBadge;
}

interface NavMenuGroupConfig {
  readonly id: NavGroupId;
  readonly labelKey: string;
  /** Beranda stands alone at the top of the sidebar without a group label. */
  readonly showLabel: boolean;
  readonly items: readonly NavMenuItemConfig[];
}

export type NavGroupId = "home" | "sales" | "stock" | "reports" | "settings";

/** Sidebar groups, approved 18 Des 2026 (SPEC 4.11). */
export const NAV_MENU_GROUPS: readonly NavMenuGroupConfig[] = [
  {
    id: "home",
    labelKey: "menu.group.home",
    showLabel: false,
    items: [{ routeId: "dashboard", labelKey: "menu.home" }],
  },
  {
    id: "sales",
    labelKey: "menu.group.sales",
    showLabel: true,
    items: [
      { routeId: "kasir", labelKey: "menu.kasir" },
      { routeId: "transactions", labelKey: "menu.transactions" },
      { routeId: "cash_management", labelKey: "menu.cash" },
    ],
  },
  {
    id: "stock",
    labelKey: "menu.group.stock",
    showLabel: true,
    items: [
      { routeId: "inventory", labelKey: "menu.inventory", badge: "stockAlerts" },
      { routeId: "stock_movement", labelKey: "menu.stock_movement" },
      { routeId: "predictions", labelKey: "menu.restock" },
    ],
  },
  {
    id: "reports",
    labelKey: "menu.group.reports",
    showLabel: true,
    items: [
      { routeId: "reports", labelKey: "menu.reports" },
      { routeId: "xai", labelKey: "menu.xai" },
      { routeId: "mlops", labelKey: "menu.mlops" },
    ],
  },
  {
    id: "settings",
    labelKey: "menu.group.settings",
    showLabel: true,
    items: [
      { routeId: "user_management", labelKey: "menu.users" },
      { routeId: "branches", labelKey: "menu.branches" },
      { routeId: "settings", labelKey: "menu.settings" },
    ],
  },
];

/**
 * Profil is open to every role (route "profile" in `routes.tsx`, R9) but is
 * not a menu group item: the sidebar reaches it through the profile row and
 * the account menu, and the phone menu shows it as the last tile.
 */
export const NAV_PROFILE = {
  id: "profile",
  path: "/profil",
  labelKey: "menu.profile",
} as const;

/** The phone and tablet menu merges the five groups into three sections. */
export const NAV_MENU_SECTIONS: readonly {
  readonly id: string;
  readonly labelKey: string;
  readonly groups: readonly NavGroupId[];
  readonly withProfile: boolean;
}[] = [
  { id: "home_sales", labelKey: "menu.section.home_sales", groups: ["home", "sales"], withProfile: false },
  { id: "stock", labelKey: "menu.group.stock", groups: ["stock"], withProfile: false },
  { id: "reports_settings", labelKey: "menu.section.reports_settings", groups: ["reports", "settings"], withProfile: true },
];

export interface NavMenuItem<R extends NavRouteLike = NavRouteLike> {
  /** Route id from `routes.tsx` (or "profile"). */
  readonly id: string;
  readonly labelKey: string;
  readonly path: string;
  readonly badge?: NavBadge;
  /** The route entry, so the caller can read its icon. Absent for Profil. */
  readonly route: R;
}

export interface NavMenuGroup<R extends NavRouteLike = NavRouteLike> {
  readonly id: NavGroupId;
  readonly labelKey: string;
  readonly showLabel: boolean;
  readonly items: readonly NavMenuItem<R>[];
}

export interface NavMenuSection<R extends NavRouteLike = NavRouteLike> {
  readonly id: string;
  readonly labelKey: string;
  readonly items: readonly (NavMenuItem<R> | NavProfileItem)[];
}

export type NavProfileItem = typeof NAV_PROFILE & { readonly route?: undefined; readonly badge?: undefined };

function isAllowed(route: NavRouteLike, role: string): boolean {
  return !route.allowedRoles || route.allowedRoles.includes(role);
}

/**
 * Menu groups for one role. Items whose route does not allow the role are
 * dropped, and so are groups left without items.
 */
export function buildNavMenu<R extends NavRouteLike>(routes: readonly R[], role: string): NavMenuGroup<R>[] {
  const byId = new Map(routes.map((route) => [route.id, route]));
  return NAV_MENU_GROUPS.map((group) => ({
    id: group.id,
    labelKey: group.labelKey,
    showLabel: group.showLabel,
    items: group.items.flatMap((item) => {
      const route = byId.get(item.routeId);
      if (!route || !isAllowed(route, role)) return [];
      return [{ id: route.id, labelKey: item.labelKey, path: route.path, badge: item.badge, route }];
    }),
  })).filter((group) => group.items.length > 0);
}

/** The phone and tablet menu sections, with Profil as the last tile. */
export function buildMenuSections<R extends NavRouteLike>(groups: readonly NavMenuGroup<R>[]): NavMenuSection<R>[] {
  return NAV_MENU_SECTIONS.map((section) => ({
    id: section.id,
    labelKey: section.labelKey,
    items: [
      ...groups.filter((group) => section.groups.includes(group.id)).flatMap((group) => group.items),
      ...(section.withProfile ? [NAV_PROFILE as NavProfileItem] : []),
    ],
  })).filter((section) => section.items.length > 0);
}

/**
 * Filter menu sections by the text typed in the phone menu search. Matches the
 * translated label, case-insensitive; empty sections are dropped.
 */
export function filterMenuSections<R extends NavRouteLike>(
  sections: readonly NavMenuSection<R>[],
  query: string,
  translate: (key: string) => string,
): NavMenuSection<R>[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...sections];
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => translate(item.labelKey).toLocaleLowerCase().includes(needle)),
    }))
    .filter((section) => section.items.length > 0);
}

/* -------------------------------------------------------------------------
 * Quick actions in the command palette (Ctrl K)
 * Each action opens a route, so it follows that route's role rule: a cashier
 * does not get "Tambah produk", and a stock manager does not get "Buka kasir".
 * -----------------------------------------------------------------------*/

export interface NavQuickActionConfig {
  readonly id: string;
  readonly routeId: string;
  readonly group: "actions" | "settings";
  readonly labelKey: string;
  readonly descriptionKey: string;
  readonly keywords: string;
  /** Added to the route path when the action opens something on that page. */
  readonly query?: string;
}

export const NAV_QUICK_ACTIONS: readonly NavQuickActionConfig[] = [
  {
    id: "add-product",
    routeId: "inventory",
    group: "actions",
    labelKey: "cmd.action.add_product",
    descriptionKey: "cmd.action.add_product_desc",
    keywords: "tambah produk baru barang inventaris add product",
    query: "?barang=baru",
  },
  {
    id: "new-sale",
    routeId: "kasir",
    group: "actions",
    labelKey: "cmd.action.new_sale",
    descriptionKey: "cmd.action.new_sale_desc",
    keywords: "kasir pos transaksi jual sale cashier",
  },
  {
    id: "view-report",
    routeId: "reports",
    group: "actions",
    labelKey: "cmd.action.view_report",
    descriptionKey: "cmd.action.view_report_desc",
    keywords: "laporan harian mingguan bulanan report analytics",
  },
  {
    id: "forecast",
    routeId: "predictions",
    group: "actions",
    labelKey: "cmd.action.forecast",
    descriptionKey: "cmd.action.forecast_desc",
    keywords: "prediksi stok ai forecast restock",
  },
  {
    id: "settings-profile",
    routeId: "profile",
    group: "settings",
    labelKey: "cmd.settings.profile",
    descriptionKey: "cmd.settings.profile_desc",
    keywords: "profil edit nama email avatar profile",
  },
  {
    id: "settings-security",
    routeId: "profile",
    group: "settings",
    labelKey: "cmd.settings.security",
    descriptionKey: "cmd.settings.security_desc",
    keywords: "keamanan password pin 2fa security login history",
  },
];

export interface NavQuickAction<R extends NavRouteLike = NavRouteLike> extends NavQuickActionConfig {
  readonly path: string;
  readonly route: R;
}

/** Quick actions whose route allows the role (same rule as the menu). */
export function buildQuickActions<R extends NavRouteLike>(routes: readonly R[], role: string): NavQuickAction<R>[] {
  const byId = new Map(routes.map((route) => [route.id, route]));
  return NAV_QUICK_ACTIONS.flatMap((action) => {
    const route = byId.get(action.routeId);
    if (!route || !isAllowed(route, role)) return [];
    return [{ ...action, path: `${route.path}${action.query ?? ""}`, route }];
  });
}

/* -------------------------------------------------------------------------
 * Phone menu state: the sheet closes whenever the page changes
 * -----------------------------------------------------------------------*/

export interface MenuSheetState {
  readonly open: boolean;
  readonly query: string;
  /** The page the state belongs to. */
  readonly pathname: string;
}

/**
 * Keep the menu sheet state in step with the current page. On a new page the
 * sheet is closed and its search cleared; on the same page the state object is
 * returned unchanged (so React can skip the update).
 */
export function syncMenuSheet(state: MenuSheetState, pathname: string): MenuSheetState {
  if (state.pathname === pathname) return state;
  return { open: false, query: "", pathname };
}

/* -------------------------------------------------------------------------
 * Branch label
 * -----------------------------------------------------------------------*/

export type BranchLabel =
  | { readonly key: "shell.branch.all" }
  | { readonly key: "shell.branch.own"; readonly params: { readonly nbr: number } }
  | { readonly key: "shell.branch.unset" };

/**
 * Which branch the label names. Roles in `allBranchRoles` (admin, owner) see
 * all branches. Every other role is bound to its own branch; without a
 * `store_nbr` the backend gives it no branch at all, so the label says the
 * branch is not set instead of "Semua cabang".
 */
export function branchLabel(
  role: string,
  storeNbr: number | null | undefined,
  allBranchRoles: readonly string[],
): BranchLabel {
  if (allBranchRoles.includes(role)) return { key: "shell.branch.all" };
  if (storeNbr !== null && storeNbr !== undefined) return { key: "shell.branch.own", params: { nbr: storeNbr } };
  return { key: "shell.branch.unset" };
}
