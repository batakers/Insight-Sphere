"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { LAYANAN } from "@/app/lib/layanan-ui";
import type { ServiceItem } from "@/app/lib/services-client";

interface LayananRowsProps {
  services: readonly ServiceItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Branch names, for "Mati di Rawamangun". */
  branchName: (storeNbr: number) => string;
}

/** One row per service at every width: name, code, tags, and the price with its tiers. */
export function LayananRows({ services, selectedId, onSelect, branchName }: LayananRowsProps) {
  const { t } = useTranslation();
  return (
    <ul className={LAYANAN.list}>
      {services.map((service) => (
        <RevealRow key={service.id}>
          <Item asChild className="items-start">
            <button type="button" aria-pressed={service.id === selectedId} onClick={() => onSelect(service.id)}>
              <ItemContent>
                <ItemTitle>{service.name}</ItemTitle>
                <ItemDescription>
                  <span className="font-mono">{service.sku}</span> · {service.category}
                </ItemDescription>
                {service.needs_waiting || service.off_branches.length > 0 ? (
                  <span className={LAYANAN.tags}>
                    {service.needs_waiting ? (
                      <Badge>{t("layanan.tag.wait", { minutes: formatNumber(service.work_minutes ?? 0) })}</Badge>
                    ) : null}
                    {service.off_branches.length > 0 ? (
                      <Badge variant="warning">
                        {service.off_branches.length === 1
                          ? t("layanan.tag.off_one", { branch: branchName(service.off_branches[0]) })
                          : t("layanan.tag.off", { count: service.off_branches.length })}
                      </Badge>
                    ) : null}
                  </span>
                ) : null}
              </ItemContent>
              <ItemActions>
                {t("layanan.price", { price: formatRupiah(service.price), unit: service.unit })}
                {service.tiers.map((tier) => (
                  <span key={tier.min_quantity} className={LAYANAN.tierLine}>
                    {t("layanan.tier", { quantity: formatNumber(tier.min_quantity), price: formatRupiah(tier.price) })}
                  </span>
                ))}
              </ItemActions>
            </button>
          </Item>
        </RevealRow>
      ))}
    </ul>
  );
}
