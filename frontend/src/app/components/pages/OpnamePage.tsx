"use client";

/**
 * Stock opname (SPEC 4.6, Tahap 3): choose a branch and a category, count
 * without seeing the system stock, check the differences, then save. Items
 * whose stock changed while counting are not saved and stay on the sheet to be
 * counted again.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import { useAuth } from "@/app/context/AuthContext";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { useInventarisMatrix } from "@/app/hooks/useInventarisMatrix";
import { useOpnameDraft, useRecordCount } from "@/app/hooks/useOpname";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { shouldFetchMatrix, type InventarisAccess } from "@/app/lib/inventaris-view";
import { fetchStockMatrix } from "@/app/lib/inventory-client";
import { OPNAME } from "@/app/lib/opname-ui";
import { afterSave, buildSheet, countPayload, reviewSheet, type CountScope } from "@/app/lib/opname-view";
import type { MovementFailure } from "@/app/lib/pergerakan-view";
import { cn } from "@/app/lib/utils";
import { LIST_CARD, ListSkeleton } from "../ListCard";
import { ErrorNote, SavedNote } from "../Notes";
import { OpnameReview } from "../opname/OpnameReview";
import { OpnameSetup } from "../opname/OpnameSetup";
import { OpnameSheet } from "../opname/OpnameSheet";

export function OpnamePage() {
  const { user, role } = useAuth();
  const { t } = useTranslation();
  const { storeNbr: scopeStore } = useBranchScope();
  const productId = useSearchParams().get("barang");
  const storeNbr = user?.storeNbr ?? null;
  const access = useMemo<InventarisAccess>(
    () => ({ storeScoped: !hasRole(ROLE_SETS.adminOwner, role), storeNbr }),
    [role, storeNbr],
  );
  const stock = useInventarisMatrix(Boolean(user), access);

  const [draft, setDraft] = useOpnameDraft(user?.id ?? null);
  const [reviewing, setReviewing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<MovementFailure | null>(null);
  /** What the server confirmed; stays until the next step. */
  const [saved, setSaved] = useState<string | null>(null);
  const recordCount = useRecordCount();

  const step = !draft ? "setup" : reviewing ? "review" : "sheet";
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  const start = async (store: number, scope: CountScope) => {
    setStarting(true);
    setStartFailed(false);
    try {
      // Fresh numbers: the sheet remembers the stock of this moment.
      const matrix = await fetchStockMatrix(store);
      const lines = buildSheet(matrix, store, scope);
      setSaved(null);
      setDraft({
        storeNbr: store,
        branch: matrix.branches.find((branch) => branch.store_nbr === store)?.name ?? "",
        scope: scope.kind === "all" ? null : scope.kind === "category" ? scope.category : (lines[0]?.name ?? null),
        lines,
        note: "",
        clientId: crypto.randomUUID(),
      });
    } catch {
      setStartFailed(true);
    } finally {
      setStarting(false);
    }
  };

  const count = useCallback(
    (id: string, counted: string) =>
      setDraft((current) =>
        current && {
          ...current,
          lines: current.lines.map((line) => (line.productId === id ? { ...line, counted } : line)),
        },
      ),
    [setDraft],
  );

  const save = async () => {
    const payload = draft && countPayload(draft);
    if (!payload || busy) return;
    setBusy(true);
    setFailure(null);
    const result = await recordCount(payload);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    const { saved: savedItems, changed } = result.data;
    const lines = afterSave(draft.lines, changed);
    const numbers = {
      count: formatNumber(savedItems),
      changed: formatNumber(changed.length),
      branch: draft.branch,
    };
    setSaved(
      t(changed.length > 0 ? "opname.saved.recount" : lines.length > 0 ? "opname.saved.rest" : "opname.saved.done", numbers),
    );
    setReviewing(false);
    setDraft(lines.length > 0 ? { ...draft, lines, clientId: crypto.randomUUID() } : null);
  };

  return (
    <div className={OPNAME.page}>
      <div className={OPNAME.column}>
        <div className={OPNAME.header}>
          <div className="min-w-0">
            <RevealTitle
              ref={headingRef}
              tabIndex={-1}
              text={step === "review" ? t("opname.review.title") : t("opname.title")}
              className={cn(OPNAME.title, "outline-none")}
            />
            {draft ? (
              <p className={OPNAME.facts}>
                {draft.branch} · {draft.scope ?? t("opname.scope.all")}
              </p>
            ) : null}
          </div>
          <Button asChild variant="outline">
            <Link href="/pergerakan-stok">
              <ArrowLeft aria-hidden="true" />
              {t("gerak.title")}
            </Link>
          </Button>
        </div>

        {saved && step !== "review" ? (
          <SavedNote className={OPNAME.message}>{saved}</SavedNote>
        ) : null}

        {draft && step === "review" ? (
          <OpnameReview
            review={reviewSheet(draft.lines)}
            note={draft.note}
            busy={busy}
            failure={failure}
            onNote={(note) => setDraft({ ...draft, note })}
            onBack={() => {
              setFailure(null);
              setReviewing(false);
            }}
            onSave={() => void save()}
          />
        ) : draft ? (
          <OpnameSheet
            lines={draft.lines}
            onCount={count}
            onReview={() => setReviewing(true)}
            onDiscard={() => {
              setSaved(null);
              setDraft(null);
            }}
          />
        ) : user && !shouldFetchMatrix(access) ? (
          <p role="status" className={OPNAME.empty}>
            {t("inventaris.empty.no_branches")}
          </p>
        ) : stock.matrix ? (
          <OpnameSetup
            matrix={stock.matrix}
            initialStore={scopeStore}
            productId={productId}
            starting={starting}
            failed={startFailed}
            onStart={(store, scope) => void start(store, scope)}
          />
        ) : stock.isError ? (
          <ErrorNote onRetry={stock.retry} retrying={stock.isRetrying}>
            {t("gerak.form.stock_error")}
          </ErrorNote>
        ) : (
          <Card className={LIST_CARD}>
            <ListSkeleton label={t("gerak.loading")} />
          </Card>
        )}
      </div>
    </div>
  );
}
