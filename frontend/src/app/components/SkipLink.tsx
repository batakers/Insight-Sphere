"use client";

import { useTranslation } from "@/app/i18n";
import { Z } from "@/app/lib/elevation";
import { cn } from "@/app/lib/utils";

/**
 * SkipLink — Keyboard accessibility skip-to-content link.
 * Ref: WCAG 2.1 SC 2.4.1
 *
 * Visually hidden by default; becomes visible on keyboard focus.
 * Must be the FIRST focusable element inside the layout wrapper.
 * The target <main> must have id="main-content".
 *
 * @example
 * // In Layout.tsx (first child):
 * <SkipLink />
 * ...
 * <main id="main-content">...</main>
 */
export function SkipLink() {
  const { t } = useTranslation();

  return (
    <a
      href="#main-content"
      className={cn(
        Z.skipLink,
        "sr-only rounded-full bg-action-ink text-body font-medium text-on-ink focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:px-5 focus:py-3",
        "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
      )}
    >
      {t("common.skip_to_content")}
    </a>
  );
}
