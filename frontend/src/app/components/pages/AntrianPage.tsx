"use client";

/**
 * Antrian (SPEC 4.8, T4-02): jobs that are paid and still have to be done, per
 * branch. Every employee of the branch moves them; admin and owner may look at
 * every branch at once.
 */
import { useState } from "react";
import { RevealGroup } from "@/app/components/motion/Reveal";
import { Card } from "@/app/components/ui/card";
import { SearchInput } from "@/app/components/ui/search-input";
import { Skeleton } from "@/app/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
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
import { EmptyNote, ErrorNote } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";
import { QueueColumns } from "../antrian/QueueColumns";
import { QueueDetail } from "../antrian/QueueDetail";
import { useQueueText } from "../antrian/useQueueText";

export function AntrianPage() {
  const { user, role } = useAuth();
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
  const columns = queueColumns(orders, { tab, query }, now);
  const noMatch = query.trim() !== "" && columns.every((column) => column.orders.length === 0);
  const facts = board
    ? [
        t("antrian.facts.today", { count: formatNumber(board.today_count) }),
        ...(board.average_minutes === null
          ? []
          : [t("antrian.facts.average", { time: text.length(board.average_minutes) })]),
        ...(board.hidden_count > 0
          ? [t("antrian.facts.hidden", { count: formatNumber(board.hidden_count) })]
          : []),
      ]
    : [];

  return (
    <div className={ANTRIAN.page}>
      <div className={cn(ANTRIAN.layout, docked && selected && ANTRIAN.layoutWithPanel)}>
        <div className={ANTRIAN.main}>
          <PageHead title={t("antrian.title")} facts={board ? <PageFacts>{facts.join(" · ")}</PageFacts> : null} />

          {isError ? (
            <ErrorNote onRetry={retry} retrying={isRetrying}>
              {t("antrian.load_error")}
            </ErrorNote>
          ) : null}

          {!board ? (
            isError ? null : (
              <div role="status" aria-label={t("antrian.loading")} className={cn(ANTRIAN.columns, "appear-late")}>
                {[0, 1, 2].map((column) => (
                  <Skeleton key={column} aria-hidden="true" className="h-48 w-full rounded-3xl" />
                ))}
              </div>
            )
          ) : orders.length === 0 ? (
            <RevealGroup>
              <Card aria-label={t("antrian.title")}>
                <EmptyNote
                  title={t("antrian.empty")}
                  action={
                    hasRole(ROLE_SETS.operational, role) ? { label: t("shell.open_kasir"), href: "/kasir" } : null
                  }
                />
              </Card>
            </RevealGroup>
          ) : (
            <Tabs value={tab} onValueChange={(value) => setTab(value as QueueTab)} className={ANTRIAN.main}>
              <TabsList value={tab} aria-label={t("antrian.tabs")}>
                {QUEUE_TABS.map((value) => (
                  <TabsTrigger key={value} value={value}>
                    {t(`antrian.tab.${value}`)} <span className={ANTRIAN.tabCount}>{formatNumber(counts[value])}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
              <SearchInput
                label={t("antrian.search")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="md:max-w-72"
              />
              <TabsContent value={tab} tabIndex={-1}>
                {noMatch ? (
                  <Card aria-label={t("antrian.title")}>
                    <EmptyNote
                      title={t("antrian.no_match")}
                      action={{
                        label: t("common.clear_filters"),
                        onClick: () => setQuery(""),
                      }}
                    />
                  </Card>
                ) : (
                  <QueueColumns
                    columns={columns}
                    now={now}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    showBranch={storeNbr === null}
                  />
                )}
              </TabsContent>
            </Tabs>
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
