"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Dialog } from "radix-ui";
import { Loader2, LockKeyhole, X } from "lucide-react";
import { PinField } from "@/app/components/auth/PinField";
import { useTranslation } from "@/app/i18n";
import { AUTH } from "@/app/lib/auth-screen";
import { Z } from "@/app/lib/elevation";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import {
  draftPcts,
  nextPctInput,
  parseDiscountPct,
  priceDiscount,
  QUICK_PCTS,
  type ApprovalError,
  type DiscountDraft,
  type DiscountScope,
} from "@/app/lib/pos-discount";
import { isValidPin } from "@/app/lib/sign-in";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import type { CartItem } from "@/app/types/pos";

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

/** Jawaban yang membuat PIN harus diketik ulang. */
const RETYPE_PIN: ReadonlySet<ApprovalError> = new Set(["rejected", "not_allowed", "locked"]);

/**
 * "Minta diskon" (papan "MintaDiskon"): persen untuk seluruh pesanan atau per
 * barang, total sebelum dan sesudahnya, lalu username dan PIN atasan.
 *
 * Dipasang halaman hanya selama terbuka, jadi username dan PIN hilang begitu
 * dialog ditutup. Isiannya bukan `<form>` dan PIN-nya bertanda kode sekali
 * pakai, supaya browser kasir tidak menawarkan menyimpan PIN atasan.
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
  const contentRef = useRef<HTMLDivElement>(null);
  const percentRef = useRef<HTMLInputElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  // Tidak ada Dialog.Trigger (dialog dipasang hanya selama terbuka), jadi tombol pembukanya diingat di sini.
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  const pcts = draftPcts(draft, items);
  const price = pcts ? priceDiscount(items, pcts) : null;
  const ready =
    price !== null &&
    price.amount > 0 &&
    (!needsApproval || (username.trim() !== "" && isValidPin(pin)));
  const errorId = `${ids}-error`;

  // PIN salah atau ditolak: kembali ke kolom yang harus diisi ulang.
  useEffect(() => {
    if (!error || !RETYPE_PIN.has(error.kind)) return;
    (error.kind === "not_allowed" ? usernameRef : pinRef).current?.focus();
  }, [error]);

  const change = (next: DiscountDraft) => {
    setError(null);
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
    if (RETYPE_PIN.has(failed)) setPin("");
    setError({ kind: failed });
  };

  // Enter hanya bekerja di kolom atasan. Di kolom persen, Enter bisa datang dari scanner barcode.
  const onApproverKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (event.target === usernameRef.current) pinRef.current?.focus();
    else void submit();
  };

  const orderText = t("kasir.discount.order_total", {
    amount: formatRupiah(items.reduce((sum, item) => sum + item.price * item.quantity, 0)),
  });

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, KASIR.discount.overlay)} />
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            // Di layar sentuh keyboard tidak langsung menutupi pilihan persen.
            const typing = window.matchMedia("(pointer: fine)").matches;
            (typing && percentRef.current ? percentRef.current : contentRef.current)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener?.isConnected) opener.focus();
          }}
          className={cn(Z.modal, KASIR.discount.dialog)}
        >
          <div className={KASIR.discount.head}>
            <div className="min-w-0">
              <Dialog.Title className={KASIR.discount.title}>
                {needsApproval ? t("kasir.discount.title") : t("kasir.discount.title_own")}
              </Dialog.Title>
              <p className={KASIR.discount.meta}>
                {orderText}
                {cashierName && ` · ${t("kasir.discount.cashier", { name: cashierName })}`}
              </p>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label={t("kasir.discount.close")} className={KASIR.discount.close}>
                <X className={SIZE.iconMd} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className={KASIR.discount.body}>
            <fieldset className={KASIR.discount.group}>
              <legend className={KASIR.discount.label}>{t("kasir.discount.scope")}</legend>
              <div className={KASIR.discount.scopes}>
                {SCOPES.map((scope) => {
                  const checked = draft.scope === scope;
                  return (
                    <label
                      key={scope}
                      className={cn(KASIR.discount.scope, checked ? KASIR.discount.scopeActive : KASIR.discount.scopeInactive)}
                    >
                      <input
                        type="radio"
                        name={`${ids}-scope`}
                        value={scope}
                        checked={checked}
                        onChange={() => change({ ...draft, scope })}
                        className="sr-only"
                      />
                      {t(SCOPE_LABEL[scope])}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {draft.scope === "order" ? (
              <div>
                <label htmlFor={`${ids}-order`} className={KASIR.discount.label}>
                  {t("kasir.discount.percent")}
                </label>
                <div className={KASIR.discount.percentRow}>
                  <span className={cn(KASIR.discount.percentField, KASIR.discount.percentFieldLarge)}>
                    <input
                      ref={percentRef}
                      id={`${ids}-order`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      value={draft.orderPct}
                      onChange={(event) => change({ ...draft, orderPct: nextPctInput(draft.orderPct, event.target.value) })}
                      className={KASIR.discount.percentInputLarge}
                    />
                    <span aria-hidden="true">%</span>
                  </span>
                  <div role="group" aria-label={t("kasir.discount.quick")} className={KASIR.discount.quick}>
                    {QUICK_PCTS.map((pct) => {
                      const active = parseDiscountPct(draft.orderPct) === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          aria-pressed={active}
                          onClick={() => change({ ...draft, orderPct: String(pct) })}
                          className={cn(KASIR.search.chip, active ? KASIR.search.chipActive : KASIR.search.chipInactive)}
                        >
                          {pct}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <ul aria-label={t("kasir.discount.items")} className={KASIR.discount.items}>
                {items.map((item, index) => {
                  const amount = price?.itemAmounts[item.product_id] ?? 0;
                  return (
                    <li key={item.product_id} className={KASIR.discount.item}>
                      <div className="min-w-0">
                        <p className={KASIR.order.lineName}>{item.name}</p>
                        <p className={KASIR.order.lineMeta}>
                          {formatRupiah(item.price * item.quantity)}
                          {amount > 0 && ` · ${formatRupiah(-amount)}`}
                        </p>
                      </div>
                      <span className={KASIR.discount.percentField}>
                        <input
                          ref={index === 0 ? percentRef : undefined}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="0"
                          aria-label={t("kasir.discount.item_percent", { name: item.name })}
                          value={draft.itemPcts[item.product_id] ?? ""}
                          onChange={(event) => setItemPct(item.product_id, event.target.value)}
                          className={KASIR.discount.percentInput}
                        />
                        <span aria-hidden="true">%</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className={KASIR.success.box} aria-live="polite">
              <div className={KASIR.success.row}>
                <span className={KASIR.success.rowLabel}>{t("kasir.discount.before")}</span>
                <span className={KASIR.success.rowValue}>{price ? formatRupiah(price.subtotal) : "—"}</span>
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
              <div
                role="group"
                aria-labelledby={`${ids}-approver`}
                className={KASIR.discount.approver}
                onKeyDown={onApproverKey}
              >
                <h3 id={`${ids}-approver`} className={KASIR.discount.approverTitle}>
                  <LockKeyhole className={SIZE.iconSm} aria-hidden="true" />
                  {t("kasir.discount.approver")}
                </h3>
                <div>
                  <label htmlFor={`${ids}-username`} className={AUTH.label}>
                    {t("kasir.discount.username")}
                  </label>
                  <input
                    ref={usernameRef}
                    id={`${ids}-username`}
                    type="text"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    aria-invalid={error?.kind === "not_allowed" || undefined}
                    aria-describedby={error ? errorId : undefined}
                    className={AUTH.input}
                  />
                </div>
                <PinField
                  id={`${ids}-pin`}
                  label={t("kasir.discount.pin")}
                  value={pin}
                  onChange={setPin}
                  autoComplete="one-time-code"
                  hint={t("kasir.discount.pin_hint")}
                  describedBy={error ? errorId : undefined}
                  invalid={error?.kind === "rejected"}
                  inputRef={pinRef}
                />
              </div>
            )}
          </div>

          {/* Di luar bagian yang menggulir, supaya pesannya selalu terlihat di atas tombol. */}
          {error && (
            <p id={errorId} role="alert" className={cn(KASIR.order.error, KASIR.discount.error)}>
              {t(`kasir.discount.error.${error.kind}`)}
            </p>
          )}

          <div className={KASIR.discount.foot}>
            <button type="button" onClick={onClose} className={KASIR.success.next}>
              {t("kasir.discount.cancel")}
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!ready || submitting}
              className={KASIR.discount.submit}
            >
              {submitting && <Loader2 className={cn(SIZE.iconMd, "animate-spin")} aria-hidden="true" />}
              {submitting
                ? t("kasir.discount.checking")
                : needsApproval
                  ? t("kasir.discount.approve")
                  : t("kasir.discount.apply")}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
