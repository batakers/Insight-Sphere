"use client";

import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { GERAK } from "@/app/lib/pergerakan-ui";
import { parseQuantity } from "@/app/lib/pergerakan-view";
import { RESTOK } from "@/app/lib/restok-ui";
import { nextAmount } from "@/app/lib/restok-view";
import type { RestockItem } from "@/app/lib/restock-client";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

interface RestokBuyProps {
  item: RestockItem;
  onQuantity: (quantity: number) => void;
  chosen: boolean;
  onChoose: (chosen: boolean) => void;
}

/** "Jumlah beli": the buttons go one pack at a time, and any whole amount can be typed. */
export function RestokBuy({ item, onQuantity, chosen, onChoose }: RestokBuyProps) {
  const { t } = useTranslation();
  const id = useId();
  /** What is typed while it is not a usable amount yet; leaving the field returns to the last one. */
  const [draft, setDraft] = useState<string | null>(null);
  const step = (direction: 1 | -1) => {
    setDraft(null);
    onQuantity(nextAmount(item.quantity, item.pack_size, direction));
  };

  return (
    <div>
      <label htmlFor={id} className={RESTOK.boxTitle}>
        {t("restok.buy.label")}
      </label>
      <div className={GERAK.stepper}>
        <button
          type="button"
          aria-label={t("restok.buy.less")}
          disabled={nextAmount(item.quantity, item.pack_size, -1) === item.quantity}
          onClick={() => step(-1)}
          className={cn(GERAK.close, "disabled:opacity-50")}
        >
          <Minus className={SIZE.iconMd} aria-hidden="true" />
        </button>
        <span className={GERAK.stepperValue}>
          <input
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={9}
            value={draft ?? String(item.quantity)}
            onChange={(event) => {
              const typed = parseQuantity(event.target.value);
              setDraft(typed === null ? event.target.value : null);
              if (typed !== null) onQuantity(typed);
            }}
            onBlur={() => setDraft(null)}
            className={GERAK.stepperInput}
          />
          <span className={GERAK.stepperUnit}>{item.unit}</span>
        </span>
        <button type="button" aria-label={t("restok.buy.more")} onClick={() => step(1)} className={GERAK.close}>
          <Plus className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>
      <label className={RESTOK.check}>
        {t("restok.buy.choose")}
        <input
          type="checkbox"
          checked={chosen}
          onChange={(event) => onChoose(event.target.checked)}
          className={RESTOK.checkbox}
        />
      </label>
    </div>
  );
}
