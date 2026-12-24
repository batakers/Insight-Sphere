/**
 * Ritma Motion Tokens
 * ===================
 * Single source of truth for animation durations, transition recipes,
 * and animation presets across the application.
 * Values come from the approved "Token desain" board (SPEC 4.11, 20 Des 2026).
 *
 * Architecture:
 *   - `MOTION_MS` — the Ritma durations in milliseconds (for JS)
 *   - `M.duration.*` — duration classes (fast/base/slow + legacy names)
 *   - `M.ease.*` — easing classes (out for entering, in for leaving)
 *   - `M.transition.*` — property-specific transition recipes
 *   - `M.modalEnter` / `M.dropdownEnter` / etc. — animation presets
 *
 * Usage:
 *   import { M } from "@/app/lib/motion";
 *   import { cn } from "@/app/lib/utils";
 *
 *   // Right panel / modal
 *   <div className={cn("fixed inset-0 bg-black/40", M.backdropEnter)}>
 *     <div className={cn("rounded-3xl bg-bg-panel shadow-e3", M.modalEnter)}>
 *       ...
 *     </div>
 *   </div>
 *
 *   // Button hover / press
 *   <button className={cn("bg-action-ink hover:bg-action-ink/90 text-on-ink", M.transition.color)}>
 *     Simpan
 *   </button>
 *
 * Design principles:
 *   1. Three durations: 120 ms (press, hover, switch), 200 ms (tab change,
 *      tag appears), 320 ms (right panel and modal enter).
 *   2. From the reference video: the sidebar menu pill slides (leading edge
 *      360 ms, trailing edge 550 ms), cards enter one after another 70 ms
 *      apart and their content turns sharp, and KPI numbers count up in 950 ms.
 *   3. Enter with ease.out cubic-bezier(0.22, 1, 0.36, 1); leave with ease.in
 *      cubic-bezier(0.4, 0, 1, 1) at 60–70% of the enter duration.
 *   4. Reduced motion turns everything off: no blur, slide, or count-up.
 *      `app/globals.css` and `src/styles/theme.css` cut every animation and
 *      transition under `prefers-reduced-motion: reduce`.
 */

/* -------------------------------------------------------------------------
 * Ritma durations (milliseconds — for JS, e.g. count-up and pill timing)
 * -----------------------------------------------------------------------*/
export const MOTION_MS = {
  /** dur.fast — press, hover, switch. */
  fast: 120,
  /** dur.base — tab change, tag appears. */
  base: 200,
  /** dur.slow — right panel and modal enter. */
  slow: 320,
  /** dur.pill — sidebar menu pill, leading edge. */
  pillFront: 360,
  /** dur.pill — sidebar menu pill, trailing edge. */
  pillBack: 550,
  /** stagger — cards, words, and card content entering one after another. */
  stagger: 70,
  /** reveal — one word, card, or piece of content coming in. */
  reveal: 560,
  /** count — KPI number counting up. */
  count: 950,
  /** theme — the new theme spreading from its button. */
  theme: 1000,
} as const;

/** ease.out for Motion (same curve as `ease-out`). */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/* -------------------------------------------------------------------------
 * Duration tiers
 * -----------------------------------------------------------------------*/
/**
 * | Tier            | Class         | ms  | Use case                          |
 * |-----------------|---------------|-----|-----------------------------------|
 * | fast  (quick)   | duration-120  | 120 | Press, hover, switch              |
 * | base  (standard)| duration-200  | 200 | Tab change, tag appears           |
 * | slow            | duration-320  | 320 | Right panel and modal enter       |
 * | pillFront       | duration-360  | 360 | Menu pill, leading edge           |
 * | pillBack        | duration-550  | 550 | Menu pill, trailing edge          |
 * | count           | duration-950  | 950 | KPI count-up                      |
 */
export const M = {
  duration: {
    fast: "duration-120",
    base: "duration-200",
    slow: "duration-320",
    pillFront: "duration-360",
    pillBack: "duration-550",
    count: "duration-950",
    /** Legacy name → fast. */
    quick: "duration-120",
    /** Legacy name → base. */
    standard: "duration-200",
  },

  /* -----------------------------------------------------------------------
   * Easing
   * ---------------------------------------------------------------------*/
  ease: {
    /** Entering: cubic-bezier(0.22, 1, 0.36, 1). */
    out: "ease-out",
    /** Leaving: cubic-bezier(0.4, 0, 1, 1). */
    in: "ease-in",
  },

  /* -----------------------------------------------------------------------
   * Transition recipes (property-specific, avoiding transition-all)
   * ---------------------------------------------------------------------*/
  transition: {
    /** Background, border, text, ring color changes. Most common. */
    color: "transition-colors duration-120",
    /** Translate, scale, rotate, skew. Use for hover scale, press. */
    transform: "transition-transform duration-120 ease-out",
    /** Fade in/out. */
    opacity: "transition-opacity duration-200",
    /** Shadow change on hover. */
    shadow: "transition-shadow duration-120",
    /**
     * Multi-property transition. Use ONLY when multiple properties
     * change simultaneously (e.g., color + shadow + transform on hover).
     * Prefer specific properties above for better performance.
     */
    all: "transition-all duration-120",
  },

  /* -----------------------------------------------------------------------
   * Animation presets (Tailwind Animate)
   * ---------------------------------------------------------------------*/

  /**
   * Modal / Dialog entrance.
   * Standard: fade + zoom-95 + slide-up + quick duration.
   */
  modalEnter:
    "animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-4 duration-320 ease-out",

  /**
   * Modal / Dialog exit (reverse of modalEnter).
   */
  modalExit:
    "animate-out fade-out-0 zoom-out-95 slide-out-to-bottom-4 duration-200 ease-in",

  /**
   * Drawer sliding from the right (standard for detail panels).
   */
  drawerEnterRight: "animate-in slide-in-from-right duration-320 ease-out",

  /**
   * Drawer sliding from the bottom (standard for mobile sheets).
   */
  drawerEnterBottom: "animate-in slide-in-from-bottom-8 duration-320 ease-out",

  /**
   * Drawer sliding from the left (sidebar-like).
   */
  drawerEnterLeft: "animate-in slide-in-from-left duration-320 ease-out",

  /**
   * Dropdown menu / select popup entrance.
   * Anchored from top, slightly faster than modal.
   */
  dropdownEnter:
    "animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-200 ease-out",

  /**
   * Tooltip entrance. Subtle, quick.
   */
  tooltipEnter: "animate-in fade-in-0 zoom-in-95 duration-120 ease-out",

  /**
   * Popover entrance (larger than tooltip, has padding).
   */
  popoverEnter:
    "animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-200 ease-out",

  /**
   * Modal backdrop fade.
   */
  backdropEnter: "animate-in fade-in-0 duration-200 ease-out",

  /**
   * Generic fade-in reveal (standard duration).
   */
  fadeIn: "animate-in fade-in duration-200 ease-out",

  /**
   * Generic fade-in reveal (quick).
   */
  fadeInQuick: "animate-in fade-in duration-120 ease-out",

  /**
   * Toast notification entrance.
   */
  toastEnter:
    "animate-in fade-in-0 slide-in-from-top-2 duration-200 ease-out",

  /**
   * Toast notification exit.
   */
  toastExit:
    "animate-out fade-out-0 slide-out-to-top-2 duration-120 ease-in",

  /* -----------------------------------------------------------------------
   * Accordion (shadcn Radix Accordion — `data-state` driven)
   * ---------------------------------------------------------------------*/

  /**
   * Accordion content open/close.
   * Pairs with `@keyframes accordion-down/up` defined in Tailwind/theme.
   */
  accordion:
    "data-[state=open]:animate-accordion-down " +
    "data-[state=closed]:animate-accordion-up",

  /**
   * Collapsible content (generic disclosure).
   */
  collapsible:
    "data-[state=open]:animate-in data-[state=closed]:animate-out " +
    "data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 " +
    "duration-200",

  /* -----------------------------------------------------------------------
   * Slide presets (notifications, panels)
   * ---------------------------------------------------------------------*/

  slideInRight: "animate-in slide-in-from-right-4 duration-320 ease-out",
  slideInLeft: "animate-in slide-in-from-left-4 duration-320 ease-out",
  slideInTop: "animate-in slide-in-from-top-4 duration-320 ease-out",
  slideInBottom: "animate-in slide-in-from-bottom-4 duration-320 ease-out",

  /* -----------------------------------------------------------------------
   * Page transitions (route changes)
   * ---------------------------------------------------------------------*/

  /** Page enter: subtle fade + slight upward movement. */
  pageEnter:
    "animate-in fade-in slide-in-from-bottom-2 duration-320 ease-out",

  /* -----------------------------------------------------------------------
   * Emphasis animations (attention-grab)
   * ---------------------------------------------------------------------*/

  /** Pulse scale (attention to CTA). Respect reduced motion via motion-safe. */
  pulseScale: "motion-safe:animate-pulse",

  /** Shake (validation error — use sparingly). */
  shake: "motion-safe:animate-shake",

  /** Bounce (stop-sign warning). */
  bounce: "motion-safe:animate-bounce",

  /* -----------------------------------------------------------------------
   * Skeleton loading
   * ---------------------------------------------------------------------*/

  /** Shimmer effect for skeleton states. */
  shimmer: "animate-pulse motion-reduce:animate-none",

  /* -----------------------------------------------------------------------
   * Hover lift preset (card interactive)
   * ---------------------------------------------------------------------*/

  /** Card hover: small lift with the e.1 line. Compose-ready. */
  cardLift:
    "transition-[translate,box-shadow] duration-120 ease-out " +
    "hover:-translate-y-0.5 hover:shadow-e1 " +
    "motion-reduce:hover:translate-y-0",
} as const;

/* -------------------------------------------------------------------------
 * DELAY TOKENS (for stagger, sequential reveal)
 * -----------------------------------------------------------------------*/

/**
 * Tailwind delay classes — use with `animate-in`:
 *
 *   <li className={cn(M.fadeIn, DELAY[45])}>Item 2</li>
 */
export const DELAY = {
  /** 45ms — Ritma stagger unit (cards entering one after another). */
  45: "delay-45",
  /** 75ms — micro-delay. */
  75: "delay-75",
  /** 100ms */
  100: "delay-100",
  /** 150ms */
  150: "delay-150",
  /** 200ms */
  200: "delay-200",
  /** 300ms */
  300: "delay-300",
  /** 500ms */
  500: "delay-500",
  /** 700ms */
  700: "delay-700",
  /** 1000ms — slow reveal. */
  1000: "delay-1000",
} as const;

/**
 * Ritma card stagger: 45 ms apart. Written out so Tailwind can find the
 * classes in the source (a class built at runtime is never generated).
 */
export const STAGGER_DELAY = [
  "delay-0",
  "delay-45",
  "delay-90",
  "delay-135",
  "delay-180",
  "delay-225",
  "delay-270",
  "delay-315",
  "delay-360",
  "delay-405",
  "delay-450",
  "delay-495",
] as const;

/* -------------------------------------------------------------------------
 * STAGGER HELPER (generate N staggered delay values)
 * -----------------------------------------------------------------------*/

/**
 * Return `count` delay classes, 45 ms apart (Ritma stagger).
 *
 *   const delays = stagger(4);
 *   // → ["delay-0", "delay-45", "delay-90", "delay-135"]
 *
 *   items.map((item, i) => (
 *     <li className={cn(M.fadeIn, delays[i])}>...</li>
 *   ))
 *
 * Items past the 12th reuse the last delay, so long lists do not wait.
 * A custom `stepMs` builds class names at runtime; Tailwind only generates
 * them if the same class appears literally somewhere in the source.
 */
export function stagger(count: number, stepMs: number = MOTION_MS.stagger): string[] {
  return Array.from({ length: count }, (_, i) => {
    if (stepMs === MOTION_MS.stagger) {
      return STAGGER_DELAY[Math.min(i, STAGGER_DELAY.length - 1)];
    }
    return `delay-${i * stepMs}`;
  });
}

/* -------------------------------------------------------------------------
 * TIME CONSTANTS (milliseconds — for JS, not CSS)
 *
 * Use these for `setTimeout`, debounce, throttle, polling intervals, etc.
 * -----------------------------------------------------------------------*/

export const TIME = {
  /** Instant feedback (typing debounce). */
  instant: 0,

  /** 120ms — press, hover (MOTION_MS.fast). */
  micro: MOTION_MS.fast,

  /** 200ms — tab change, quick transitions (MOTION_MS.base). */
  quick: MOTION_MS.base,

  /** 320ms — panel and modal enter (MOTION_MS.slow). */
  standard: MOTION_MS.slow,

  /** 500ms — slow transition, search debounce standard. */
  slow: 500,

  /** 700ms — very slow (emphasis). */
  extraSlow: 700,

  /** 1000ms — 1 second (full second). */
  second: 1000,

  /** 3000ms — toast auto-dismiss (info). */
  toastInfo: 3000,

  /** 4000ms — toast auto-dismiss (success — default). */
  toastSuccess: 4000,

  /** 6000ms — toast auto-dismiss (warning). */
  toastWarning: 6000,

  /** Infinity — toast persists until dismissed (destructive/errors). */
  toastPersist: Infinity,

  /** 300ms — input debounce for search/typeahead. */
  debounceInput: 300,

  /** 500ms — heavy search debounce. */
  debounceSearch: 500,

  /** 1000ms — auto-save debounce. */
  debounceAutoSave: 1000,

  /** 60_000ms (1 min) — polling interval for dashboards. */
  pollDashboard: 60_000,

  /** 300_000ms (5 min) — polling interval for background sync. */
  pollBackground: 300_000,

  /** 1800_000ms (30 min) — session warning threshold. */
  sessionWarning: 1800_000,

  /** 3600_000ms (60 min) — session timeout. */
  sessionTimeout: 3600_000,
} as const;

export type DurationTier = keyof typeof M.duration;
export type TransitionRecipe = keyof typeof M.transition;
export type DelayTier = keyof typeof DELAY;
export type TimeConstant = keyof typeof TIME;
