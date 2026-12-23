"use client";

/**
 * Promo (SPEC 4.1 and 4.8, Tahap 4): cuts that the cashier takes by itself, for
 * items, categories, or services, in every branch or some, on a WIB schedule.
 * Admin and owner only.
 */
import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { useActiveBranches } from "@/app/hooks/useBranchName";
import { usePromoChoices } from "@/app/hooks/usePromoChoices";
import { usePromoActions, usePromoList } from "@/app/hooks/usePromos";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { paginate } from "@/app/lib/inventaris-view";
import { filterPromos, formatWib, nextStart, PROMO_TABS, promoCounts, type PromoTab } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { DockedPanel } from "../DockedPanel";
import { PenggunaPager } from "../pengguna/PenggunaStates";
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
  /** "new", the promo that is being changed, or closed. The number starts every opening with a fresh form. */
  const [editor, setEditor] = useState<{ id: string | "new"; number: number } | null>(null);

  const promos = useMemo(() => list?.items ?? [], [list]);
  const counts = promoCounts(promos);
  const slice = paginate(filterPromos(promos, { tab, query }), page);
  const selected = promos.find((promo) => promo.id === selectedId) ?? null;
  const edited = editor && editor.id !== "new" ? (promos.find((promo) => promo.id === editor.id) ?? null) : null;
  const formOpen = editor != null && (editor.id === "new" || edited != null);
  const choices = usePromoChoices(formOpen);
  const next = nextStart(promos);

  const openForm = (id: string | "new") => {
    if (id === "new") setSelectedId(null);
    setEditor((current) => ({ id, number: (current?.number ?? 0) + 1 }));
  };
  const close = () => {
    if (editor) setEditor(null);
    else setSelectedId(null);
  };
  const branchText = (storeNbrs: readonly number[]) => {
    if (storeNbrs.length === 0) return t("promo.everywhere");
    if (storeNbrs.length > 1) return t("promo.branch_count", { count: storeNbrs.length });
    const only = branches?.find((branch) => branch.store_nbr === storeNbrs[0]);
    return only?.name ?? t("shell.branch.own", { nbr: storeNbrs[0] });
  };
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
          <div className={PROMO.header}>
            <div className="min-w-0">
              <h1 className={PROMO.title}>{t("promo.title")}</h1>
              {promos.length > 0 ? <p className={PROMO.facts}>{facts.join(" · ")}</p> : null}
            </div>
            <div className={PROMO.headerTools}>
              <button type="button" onClick={() => openForm("new")} className={PROMO.outlineButton}>
                <Plus className="size-4" aria-hidden="true" />
                {t("promo.new")}
              </button>
            </div>
          </div>

          {isError ? (
            <div role="alert" className={PROMO.formError}>
              <span className="min-w-0 flex-1">{t("promo.load_error")}</span>
              <button type="button" onClick={retry} disabled={isRetrying} className={PROMO.outlineButton}>
                {t("promo.retry")}
              </button>
            </div>
          ) : null}

          {promos.length > 0 ? (
            <>
              <div role="group" aria-label={t("promo.tabs")} className={PROMO.tabs}>
                {PROMO_TABS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={tab === value}
                    onClick={() => {
                      setTab(value);
                      setPage(1);
                    }}
                    className={cn(PROMO.tab, tab === value && PROMO.tabActive)}
                  >
                    {t(`promo.tab.${value}`)} <span className={PROMO.tabCount}>{formatNumber(counts[value])}</span>
                  </button>
                ))}
              </div>
              <div className={PROMO.filters}>
                <label className={PROMO.search}>
                  <Search className="size-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">{t("promo.search")}</span>
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setPage(1);
                    }}
                    placeholder={t("promo.search")}
                    enterKeyHint="search"
                    autoComplete="off"
                    className={PROMO.searchInput}
                  />
                </label>
              </div>
            </>
          ) : null}

          {list || !isError ? (
            <section aria-label={t("promo.title")} className={PROMO.card}>
              {!list ? (
                <div role="status" aria-label={t("promo.loading")} className="flex flex-col gap-3 p-2">
                  {[0, 1, 2].map((row) => (
                    <span key={row} aria-hidden="true" className={cn(PROMO.skeletonBlock, "h-14 w-full")} />
                  ))}
                </div>
              ) : slice.total === 0 ? (
                <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                  {t(promos.length > 0 ? "promo.no_match" : "promo.empty")}
                </p>
              ) : (
                <>
                  <PromoRows
                    promos={slice.items}
                    selectedId={formOpen ? null : selectedId}
                    onSelect={(id) => {
                      setEditor(null);
                      setSelectedId(id);
                    }}
                    branchText={branchText}
                  />
                  <PenggunaPager
                    label={t("promo.title")}
                    from={slice.from}
                    to={slice.to}
                    total={slice.total}
                    page={slice.page}
                    pageCount={slice.pageCount}
                    onPage={setPage}
                  />
                </>
              )}
            </section>
          ) : null}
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
                }}
                onClose={close}
                {...frame}
              />
            ) : selected ? (
              <PromoDetail
                key={selected.id}
                promo={selected}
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
