"use client";

import type { ReactNode } from "react";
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

function Result({ row }: { row: LoginHistoryRow }) {
  const { t } = useTranslation();
  const label = t(`profil.history.result.${row.result}`);
  if (row.tone === "warning") return <span className={PROFIL.resultWarning}>{label}</span>;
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
        <div className={PROFIL.tableWrap}>
          <table className={PROFIL.table}>
            <caption className="sr-only">{t("profil.history.title")}</caption>
            <thead>
              <tr>
                <th scope="col" className={`${PROFIL.th} w-[30%]`}>
                  {t("profil.history.time")}
                </th>
                <th scope="col" className={`${PROFIL.th} w-[30%]`}>
                  {t("profil.history.device")}
                </th>
                <th scope="col" className={`${PROFIL.th} w-[20%]`}>
                  {t("profil.history.ip")}
                </th>
                <th scope="col" className={`${PROFIL.th} w-[20%]`}>
                  {t("profil.history.result")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className={`${PROFIL.td} tabular-nums`}>{row.time}</td>
                  <td className={PROFIL.td}>{device(row)}</td>
                  <td className={`${PROFIL.td} tabular-nums`}>{ip(row)}</td>
                  <td className={PROFIL.td}>
                    <Result row={row} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className={PROFIL.list}>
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
    <section aria-labelledby="profil-history-title" className={PROFIL.cardTight}>
      <div className={PROFIL.cardHead}>
        <h2 id="profil-history-title" className={PROFIL.cardTitle}>
          {t("profil.history.title")}
        </h2>
        {rows && rows.length > 0 ? (
          <span className={PROFIL.cardNote}>{t("profil.history.latest", { count: rows.length })}</span>
        ) : null}
      </div>
      {body}
    </section>
  );
}
