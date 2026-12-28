"use client";

/**
 * Promo (SPEC 4.1 and 4.8, Tahap 4): cuts that the cashier takes by itself, for
 * items, categories, or services, in every branch or some, on a WIB schedule.
 * Admin and owner only.
 */
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { SearchInput } from "@/app/components/ui/search-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { useActiveBranches } from "@/app/hooks/useBranchName";
import { usePromoChoices } from "@/app/hooks/usePromoChoices";
import { usePromo, usePromoActions, usePromoList } from "@/app/hooks/usePromos";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { paginate } from "@/app/lib/inventaris-view";
import { filterPromos, formatWib, nextStart, PROMO_TABS, promoCounts, type PromoTab } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { DockedPanel } from "../DockedPanel";
import { ListCard } from "../ListCard";
import { EmptyNote, ErrorNote } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";
import { PromoDetail } from "../promo/PromoDetail";
import { PromoForm } from "../promo/PromoForm";
import { PromoRows } from "../promo/PromoRows";

export function PromoPage() {
  const { user } = useAuth();
  const { t, lang } = useTranslation();
  const docked = useBreakpoint("xl");
  const { list, isError, isRetrying, retry } = usePromoList(Boolean(user));
  const branches = useActiveBranches(Boolean(user));
  const { save, stop } = usePromoActions();

  const [tab, setTab] = useState<PromoTab>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  /** "new", the promo that is being changed, or closed. The number starts every opening with a fresh form. */
  const [editor, setEditor] = useState<{ id: string | "new"; number: number } | null>(null);

  const promos = useMemo(() => list?.items ?? [], [list]);
  const counts = promoCounts(promos);
  const slice = paginate(filterPromos(promos, { tab, query }), page);
  const selected = promos.find((promo) => promo.id === selectedId) ?? null;
  const { whole, isError: wholeFailed, isRetrying: wholeRetrying, retry: retryWhole } = usePromo(selected?.id ?? null);
  // Only the whole promo can fill the form: the list has the first item of each.
  const edited = editor && whole?.id === editor.id ? whole : null;
  const formOpen = editor != null && (editor.id === "new" || edited != null);
  const choices = usePromoChoices(formOpen);
  const next = nextStart(promos);

  const openForm = (id: string | "new") => {
    setSavedId(null);
    if (id === "new") setSelectedId(null);
    setEditor((current) => ({ id, number: (current?.number ?? 0) + 1 }));
  };
  const close = () => {
    setSavedId(null);
    if (editor) setEditor(null);
    else setSelectedId(null);
  };
  const branchText = (storeNbrs: readonly number[]) => {
    if (storeNbrs.length === 0) return t("promo.everywhere");
    if (storeNbrs.length > 1) return t("promo.branch_count", { count: storeNbrs.length });
    const only = branches?.find((branch) => branch.store_nbr === storeNbrs[0]);
    return only?.name ?? t("shell.branch.own", { nbr: storeNbrs[0] });
  };
  const loading = !list && !isError;
  const sample = [t("promo.facts.running", { count: 2 }), t("promo.facts.month", { amount: formatRupiah(100_000) })].join(" · ");
  const facts = list
    ? [
        t("promo.facts.running", { count: formatNumber(counts.running) }),
        t("promo.facts.month", { amount: formatRupiah(list.month_amount) }),
        ...(next ? [t("promo.facts.next", { time: formatWib(next, lang) })] : []),
      ]
    : [];
  const open = formOpen || selected != null;

  return (
    <div className={PROMO.page}>
      <div className={cn(PROMO.layout, docked && open && PROMO.layoutWithPanel)}>
        <div className={PROMO.main}>
          <PageHead
            title={t("promo.title")}
            facts={<PageFacts sample={loading ? sample : null}>{promos.length > 0 ? facts.join(" · ") : null}</PageFacts>}
          >
            <Button onClick={() => openForm("new")}>
              <Plus aria-hidden="true" />
              {t("promo.new")}
            </Button>
          </PageHead>

          {isError ? (
            <ErrorNote onRetry={retry} retrying={isRetrying}>
              {t("promo.load_error")}
            </ErrorNote>
          ) : null}

          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value as PromoTab);
              setPage(1);
            }}
            className={PROMO.main}
          >
            {/* There from the start, so the list does not jump down when it arrives. */}
            {loading || promos.length > 0 ? (
              <>
                <TabsList value={tab} aria-label={t("promo.tabs")}>
                  {PROMO_TABS.map((value) => (
                    <TabsTrigger key={value} value={value}>
                      {t(`promo.tab.${value}`)}{" "}
                      {list ? <span className={PROMO.tabCount}>{formatNumber(counts[value])}</span> : null}
                    </TabsTrigger>
                  ))}
                </TabsList>
                <SearchInput
                  label={t("promo.search")}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  className="md:max-w-60"
                />
              </>
            ) : null}

            {list || !isError ? (
              <TabsContent value={tab} tabIndex={-1}>
                <ListCard
                  label={t("promo.title")}
                  loading={list ? null : t("promo.loading")}
                  empty={
                    promos.length > 0 ? (
                      <EmptyNote
                        title={t("promo.no_match")}
                        action={{
                          label: t(query.trim() ? "common.clear_filters" : "common.show_all"),
                          onClick: () => {
                            setTab("all");
                            setQuery("");
                          },
                        }}
                      />
                    ) : (
                      <EmptyNote
                        title={t("promo.empty")}
                        action={{ label: t("promo.new"), onClick: () => openForm("new") }}
                      />
                    )
                  }
                  slice={slice}
                  onPage={setPage}
                >
                  <PromoRows
                    promos={slice.items}
                    selectedId={formOpen ? null : selectedId}
                    onSelect={(id) => {
                      setEditor(null);
                      setSelectedId(id);
                    }}
                    branchText={branchText}
                  />
                </ListCard>
              </TabsContent>
            ) : null}
          </Tabs>
        </div>

        <DockedPanel open={open} docked={docked} onClose={close}>
          {(frame) =>
            formOpen ? (
              <PromoForm
                key={editor?.number}
                promo={edited}
                choices={choices}
                branches={branches}
                save={save}
                onSaved={(promo) => {
                  setEditor(null);
                  setSelectedId(promo.id);
                  setSavedId(promo.id);
                }}
                onClose={close}
                {...frame}
              />
            ) : selected ? (
              <PromoDetail
                key={selected.id}
                promo={selected}
                whole={whole}
                loadError={wholeFailed ? { retry: () => void retryWhole(), retrying: wholeRetrying } : null}
                justSaved={selected.id === savedId}
                branchText={branchText}
                stop={stop}
                onEdit={() => openForm(selected.id)}
                onClose={close}
                {...frame}
              />
            ) : null
          }
        </DockedPanel>
      </div>
    </div>
  );
}
