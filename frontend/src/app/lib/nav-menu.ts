/**
 * Ritma navigation menu (SPEC 4.11, R2)
 * =====================================
 * Which pages the menu (sidebar, tablet drawer, phone bar) shows, in which group, and with
 * which label. Access rules are NOT defined here: every item points to a
 * route in `src/app/routes.tsx`, and `buildNavMenu` keeps only the items whose
 * route allows the current role. Hiding a link is not security; the route
 * guard and the backend still enforce access.
 *
 * This file has no imports, so `node --test` can load it directly.
 *
 * Usage:
 *   import { routes } from "@/app/routes";
 *   import { buildNavMenu } from "@/app/lib/nav-menu";
 *
 *   const groups = buildNavMenu(routes, role);
 */

/** The part of a `routes.tsx` entry the menu needs. */
export interface NavRouteLike {
  readonly id: string;
  readonly path: string;
  readonly allowedRoles?: readonly string[];
  readonly layout?: string;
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
      { routeId: "queue", labelKey: "menu.queue" },
      { routeId: "promo", labelKey: "menu.promo" },
    ],
  },
  {
    id: "stock",
    labelKey: "menu.group.stock",
    showLabel: true,
    items: [
      { routeId: "inventory", labelKey: "menu.inventory", badge: "stockAlerts" },
      { routeId: "stock_movement", labelKey: "menu.stock_movement" },
      { routeId: "restock", labelKey: "menu.restock" },
    ],
  },
  {
    id: "reports",
    labelKey: "menu.group.reports",
    showLabel: true,
    items: [
      { routeId: "reports", labelKey: "menu.reports" },
      { routeId: "xai", labelKey: "menu.ai" },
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
 * not a menu group item: the profile row and the account menu open it.
 */
export const NAV_PROFILE = {
  id: "profile",
  path: "/profil",
  labelKey: "menu.profile",
} as const;

export interface NavMenuItem<R extends NavRouteLike = NavRouteLike> {
  /** Route id from `routes.tsx`. */
  readonly id: string;
  readonly labelKey: string;
  readonly path: string;
  readonly badge?: NavBadge;
  /** The route entry. */
  readonly route: R;
}

export interface NavMenuGroup<R extends NavRouteLike = NavRouteLike> {
  readonly id: NavGroupId;
  readonly labelKey: string;
  readonly showLabel: boolean;
  readonly items: readonly NavMenuItem<R>[];
}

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

/* -------------------------------------------------------------------------
 * Phone bar: the same menu as at most five tabs
 * -----------------------------------------------------------------------*/

export type PhoneTabId = Exclude<NavGroupId, "settings"> | "more";

export interface PhoneTab<R extends NavRouteLike = NavRouteLike> {
  readonly id: PhoneTabId;
  readonly labelKey: string;
  readonly items: readonly NavMenuItem<R>[];
}

/**
 * One tab per menu group; it opens the first page of the group. A group with
 * one page carries the name of that page. Kasir is left out: it is a full
 * screen without this bar, with its own button in the top bar. Pengaturan
 * becomes "Lainnya", which is always there: the account and dark mode live in it too.
 */
export function buildPhoneTabs<R extends NavRouteLike>(menu: readonly NavMenuGroup<R>[]): PhoneTab<R>[] {
  const tabs = menu.flatMap(({ id, labelKey, items }): PhoneTab<R>[] => {
    if (id === "settings") return [];
    const pages = items.filter((item) => item.route.layout !== "fullscreen");
    return [{ id, labelKey: pages.length === 1 ? pages[0].labelKey : labelKey, items: pages }];
  });
  const more = menu.find((group) => group.id === "settings")?.items ?? [];
  return [...tabs, { id: "more", labelKey: "menu.group.more", items: more }];
}

/** The tab of the open page. Profil has no menu item, but opens from "Lainnya". */
export function phoneTabOf(tabs: readonly PhoneTab[], routeId: string | null): PhoneTabId | null {
  if (routeId === NAV_PROFILE.id) return "more";
  return tabs.find((tab) => tab.items.some((item) => item.id === routeId))?.id ?? null;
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
 * Phone drawer state: the drawer closes whenever the page changes
 * -----------------------------------------------------------------------*/

export interface MenuSheetState {
  readonly open: boolean;
  /** The page the state belongs to. */
  readonly pathname: string;
}

/**
 * Keep the drawer state in step with the current page. On a new page the drawer
 * is closed; on the same page the state object is returned unchanged (so React
 * can skip the update).
 */
export function syncMenuSheet(state: MenuSheetState, pathname: string): MenuSheetState {
  if (state.pathname === pathname) return state;
  return { open: false, pathname };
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
