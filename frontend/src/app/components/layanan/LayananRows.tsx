"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { LAYANAN } from "@/app/lib/layanan-ui";
import type { ServiceItem } from "@/app/lib/services-client";
import { cn } from "@/app/lib/utils";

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
          <button
            type="button"
            aria-pressed={service.id === selectedId}
            onClick={() => onSelect(service.id)}
            className={cn(LAYANAN.listItem, "items-start", service.id === selectedId && LAYANAN.listItemSelected)}
          >
            <span className={LAYANAN.listText}>
              {service.name}
              <span className={LAYANAN.sku}>
                <span className="font-mono">{service.sku}</span> · {service.category}
              </span>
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
            </span>
            <span className={LAYANAN.priceEnd}>
              {t("layanan.price", { price: formatRupiah(service.price), unit: service.unit })}
              {service.tiers.map((tier) => (
                <span key={tier.min_quantity} className={LAYANAN.tierLine}>
                  {t("layanan.tier", { quantity: formatNumber(tier.min_quantity), price: formatRupiah(tier.price) })}
                </span>
              ))}
            </span>
          </button>
        </RevealRow>
      ))}
    </ul>
  );
}
