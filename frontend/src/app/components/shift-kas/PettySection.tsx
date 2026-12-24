"use client";

import { Plus } from "lucide-react";
import { RevealGroup, RevealRow } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { Skeleton } from "@/app/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from "@/app/components/ui/table";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { GERAK } from "@/app/lib/pergerakan-ui";
import { summarizePetty, type PettyRow } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { LIST_CARD } from "../ListCard";
import { branchLabel, shortDate } from "./shift-text";

interface PettySectionProps {
  titleId: string;
  day: string;
  isToday: boolean;
  /** null while loading: no zeros. */
  rows: PettyRow[] | null;
  /** null when nothing can be recorded: another day, no open shift, or sample data. */
  onRecord: (() => void) | null;
}

/** "Kas kecil hari ini" (board, under the shifts): what left and entered the drawers that day. */
export function PettySection({ titleId, day, isToday, rows, onRecord }: PettySectionProps) {
  const { t, lang } = useTranslation();
  const summary = rows ? summarizePetty(rows) : null;
  const facts =
    summary && summary.count > 0
      ? [
          t("shiftkas.petty.count", { count: formatNumber(summary.count) }),
          summary.expense > 0 ? t("shiftkas.petty.out", { amount: formatRupiah(summary.expense) }) : null,
          summary.income > 0 ? t("shiftkas.petty.in", { amount: formatRupiah(summary.income) }) : null,
        ]
          .filter((part): part is string => part != null)
          .join(" · ")
      : null;
  const amount = (row: PettyRow) => formatRupiah(row.amount, { signed: row.amount > 0 });
  const branch = (row: PettyRow) => branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
  const by = (row: PettyRow) => row.by ?? t("shiftkas.petty.by_unknown");

  return (
    <RevealGroup className="mt-4">
      <Card aria-labelledby={titleId} className={LIST_CARD}>
        <CardContent className={GERAK.sectionHead}>
          <div className="min-w-0">
            <h2 id={titleId} className={GERAK.sectionTitle}>
              {isToday ? t("shiftkas.petty.title_today") : t("shiftkas.petty.title_day", { date: shortDate(day, lang) })}
            </h2>
            {facts ? <p className={GERAK.sectionFacts}>{facts}</p> : null}
          </div>
          {onRecord ? (
            <Button variant="outline" onClick={onRecord}>
              <Plus aria-hidden="true" />
              {t("shiftkas.petty.add")}
            </Button>
          ) : null}
        </CardContent>

        {rows == null ? (
          <div role="status" aria-label={t("shiftkas.petty.loading")} className="appear-late px-2 py-2">
            <Skeleton aria-hidden="true" className="h-8 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <CardContent className={GERAK.sectionEmpty}>
            {isToday ? t("shiftkas.petty.empty_today") : t("shiftkas.petty.empty_day")}
            {isToday && !onRecord ? ` ${t("shiftkas.petty.needs_shift")}` : null}
          </CardContent>
        ) : (
          <>
            <CardContent className="hidden md:block">
              <Table aria-labelledby={titleId}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("shiftkas.table.time")}</TableHead>
                    <TableHead>{t("shiftkas.petty.purpose")}</TableHead>
                    <TableHead>{t("shiftkas.table.branch")}</TableHead>
                    <TableHead>{t("shiftkas.petty.by")}</TableHead>
                    <TableHead className="text-right">{t("shiftkas.petty.amount")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className={GERAK.time}>{formatClock(row.minutes, lang)}</TableCell>
                      <TableRowHead className="break-words">{row.description}</TableRowHead>
                      <TableCell>{branch(row)}</TableCell>
                      <TableCell>{by(row)}</TableCell>
                      <TableCell className={GERAK.money}>{amount(row)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
            <ul aria-labelledby={titleId} className={cn(GERAK.list, "md:hidden")}>
              {rows.map((row) => (
                <Item key={row.id} asChild variant="static">
                  <RevealRow>
                    <span className={GERAK.listTime}>{formatClock(row.minutes, lang)}</span>
                    <ItemContent>
                      <ItemTitle className="text-body break-words">{row.description}</ItemTitle>
                      <ItemDescription>{`${branch(row)} · ${by(row)}`}</ItemDescription>
                    </ItemContent>
                    <ItemActions className="whitespace-nowrap">{amount(row)}</ItemActions>
                  </RevealRow>
                </Item>
              ))}
            </ul>
          </>
        )}
      </Card>
    </RevealGroup>
  );
}
