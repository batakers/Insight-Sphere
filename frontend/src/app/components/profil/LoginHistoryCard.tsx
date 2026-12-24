"use client";

import type { ReactNode } from "react";
import { Badge } from "@/app/components/ui/badge";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/app/components/ui/table";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import type { LoginHistoryRow } from "@/app/lib/profil-view";
import { HistorySkeletonRows } from "./ProfilStates";

interface LoginHistoryCardProps {
  /** Null while loading or when the rows could not be loaded. */
  rows: readonly LoginHistoryRow[] | null;
  loading: boolean;
  /**
   * The last load failed. The page shows the one error note; this card dims
   * the rows it still has, or says they are missing ("Keadaan layar").
   */
  failed: boolean;
}

const TITLE_ID = "profil-history-title";

function Result({ row }: { row: LoginHistoryRow }) {
  const { t } = useTranslation();
  const label = t(`profil.history.result.${row.result}`);
  if (row.tone === "warning") return <Badge variant="warning">{label}</Badge>;
  return <span className={row.tone === "muted" ? PROFIL.resultMuted : PROFIL.resultPlain}>{label}</span>;
}

/**
 * Kartu "Riwayat masuk" (papan Profil): 5 percobaan masuk terakhir dari
 * `GET /auth/login-history`, dengan waktu WIB, perangkat, IP yang dipotong,
 * dan hasil dalam kata. Tabel mulai 768 px, daftar di HP.
 */
export function LoginHistoryCard({ rows, loading, failed }: LoginHistoryCardProps) {
  const { t } = useTranslation();
  const device = (row: LoginHistoryRow) => row.device ?? t("profil.history.device_unknown");
  const ip = (row: LoginHistoryRow) => row.ip ?? "—";

  let body: ReactNode;
  if (loading && !rows) {
    body = <HistorySkeletonRows />;
  } else if (!rows) {
    body = <p className={PROFIL.empty}>{failed ? t("profil.history.unavailable") : t("profil.history.empty")}</p>;
  } else if (rows.length === 0) {
    body = <p className={PROFIL.empty}>{t("profil.history.empty")}</p>;
  } else {
    body = (
      <div className={failed ? PROFIL.stale : undefined}>
        <Table aria-labelledby={TITLE_ID} className="mt-2 hidden md:table">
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

        <ul aria-labelledby={TITLE_ID} className={PROFIL.list}>
          {rows.map((row) => (
            <li key={row.id} className={PROFIL.listItem}>
              <span className={PROFIL.listTop}>
                <span className="tabular-nums">{row.time}</span>
                <Result row={row} />
              </span>
              <span className={PROFIL.listSub}>
                {device(row)} · <span className="tabular-nums">{ip(row)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <Card aria-labelledby={TITLE_ID}>
      <CardContent className={PROFIL.cardHead}>
        <CardTitle id={TITLE_ID}>{t("profil.history.title")}</CardTitle>
        {rows && rows.length > 0 ? (
          <span className={PROFIL.cardNote}>{t("profil.history.latest", { count: rows.length })}</span>
        ) : null}
      </CardContent>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
