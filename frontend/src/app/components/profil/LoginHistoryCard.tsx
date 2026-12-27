"use client";

import type { ReactNode } from "react";
import { Badge } from "@/app/components/ui/badge";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { Item } from "@/app/components/ui/item";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/app/components/ui/table";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import type { LoginHistoryRow } from "@/app/lib/profil-view";
import { HistorySkeletonRows } from "./ProfilStates";
import { EmptyNote, Note } from "../Notes";

interface LoginHistoryCardProps {
  /** Sign-ins and failed tries are two cards, so failures never push a sign-in off the list. */
  kind: "signed_in" | "failed";
  /** Null while loading or when the rows could not be loaded. */
  rows: readonly LoginHistoryRow[] | null;
  loading: boolean;
  /**
   * The last load failed. The page shows the one error note; this card dims
   * the rows it still has, or says they are missing ("Keadaan layar").
   */
  failed: boolean;
}


function Result({ row }: { row: LoginHistoryRow }) {
  const { t } = useTranslation();
  const label = t(`profil.history.result.${row.result}`);
  if (row.tone === "warning") return <Badge variant="warning">{label}</Badge>;
  return <span className={PROFIL.resultPlain}>{label}</span>;
}

/**
 * Kartu "Riwayat masuk" (papan Profil): 5 baris terakhir dari
 * `GET /auth/login-history`, dengan waktu WIB, perangkat, IP yang dipotong,
 * dan hasil dalam kata. Tabel mulai 768 px, daftar di HP.
 */
export function LoginHistoryCard({ kind, rows, loading, failed }: LoginHistoryCardProps) {
  const { t } = useTranslation();
  const titleId = `profil-history-${kind}`;
  const device = (row: LoginHistoryRow) => row.device ?? t("profil.history.device_unknown");
  const ip = (row: LoginHistoryRow) => row.ip ?? "—";

  let body: ReactNode;
  if (loading && !rows) {
    body = <HistorySkeletonRows />;
  } else if (!rows || rows.length === 0) {
    body = <EmptyNote title={t(!rows && failed ? "profil.history.unavailable" : "profil.history.empty")} />;
  } else {
    body = (
      <div className={failed ? PROFIL.stale : undefined}>
        {rows.some((row) => row.result === "awaiting_code") ? (
          <Note tone="warning" className="mt-2">{t("profil.history.not_you")}</Note>
        ) : null}
        <Table aria-labelledby={titleId} className="mt-2 hidden md:table">
          <TableHeader>
            <TableRow>
              <TableHead className="w-[30%]">{t("profil.history.time")}</TableHead>
              <TableHead className="w-[30%]">{t("profil.history.device")}</TableHead>
              <TableHead className="w-[20%]">{t("profil.history.ip")}</TableHead>
              <TableHead className="w-[20%]">{t("profil.history.result")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="tabular-nums">{row.time}</TableCell>
                <TableCell>{device(row)}</TableCell>
                <TableCell className="tabular-nums">{ip(row)}</TableCell>
                <TableCell>
                  <Result row={row} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <ul aria-labelledby={titleId} className={PROFIL.list}>
          {rows.map((row) => (
            <Item key={row.id} asChild variant="static" className="flex-col items-stretch gap-0.5 py-2.5">
              <li>
                <span className={PROFIL.listTop}>
                  <span className="tabular-nums">{row.time}</span>
                  <Result row={row} />
                </span>
                <span className={PROFIL.listSub}>
                  {device(row)} · <span className="tabular-nums">{ip(row)}</span>
                </span>
              </li>
            </Item>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <Card aria-labelledby={titleId}>
      <CardContent className={PROFIL.cardHead}>
        <CardTitle id={titleId}>
          {t(kind === "failed" ? "profil.history.failed_title" : "profil.history.title")}
        </CardTitle>
        {rows && rows.length > 0 ? (
          <span className={PROFIL.cardNote}>{t("profil.history.latest", { count: rows.length })}</span>
        ) : null}
      </CardContent>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
