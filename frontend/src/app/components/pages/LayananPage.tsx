"use client";

/**
 * Layanan (SPEC 4.8, Tahap 4): fotokopi, print, jilid, and other work without
 * stock. Admin and owner set the prices for every branch; a stock manager only
 * switches a service off or on in the own branch.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Plus, Search } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useActiveBranches } from "@/app/hooks/useBranchName";
import { useLayananActions, useServices } from "@/app/hooks/useLayanan";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { paginate } from "@/app/lib/inventaris-view";
import { LAYANAN } from "@/app/lib/layanan-ui";
import { filterServices, serviceCategories, type LayananFilter } from "@/app/lib/layanan-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { LayananDetail } from "../layanan/LayananDetail";
import { LayananForm } from "../layanan/LayananForm";
import { LayananPanel } from "../layanan/LayananPanel";
import { LayananRows } from "../layanan/LayananRows";
import { PenggunaPager } from "../pengguna/PenggunaStates";

const ALL = "__all__";

export function LayananPage() {
  const { user, role } = useAuth();
  const { t } = useTranslation();
  const docked = useBreakpoint("xl");
  const canEdit = hasRole(ROLE_SETS.adminOwner, role);
  const { services, isError, isRetrying, retry } = useServices(Boolean(user));
  const branches = useActiveBranches(Boolean(user));
  const { save, setEnabled } = useLayananActions();

  const [filter, setFilter] = useState<LayananFilter>({ query: "", category: null });
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** "new", the service that is being changed, or closed. The number starts every opening with a fresh form. */
  const [editor, setEditor] = useState<{ id: string | "new"; number: number } | null>(null);

  const categories = useMemo(() => serviceCategories(services ?? []), [services]);
  const shown = useMemo(() => filterServices(services ?? [], filter), [services, filter]);
  const slice = paginate(shown, page);
  const selected = services?.find((service) => service.id === selectedId) ?? null;
  const edited = editor && editor.id !== "new" ? (services?.find((service) => service.id === editor.id) ?? null) : null;
  const formOpen = canEdit && editor != null && (editor.id === "new" || edited != null);

  const update = (patch: Partial<LayananFilter>) => {
    setFilter((current) => ({ ...current, ...patch }));
    setPage(1);
  };
  const openForm = (id: string | "new") => {
    if (id === "new") setSelectedId(null);
    setEditor((current) => ({ id, number: (current?.number ?? 0) + 1 }));
  };
  const close = () => {
    if (editor) setEditor(null);
    else setSelectedId(null);
  };
  const branchName = (storeNbr: number) =>
    branches?.find((branch) => branch.store_nbr === storeNbr)?.name ?? t("shell.branch.own", { nbr: storeNbr });
  const open = formOpen || selected != null;

  return (
    <div className={LAYANAN.page}>
      <div className={cn(LAYANAN.layout, docked && open && LAYANAN.layoutWithPanel)}>
        <div className={LAYANAN.main}>
          <div className={LAYANAN.header}>
            <div className="min-w-0">
              <h1 className={LAYANAN.title}>{t("layanan.title")}</h1>
              {services && services.length > 0 ? (
                <p className={LAYANAN.facts}>
                  {t("layanan.facts", {
                    services: formatNumber(services.length),
                    categories: formatNumber(categories.length),
                  })}
                </p>
              ) : null}
            </div>
            <div className={LAYANAN.headerTools}>
              <Link href="/inventaris" className={LAYANAN.outlineButton}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                {t("inventaris.title")}
              </Link>
              {canEdit ? (
                <button type="button" onClick={() => openForm("new")} className={LAYANAN.outlineButton}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t("layanan.new")}
                </button>
              ) : null}
            </div>
          </div>

          {isError ? (
            <div role="alert" className={LAYANAN.formError}>
              <span className="min-w-0 flex-1">{t("layanan.load_error")}</span>
              <button type="button" onClick={retry} disabled={isRetrying} className={LAYANAN.outlineButton}>
                {t("layanan.retry")}
              </button>
            </div>
          ) : null}

          {services && services.length > 0 ? (
            <div className={LAYANAN.filters}>
              <label className={LAYANAN.search}>
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span className="sr-only">{t("layanan.search")}</span>
                <input
                  type="search"
                  value={filter.query}
                  onChange={(event) => update({ query: event.target.value })}
                  placeholder={t("layanan.search")}
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className={LAYANAN.searchInput}
                />
              </label>
              <label className={LAYANAN.selectPill}>
                <span className={LAYANAN.selectLabel}>{t("layanan.form.category")}</span>
                <select
                  value={filter.category ?? ALL}
                  onChange={(event) => update({ category: event.target.value === ALL ? null : event.target.value })}
                  className={LAYANAN.select}
                >
                  <option value={ALL}>{t("layanan.all")}</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                <ChevronDown className={LAYANAN.selectIcon} aria-hidden="true" />
              </label>
            </div>
          ) : null}

          {services || !isError ? (
            <section aria-label={t("layanan.title")} className={LAYANAN.card}>
              {!services ? (
                <div role="status" aria-label={t("layanan.loading")} className="flex flex-col gap-3 p-2">
                  {[0, 1, 2, 3].map((row) => (
                    <span key={row} aria-hidden="true" className={cn(LAYANAN.skeletonBlock, "h-12 w-full")} />
                  ))}
                </div>
              ) : slice.total === 0 ? (
                <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                  {t(services.length > 0 ? "layanan.no_match" : canEdit ? "layanan.empty_edit" : "layanan.empty")}
                </p>
              ) : (
                <>
                  <LayananRows
                    services={slice.items}
                    selectedId={formOpen ? null : selectedId}
                    onSelect={(id) => {
                      setEditor(null);
                      setSelectedId(id);
                    }}
                    branchName={branchName}
                  />
                  <PenggunaPager
                    label={t("layanan.title")}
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

        <LayananPanel open={open} docked={docked} onClose={close}>
          {(frame) =>
            formOpen ? (
              <LayananForm
                key={editor?.number}
                service={edited}
                categories={categories}
                save={save}
                onSaved={(service) => {
                  setEditor(null);
                  setSelectedId(service.id);
                }}
                onClose={close}
                {...frame}
              />
            ) : selected ? (
              <LayananDetail
                key={selected.id}
                service={selected}
                branches={branches}
                setEnabled={setEnabled}
                onEdit={canEdit ? () => openForm(selected.id) : undefined}
                onClose={close}
                {...frame}
              />
            ) : null
          }
        </LayananPanel>
      </div>
    </div>
  );
}
