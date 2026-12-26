"use client";

import { usePathname } from "next/navigation";
import { useTranslation } from "@/app/i18n";
import { tabTitle } from "@/app/lib/tab-title";

/**
 * The browser tab, in the language that was picked. The only place that writes
 * it: `metadata` is made on the server, which does not know the language.
 */
export function TabTitle() {
  const { t } = useTranslation();
  return <title>{tabTitle(usePathname(), t)}</title>;
}
