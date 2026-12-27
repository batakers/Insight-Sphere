"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRestock } from "@/app/hooks/useRestock";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS, hasRole, type UserRole } from "@/app/domain/constants";
import { useBerandaSources } from "@/app/hooks/useBerandaSources";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import {
  buildBerandaView,
  buildStaleMarks,
  formatClock,
  formatFactsDate,
  greetingPeriod,
  wibMinutes,
  type BerandaAccess,
  type BerandaSources,
} from "@/app/lib/beranda-view";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { cn } from "@/app/lib/utils";
import { routes } from "@/app/routes";
import { Note } from "../Notes";
import { RevealGroup } from "../motion/Reveal";
import { AttentionCard } from "../beranda/AttentionCard";
import { BerandaHeader } from "../beranda/BerandaHeader";
import { BerandaKpiCards } from "../beranda/BerandaKpiCards";
import { BerandaErrorNote, BerandaSkeleton } from "../beranda/BerandaStates";
import { BranchHeatmapCard } from "../beranda/BranchHeatmapCard";
import { HourlyRevenueCard } from "../beranda/HourlyRevenueCard";
import { RestokCard } from "../beranda/RestokCard";
import { TopSellersCard } from "../beranda/TopSellersCard";

/** Same rule as the route guard: may this role open `path`? */
function canOpen(role: UserRole, path: string): boolean {
  const route = routes.find((entry) => entry.path === path);
  return route != null && (route.allowedRoles as readonly UserRole[]).includes(role);
}

/* The device clock, per minute, only until the API's `as_of` arrives (header before data). */
const subscribeMinute = (onChange: () => void) => {
  const id = window.setInterval(onChange, 15_000);
  return () => window.clearInterval(id);
};
const currentMinute = () => Math.floor(Date.now() / 60_000);
const noMinuteOnServer = () => null;

/**
 * Beranda (R6, SPEC 4.11). The page fetches; the cards only receive data.
 * Real data only: `GET /dashboard/beranda`, branches, cash sessions, and the
 * stock summary. Sample data appears only when `isDemoDataEnabled()`.
 */
export function DashboardPage() {
  const { user, role } = useAuth();
  const { t, lang } = useTranslation();
  const { storeNbr: scopeStore } = useBranchScope();
  const demo = isDemoDataEnabled();

  const access = useMemo<BerandaAccess>(
    () => ({
      // Not the route rule: a cashier opens the page for their own shifts, the card is about every branch.
      cash: hasRole(ROLE_SETS.adminOwner, role),
      stock: canOpen(role, "/inventaris"),
      // Not the route rule: a cashier may open the page, but `GET /transactions/`
      // (every sale) is for admin and owner only.
      transactions: hasRole(ROLE_SETS.adminOwner, role),
      reports: canOpen(role, "/laporan"),
      pos: canOpen(role, "/kasir"),
      branches: hasRole(ROLE_SETS.adminOwner, role),
    }),
    [role],
  );

  const [demoSources, setDemoSources] = useState<BerandaSources | null>(null);
  useEffect(() => {
    if (!isDemoDataEnabled()) return;
    let cancelled = false;
    void import("@/app/demo/dashboard").then(({ DEMO_DASHBOARD }) => {
      if (!cancelled) setDemoSources(DEMO_DASHBOARD);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const live = useBerandaSources(access, !demo);
  const sources = demo ? demoSources : live.sources;
  const isError = !demo && live.isError;
  // Only the panels fed by a failed source are marked; fresh data keeps its comparison.
  const stale = buildStaleMarks(
    demo
      ? {
          beranda: { failed: false, updatedAt: null },
          stock: { failed: false, updatedAt: null },
          cash: { failed: false, updatedAt: null },
          other: { failed: false, updatedAt: null },
        }
      : live.status,
    sources?.beranda.as_of ?? null,
    lang,
  );
  const isRetrying = !demo && live.isRetrying;
  // Together with the rest, so its card does not push the others down later.
  const showRestock = !demo && Boolean(user) && canOpen(role, "/saran-restok");
  const restock = useRestock(scopeStore, showRestock);
  const isLoading = demo ? demoSources == null : live.isLoading || (showRestock && !restock.advice && !restock.isError);

  const view = useMemo(() => (sources ? buildBerandaView(sources, access) : null), [sources, access]);

  const deviceMinute = useSyncExternalStore(subscribeMinute, currentMinute, noMinuteOnServer);
  const momentIso =
    sources?.beranda.as_of ?? (deviceMinute != null ? new Date(deviceMinute * 60_000).toISOString() : null);
  const momentMinutes = momentIso ? wibMinutes(momentIso) : null;
  const lastUpdated = sources ? formatClock(wibMinutes(sources.beranda.as_of), lang) : null;
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const kpiCount = 2 + (access.cash ? 1 : 0) + (access.stock ? 1 : 0);

  return (
    <div className={BERANDA.page}>
      <BerandaHeader
        name={firstName}
        period={momentMinutes != null ? greetingPeriod(Math.floor(momentMinutes / 60)) : null}
        dateLabel={momentIso ? formatFactsDate(momentIso, lang) : null}
        timeLabel={momentMinutes != null ? formatClock(momentMinutes, lang) : null}
        openBranches={view?.openBranches ?? null}
        showDemoChip={demo}
        reportHref={access.reports ? "/laporan" : null}
        refreshing={isRetrying}
      />

      {isError ? (
        <BerandaErrorNote
          lastUpdated={stale.note === "dashboard" ? lastUpdated : null}
          partial={stale.note === "partial"}
          onRetry={live.retry}
          retrying={isRetrying}
        />
      ) : null}

      {view && !isLoading && view.revenueHidden ? (
        <div className="flex flex-col gap-3 md:gap-3.5">
          <Note tone="info">{t("beranda.revenue_hidden")}</Note>
          <AttentionCard attention={view.attention} lang={lang} />
        </div>
      ) : view && !isLoading ? (
        <RevealGroup
          aria-busy={isRetrying}
          className={cn("flex flex-col gap-3 md:gap-3.5", isRetrying && BERANDA.stale)}
        >
          <BerandaKpiCards kpis={view.kpis} stale={stale} />
          <div className={BERANDA.boards}>
            <div className={BERANDA.slotHeat}>
              <BranchHeatmapCard heatmap={view.heatmap} lang={lang} />
            </div>
            <div className={cn(BERANDA.slotAttention, "flex flex-col gap-3 md:gap-3.5")}>
              {restock.advice ? <RestokCard advice={restock.advice} /> : null}
              <AttentionCard attention={view.attention} lang={lang} />
            </div>
            <div className={BERANDA.slotHourly}>
              <HourlyRevenueCard hourly={view.hourly} lang={lang} />
            </div>
            <div className={BERANDA.slotTop}>
              <TopSellersCard rows={view.topProducts} />
            </div>
          </div>
        </RevealGroup>
      ) : isError ? null : (
        <BerandaSkeleton kpiCount={kpiCount} />
      )}
    </div>
  );
}
