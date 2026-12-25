"use client";

/**
 * Layanan (SPEC 4.8, Tahap 4): fotokopi, print, jilid, and other work without
 * stock. Admin and owner set the prices for every branch; a stock manager only
 * switches a service off or on in the own branch.
 */
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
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
import { DockedPanel } from "../DockedPanel";
import { ListCard } from "../ListCard";
import { EmptyNote, ErrorNote } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";
import { LayananDetail } from "../layanan/LayananDetail";
import { LayananForm } from "../layanan/LayananForm";
import { LayananRows } from "../layanan/LayananRows";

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
  const [savedId, setSavedId] = useState<string | null>(null);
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
    setSavedId(null);
    if (id === "new") setSelectedId(null);
    setEditor((current) => ({ id, number: (current?.number ?? 0) + 1 }));
  };
  const close = () => {
    setSavedId(null);
    if (editor) setEditor(null);
    else setSelectedId(null);
  };
  const branchName = (storeNbr: number) =>
    branches?.find((branch) => branch.store_nbr === storeNbr)?.name ?? t("shell.branch.own", { nbr: storeNbr });
  const open = formOpen || selected != null;
  const loading = !services && !isError;

  return (
    <div className={LAYANAN.page}>
      <div className={cn(LAYANAN.layout, docked && open && LAYANAN.layoutWithPanel)}>
        <div className={LAYANAN.main}>
          <PageHead
            title={t("layanan.title")}
            back={{ href: "/inventaris", label: t("inventaris.title") }}
            facts={
              <PageFacts sample={loading ? t("layanan.facts", { services: 20, categories: 5 }) : null}>
                {services?.length
                  ? t("layanan.facts", {
                      services: formatNumber(services.length),
                      categories: formatNumber(categories.length),
                    })
                  : null}
              </PageFacts>
            }
          >
            {canEdit ? (
              <Button onClick={() => openForm("new")}>
                <Plus aria-hidden="true" />
                {t("layanan.new")}
              </Button>
            ) : null}
          </PageHead>

          {isError ? (
            <ErrorNote onRetry={retry} retrying={isRetrying}>
              {t("layanan.load_error")}
            </ErrorNote>
          ) : null}

          {/* There from the start, so the list does not jump down when it arrives. */}
          {loading || services?.length ? (
            <div className={LAYANAN.filters}>
              <SearchInput
                label={t("layanan.search")}
                value={filter.query}
                onChange={(event) => update({ query: event.target.value })}
                className="md:max-w-72"
              />
              <NativeSelect
                label={t("layanan.form.category")}
                value={filter.category ?? ALL}
                onChange={(event) => update({ category: event.target.value === ALL ? null : event.target.value })}
              >
                <option value={ALL}>{t("layanan.all")}</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}

          {services || !isError ? (
            <ListCard
              label={t("layanan.title")}
              loading={services ? null : t("layanan.loading")}
              empty={
                services?.length ? (
                  <EmptyNote
                    title={t("layanan.no_match")}
                    action={{
                      label: t("common.clear_filters"),
                      onClick: () => update({ query: "", category: null }),
                    }}
                  />
                ) : (
                  <EmptyNote
                    title={t(canEdit ? "layanan.empty_edit" : "layanan.empty")}
                    action={canEdit ? { label: t("layanan.new"), onClick: () => openForm("new") } : null}
                  />
                )
              }
              slice={slice}
              onPage={setPage}
            >
              <LayananRows
                services={slice.items}
                selectedId={formOpen ? null : selectedId}
                onSelect={(id) => {
                  setEditor(null);
                  setSelectedId(id);
                }}
                branchName={branchName}
              />
            </ListCard>
          ) : null}
        </div>

        <DockedPanel open={open} docked={docked} onClose={close}>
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
                  setSavedId(service.id);
                }}
                onClose={close}
                {...frame}
              />
            ) : selected ? (
              <LayananDetail
                key={selected.id}
                service={selected}
                justSaved={selected.id === savedId}
                branches={branches}
                setEnabled={setEnabled}
                onEdit={canEdit ? () => openForm(selected.id) : undefined}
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
