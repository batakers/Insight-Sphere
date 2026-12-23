"use client";

/**
 * Antrian (SPEC 4.8, T4-02): jobs that are paid and still have to be done, per
 * branch. Every employee of the branch moves them; admin and owner may look at
 * every branch at once.
 */
import { useState } from "react";
import { Search } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { useNow } from "@/app/hooks/useNow";
import { useManualMessage, useQueueBoard, useQueueMove } from "@/app/hooks/useQueue";
import { useTranslation } from "@/app/i18n";
import { ANTRIAN } from "@/app/lib/antrian-ui";
import { QUEUE_TABS, queueColumns, queueCounts, type QueueTab } from "@/app/lib/antrian-view";
import { formatNumber } from "@/app/lib/format";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { DockedPanel } from "../DockedPanel";
import { QueueColumns } from "../antrian/QueueColumns";
import { QueueDetail } from "../antrian/QueueDetail";
import { useQueueText } from "../antrian/useQueueText";

export function AntrianPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const docked = useBreakpoint("xl");
  const { storeNbr } = useBranchScope();
  const { board, isError, isRetrying, retry } = useQueueBoard(storeNbr, Boolean(user));
  const move = useQueueMove();
  const noteManualMessage = useManualMessage();
  const now = useNow();
  const text = useQueueText(now);

  const [tab, setTab] = useState<QueueTab>("open");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const orders = board?.items ?? [];
  const counts = queueCounts(orders, now);
  const selected = orders.find((order) => order.id === selectedId) ?? null;
  const facts = board
    ? [
        t("antrian.facts.today", { count: formatNumber(board.today_count) }),
        ...(board.average_minutes === null
          ? []
          : [t("antrian.facts.average", { time: text.length(board.average_minutes) })]),
      ]
    : [];

  return (
    <div className={ANTRIAN.page}>
      <div className={cn(ANTRIAN.layout, docked && selected && ANTRIAN.layoutWithPanel)}>
        <div className={ANTRIAN.main}>
          <div className={ANTRIAN.header}>
            <div className="min-w-0">
              <h1 className={ANTRIAN.title}>{t("antrian.title")}</h1>
              {board ? <p className={ANTRIAN.facts}>{facts.join(" · ")}</p> : null}
            </div>
          </div>

          {isError ? (
            <div role="alert" className={ANTRIAN.formError}>
              <span className="min-w-0 flex-1">{t("antrian.load_error")}</span>
              <button type="button" onClick={retry} disabled={isRetrying} className={ANTRIAN.outlineButton}>
                {t("antrian.retry")}
              </button>
            </div>
          ) : null}

          {orders.length > 0 ? (
            <>
              <div role="group" aria-label={t("antrian.tabs")} className={ANTRIAN.tabs}>
                {QUEUE_TABS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={tab === value}
                    onClick={() => setTab(value)}
                    className={cn(ANTRIAN.tab, tab === value && ANTRIAN.tabActive)}
                  >
                    {t(`antrian.tab.${value}`)} <span className={ANTRIAN.tabCount}>{formatNumber(counts[value])}</span>
                  </button>
                ))}
              </div>
              <div className={ANTRIAN.filters}>
                <label className={ANTRIAN.search}>
                  <Search className="size-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">{t("antrian.search")}</span>
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t("antrian.search")}
                    enterKeyHint="search"
                    autoComplete="off"
                    className={ANTRIAN.searchInput}
                  />
                </label>
              </div>
            </>
          ) : null}

          {!board ? (
            isError ? null : (
              <div role="status" aria-label={t("antrian.loading")} className={ANTRIAN.columns}>
                {[0, 1, 2].map((column) => (
                  <span key={column} aria-hidden="true" className={cn(ANTRIAN.skeletonBlock, "h-48 w-full")} />
                ))}
              </div>
            )
          ) : orders.length === 0 ? (
            <section aria-label={t("antrian.title")} className={ANTRIAN.card}>
              <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                {t("antrian.empty")}
              </p>
            </section>
          ) : (
            <QueueColumns
              columns={queueColumns(orders, { tab, query }, now)}
              now={now}
              selectedId={selectedId}
              onSelect={setSelectedId}
              showBranch={storeNbr === null}
            />
          )}
        </div>

        <DockedPanel open={selected != null} docked={docked} onClose={() => setSelectedId(null)}>
          {(frame) =>
            selected ? (
              <QueueDetail
                key={selected.id}
                order={selected}
                now={now}
                move={move}
                onManualMessage={(id, kind) => void noteManualMessage(id, kind)}
                onClose={() => setSelectedId(null)}
                {...frame}
              />
            ) : null
          }
        </DockedPanel>
      </div>
    </div>
  );
}
