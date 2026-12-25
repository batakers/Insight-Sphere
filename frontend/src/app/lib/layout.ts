/** Width of the desktop sidebar: 76 px with icons only, 248 px when it opens over the page. */
export const LAYOUT_CLASS = {
  sidebarExpanded: "w-62",
  sidebarCollapsed: "w-19",
} as const;

/*
 * `viewport-fit=cover` lets the page run under the notch and the rounded
 * corners. Horizontal padding is the usual padding or the notch inset,
 * whichever is larger (landscape phones).
 */
const SAFE_X = "pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))]";

export const SAFE_AREA = {
  /** 16 px sides, or the notch inset. */
  x: SAFE_X,
  /** Page and top bar sides: 16 / 24 / 32 px. */
  page:
    `${SAFE_X} md:pl-[max(1.5rem,env(safe-area-inset-left,0px))] md:pr-[max(1.5rem,env(safe-area-inset-right,0px))] ` +
    "lg:pl-[max(2rem,env(safe-area-inset-left,0px))] lg:pr-[max(2rem,env(safe-area-inset-right,0px))]",
  /** Fullscreen shell (Kasir): all four insets around the page. */
  all:
    "pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] " +
    "pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]",
} as const;
