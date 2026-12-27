"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/app/components/ui/button";
import { Field } from "@/app/components/ui/field";
import { InputGroup, InputGroupInput } from "@/app/components/ui/input-group";
import { Label } from "@/app/components/ui/label";
import { Toggle } from "@/app/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import {
  draftPcts,
  nextPctInput,
  parseDiscountPct,
  linePromo,
  priceDiscount,
  QUICK_PCTS,
  type ApprovalError,
  type DiscountDraft,
  type DiscountScope,
} from "@/app/lib/pos-discount";
import { isValidPin } from "@/app/lib/sign-in";
import { cn } from "@/app/lib/utils";
import type { CartItem } from "@/app/types/pos";
import { ErrorNote } from "../Notes";
import { TaskBody, TaskDialog, TaskFoot } from "../TaskDialog";
import { ApproverFields } from "./ApproverFields";

interface DiscountDialogProps {
  items: CartItem[];
  /** Isian terakhir, supaya "Ubah" dan permintaan ulang tidak mulai dari nol. */
  initialDraft: DiscountDraft;
  /** False untuk admin, pemilik, dan manajer stok yang login sendiri: tanpa PIN. */
  needsApproval: boolean;
  cashierName: string | null;
  /** Kirim diskon. null kalau diskonnya sudah terpasang; dialog lalu ditutup halaman. */
  onSubmit: (draft: DiscountDraft, approver: { username: string; pin: string }) => Promise<ApprovalError | null>;
  onClose: () => void;
}

const SCOPES: readonly DiscountScope[] = ["order", "items"];
const SCOPE_LABEL = { order: "kasir.discount.scope.order", items: "kasir.discount.scope.items" } as const;

/** Jawaban tentang persetujuannya: fokus kembali ke username atau PIN. */
const APPROVAL_ERRORS: ReadonlySet<ApprovalError> = new Set(["rejected", "not_allowed", "locked"]);

/**
 * "Minta diskon" (papan "MintaDiskon"): persen untuk seluruh pesanan atau per
 * barang, total sebelum dan sesudahnya, lalu username dan PIN atasan.
 *
 * Dipasang halaman hanya selama terbuka, jadi username dan PIN hilang begitu
 * dialog ditutup.
 */
export function DiscountDialog({
  items,
  initialDraft,
  needsApproval,
  cashierName,
  onSubmit,
  onClose,
}: DiscountDialogProps) {
  const { t } = useTranslation();
  const ids = useId();
  const [draft, setDraft] = useState(initialDraft);
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ kind: ApprovalError } | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const pcts = draftPcts(draft, items);
  const price = pcts ? priceDiscount(items, pcts) : null;
  const ready =
    price !== null &&
    price.amount > 0 &&
    (!needsApproval || (username.trim() !== "" && isValidPin(pin)));
  const errorId = `${ids}-error`;

  // PIN salah atau ditolak: kembali ke kolom yang harus diisi ulang.
  useEffect(() => {
    if (!error || !APPROVAL_ERRORS.has(error.kind)) return;
    (error.kind === "not_allowed" ? usernameRef : pinRef).current?.focus();
  }, [error]);

  // PIN atasan hanya untuk angka yang baru saja dilihatnya: diubah atau gagal, PIN diketik lagi.
  const change = (next: DiscountDraft) => {
    setError(null);
    setPin("");
    setDraft(next);
  };
  const setItemPct = (id: string, raw: string) =>
    change({ ...draft, itemPcts: { ...draft.itemPcts, [id]: nextPctInput(draft.itemPcts[id] ?? "", raw) } });

  const submit = async () => {
    if (!ready || submitting) return;
    setSubmitting(true);
    setError(null);
    const failed = await onSubmit(draft, { username, pin });
    if (failed === null) return;
    setSubmitting(false);
    setPin("");
    setError({ kind: failed });
  };

  const orderText = t("kasir.discount.order_total", {
    amount: formatRupiah(items.reduce((sum, item) => sum + item.price * item.quantity - linePromo(item), 0)),
  });

  return (
    <TaskDialog
      title={needsApproval ? t("kasir.discount.title") : t("kasir.discount.title_own")}
      meta={cashierName ? `${orderText} · ${t("kasir.discount.cashier", { name: cashierName })}` : orderText}
      closeLabel={t("kasir.discount.close")}
      onClose={onClose}
    >
      <TaskBody>
        <div className="min-w-0">
          <span className={KASIR.discount.label}>{t("kasir.discount.scope")}</span>
          <ToggleGroup
            aria-label={t("kasir.discount.scope")}
            value={draft.scope}
            onValueChange={(scope) => change({ ...draft, scope })}
          >
            {SCOPES.map((scope) => (
              <ToggleGroupItem key={scope} value={scope}>
                {t(SCOPE_LABEL[scope])}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {draft.scope === "order" ? (
          <Field>
            <Label htmlFor={`${ids}-order`}>{t("kasir.discount.percent")}</Label>
            <div className={KASIR.discount.percentRow}>
              <InputGroup className={KASIR.discount.percentLarge}>
                <InputGroupInput
                  data-autofocus
                  id={`${ids}-order`}
                  inputMode="decimal"
                  placeholder="0"
                  value={draft.orderPct}
                  onChange={(event) => change({ ...draft, orderPct: nextPctInput(draft.orderPct, event.target.value) })}
                  className="font-display text-display-md font-extrabold"
                />
                <span aria-hidden="true">%</span>
              </InputGroup>
              <div role="group" aria-label={t("kasir.discount.quick")} className={KASIR.discount.quick}>
                {QUICK_PCTS.map((pct) => (
                  <Toggle
                    key={pct}
                    pressed={parseDiscountPct(draft.orderPct) === pct}
                    onClick={() => change({ ...draft, orderPct: String(pct) })}
                  >
                    {pct}%
                  </Toggle>
                ))}
              </div>
            </div>
          </Field>
        ) : (
          <ul aria-label={t("kasir.discount.items")} className={KASIR.discount.items}>
            {items.map((item, index) => {
              const amount = price?.itemAmounts[item.product_id] ?? 0;
              return (
                <li key={item.product_id} className={KASIR.discount.item}>
                  <div className="min-w-0">
                    <p className={KASIR.order.lineName}>{item.name}</p>
                    <p className={KASIR.order.lineMeta}>
                      {formatRupiah(item.price * item.quantity - linePromo(item))}
                      {amount > 0 && ` · ${formatRupiah(-amount)}`}
                    </p>
                  </div>
                  <InputGroup className="w-24 shrink-0 gap-1">
                    <InputGroupInput
                      data-autofocus={index === 0 ? true : undefined}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label={t("kasir.discount.item_percent", { name: item.name })}
                      value={draft.itemPcts[item.product_id] ?? ""}
                      onChange={(event) => setItemPct(item.product_id, event.target.value)}
                      className="text-right"
                    />
                    <span aria-hidden="true">%</span>
                  </InputGroup>
                </li>
              );
            })}
          </ul>
        )}

        <div className={KASIR.success.box} aria-live="polite">
          <div className={KASIR.success.row}>
            <span className={KASIR.success.rowLabel}>{t("kasir.discount.before")}</span>
            <span className={KASIR.success.rowValue}>{price ? formatRupiah(price.subtotal - price.promo) : "—"}</span>
          </div>
          <div className={KASIR.success.row}>
            <span className={KASIR.success.rowLabel}>{t("kasir.discount.amount")}</span>
            <span className={KASIR.success.rowValue}>{price ? formatRupiah(-price.amount) : "—"}</span>
          </div>
          <div className={cn(KASIR.success.headline, KASIR.success.rowFirst)}>
            <span className={KASIR.success.headlineLabel}>{t("kasir.discount.after")}</span>
            <span className={KASIR.discount.total}>{price ? formatRupiah(price.total) : "—"}</span>
          </div>
        </div>

        {needsApproval && (
          <ApproverFields
            ids={ids}
            username={username}
            onUsername={setUsername}
            pin={pin}
            onPin={setPin}
            invalid={error?.kind === "not_allowed" ? "username" : error?.kind === "rejected" ? "pin" : null}
            errorId={error ? errorId : undefined}
            onSubmit={() => void submit()}
            usernameRef={usernameRef}
            pinRef={pinRef}
          />
        )}
      </TaskBody>

      {/* Di luar bagian yang menggulir, supaya pesannya selalu terlihat di atas tombol. */}
      {error && (
        <ErrorNote id={errorId} className="mt-3 shrink-0">
          {t(`kasir.discount.error.${error.kind}`)}
        </ErrorNote>
      )}

      <TaskFoot>
        <Button variant="outline" size="xl" onClick={onClose}>
          {t("kasir.discount.cancel")}
        </Button>
        <Button
          size="xl"
          onClick={() => void submit()}
          disabled={!ready}
          busy={submitting}
          busyLabel={t("kasir.discount.checking")}
        >
          {needsApproval ? t("kasir.discount.approve") : t("kasir.discount.apply")}
        </Button>
      </TaskFoot>
    </TaskDialog>
  );
}
