"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RevealGroup } from "@/app/components/motion/Reveal";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS } from "@/app/domain/constants";
import { useBranchName } from "@/app/hooks/useBranchName";
import { PROFIL_HISTORY_KEY, PROFIL_ME_KEY, useProfilActions } from "@/app/hooks/useProfilActions";
import { useTranslation } from "@/app/i18n";
import { ApiError } from "@/app/lib/api";
import * as authClient from "@/app/lib/auth-client";
import { branchLabel } from "@/app/lib/nav-menu";
import { PROFIL } from "@/app/lib/profil-ui";
import { LOGIN_HISTORY_LIMIT, buildLoginHistoryRows } from "@/app/lib/profil-view";
import { ROLE_CODES } from "@/app/domain/constants";
import { givesFullAccess } from "@/app/lib/pengguna-view";
import { ApprovalPinSheet } from "../profil/ApprovalPinSheet";
import { ChangePinSheet } from "../profil/ChangePinSheet";
import { DataDiriCard } from "../profil/DataDiriCard";
import { LoginHistoryCard } from "../profil/LoginHistoryCard";
import { ProfilHeader } from "../profil/ProfilHeader";
import { ProfilErrorNote, ProfilSkeleton, type ProfilLoadError } from "../profil/ProfilStates";
import { SecurityCard, type SecurityNotice } from "../profil/SecurityCard";
import { TwoFactorDisableSheet } from "../profil/TwoFactorDisableSheet";
import { TwoFactorSetupSheet } from "../profil/TwoFactorSetupSheet";

type OpenSheet = "pin" | "approval" | "twofa_on" | "twofa_off" | null;

/** A session that is gone is not worth retrying; anything else is, once. */
function retryOnce(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status === 401) return false;
  return failureCount < 1;
}

function loadError(error: unknown, onlyHistory: boolean): ProfilLoadError {
  if (!(error instanceof ApiError) || error.status === 503 || error.status === 504) return "network";
  if (error.status === 401) return "session";
  return onlyHistory ? "history" : "server";
}

/**
 * Profil (R9, SPEC 7 Tahap 1R). The page fetches; the cards only receive
 * data and handlers. Real data only: `GET /auth/me` and
 * `GET /auth/login-history` through the `/api/auth/*` proxies, plus the
 * branch name from `GET /branches`. Parts of the board without an API are
 * left out (SPEC 4.10); see the R9 "Hasilnya" in SPEC.md.
 */
export function ProfilPage() {
  const { t, lang } = useTranslation();
  const { logout } = useAuth();
  const actions = useProfilActions();
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [notice, setNotice] = useState<SecurityNotice | null>(null);

  const meQuery = useQuery({
    queryKey: PROFIL_ME_KEY,
    queryFn: () => authClient.fetchMe(),
    retry: retryOnce,
    // Fresh on every visit: the 2FA status and the sign-ins may have changed elsewhere.
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const historyQuery = useQuery({
    queryKey: PROFIL_HISTORY_KEY,
    queryFn: () => authClient.fetchLoginHistory(LOGIN_HISTORY_LIMIT),
    retry: retryOnce,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const me = meQuery.data ?? null;
  const branchName = useBranchName(me?.store_nbr ?? null);
  const rows = useMemo(
    () => (historyQuery.data ? buildLoginHistoryRows(historyQuery.data, lang) : null),
    [historyQuery.data, lang],
  );

  const failedQuery = meQuery.isError ? meQuery : historyQuery.isError ? historyQuery : null;
  const retrying = meQuery.isFetching || historyQuery.isFetching;
  const retry = useCallback(() => {
    if (meQuery.isError) void meQuery.refetch();
    if (historyQuery.isError) void historyQuery.refetch();
  }, [meQuery, historyQuery]);

  const closeSheet = useCallback(() => setSheet(null), []);
  const openSheet = (next: Exclude<OpenSheet, null>) => {
    setNotice(null);
    setSheet(next);
  };

  let branch: string | null = null;
  if (me) {
    const label = branchLabel(me.role, me.store_nbr, ROLE_SETS.adminOwner);
    if (label.key === "shell.branch.own") branch = branchName ?? t(label.key, label.params);
    else branch = t(label.key);
  }

  return (
    <div className={PROFIL.page}>
      <ProfilHeader
        name={me ? me.full_name?.trim() || me.username : null}
        role={me ? t(`um.role.${me.role}`) : null}
        branch={branch}
        onLogout={() => void logout()}
      />

      {failedQuery ? (
        <ProfilErrorNote
          error={loadError(failedQuery.error, failedQuery === historyQuery)}
          onRetry={retry}
          retrying={retrying}
        />
      ) : null}

      {me?.is_demo ? <p className={PROFIL.help}>{t("profil.demo.locked")}</p> : null}

      {me ? (
        <RevealGroup className={PROFIL.cards}>
          <DataDiriCard
            user={me}
            twoFactorEnabled={me.two_factor_enabled}
            locked={me.is_demo}
            onSave={actions.saveProfile}
          />
          <SecurityCard
            twoFactorEnabled={me.two_factor_enabled}
            locked={me.is_demo}
            notice={notice}
            approvalPin={me.approval_pin ?? null}
            onChangePin={() => openSheet("pin")}
            onSetApprovalPin={() => openSheet("approval")}
            onEnableTwoFactor={() => openSheet("twofa_on")}
            onDisableTwoFactor={() => openSheet("twofa_off")}
          />
          <LoginHistoryCard rows={rows} loading={historyQuery.isPending} failed={historyQuery.isError} />
        </RevealGroup>
      ) : meQuery.isPending ? (
        <ProfilSkeleton />
      ) : null}

      {me && sheet === "pin" ? (
        <ChangePinSheet
          fullAccess={givesFullAccess(me.role)}
          twoFactorEnabled={me.two_factor_enabled}
          onClose={closeSheet}
          onSubmit={actions.changePin}
          onChanged={() => {
            setSheet(null);
            setNotice("pin_changed");
          }}
        />
      ) : null}
      {me && sheet === "approval" ? (
        <ApprovalPinSheet
          twoFactorEnabled={me.two_factor_enabled}
          onClose={closeSheet}
          onSubmit={actions.setApprovalPin}
          onSaved={() => {
            setSheet(null);
            setNotice("approval_pin_set");
          }}
        />
      ) : null}
      {me && sheet === "twofa_on" ? (
        <TwoFactorSetupSheet
          username={me.username}
          onClose={closeSheet}
          startSetup={actions.startTwoFactorSetup}
          verifySetup={actions.verifyTwoFactorSetup}
          onEnabled={() => setNotice("twofa_on")}
        />
      ) : null}
      {me && sheet === "twofa_off" ? (
        <TwoFactorDisableSheet
          required={me.role === ROLE_CODES.admin}
          onClose={closeSheet}
          onSubmit={actions.disableTwoFactor}
          onDisabled={() => {
            setSheet(null);
            setNotice("twofa_off");
          }}
        />
      ) : null}
    </div>
  );
}
