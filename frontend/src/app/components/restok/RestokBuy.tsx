"use client";

import { useId, useState } from "react";
import { Checkbox } from "@/app/components/ui/checkbox";
import { Label } from "@/app/components/ui/label";
import { Stepper } from "@/app/components/ui/stepper";
import { useTranslation } from "@/app/i18n";
import { parseQuantity } from "@/app/lib/pergerakan-view";
import { RESTOK } from "@/app/lib/restok-ui";
import { nextAmount } from "@/app/lib/restok-view";
import type { RestockItem } from "@/app/lib/restock-client";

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
      <Label htmlFor={id}>{t("restok.buy.label")}</Label>
      <Stepper
        id={id}
        value={draft ?? String(item.quantity)}
        onChange={(text) => {
          const typed = parseQuantity(text);
          setDraft(typed === null ? text : null);
          if (typed !== null) onQuantity(typed);
        }}
        onBlur={() => setDraft(null)}
        unit={item.unit}
        onStep={step}
        canStepDown={nextAmount(item.quantity, item.pack_size, -1) !== item.quantity}
        lessLabel={t("restok.buy.less")}
        moreLabel={t("restok.buy.more")}
      />
      <label className={RESTOK.check}>
        {t("restok.buy.choose")}
        <Checkbox checked={chosen} onCheckedChange={(checked) => onChoose(checked === true)} />
      </label>
    </div>
  );
}
