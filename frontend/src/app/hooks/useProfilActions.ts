"use client";

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import * as authClient from "@/app/lib/auth-client";
import type { BackendUser, TwoFactorEnableResponse, TwoFactorSetupInitResponse } from "@/app/lib/auth-client";
import type { ProfileSaveRequest, ServerFailure } from "@/app/lib/profil-view";

/** Query keys of the Profil page (R9). `["auth", "me"]` is the shell's copy. */
export const PROFIL_ME_KEY = ["profil", "me"] as const;
export const PROFIL_HISTORY_KEY = ["profil", "login-history"] as const;
const AUTH_ME_KEY = ["auth", "me"] as const;

/** Server answer of one Profil action: the data, or what went wrong. */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; failure: ServerFailure };

function toFailure(error: unknown): ServerFailure {
  if (error instanceof ApiError) {
    const raw = error.raw as { detail?: unknown; code?: unknown } | undefined;
    return { status: error.status, detail: raw?.detail, code: raw?.code };
  }
  // Never reached our server (offline, DNS).
  return { status: 0 };
}

async function run<T>(call: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await call() };
  } catch (error) {
    return { ok: false, failure: toFailure(error) };
  }
}

export interface ProfilActions {
  /** Changes, plus `current_pin` (and `code`) when the email changes. */
  saveProfile: (changes: ProfileSaveRequest) => Promise<ActionResult<BackendUser>>;
  changePin: (payload: {
    current_pin: string;
    code?: string;
    new_pin: string;
  }) => Promise<ActionResult<{ message: string }>>;
  setApprovalPin: (payload: {
    new_pin: string;
    current_pin: string;
    code?: string;
  }) => Promise<ActionResult<{ message: string }>>;
  /** The key and QR go straight back to the setup sheet; nothing is cached. */
  startTwoFactorSetup: () => Promise<ActionResult<TwoFactorSetupInitResponse>>;
  /** The backup codes go straight back to the setup sheet; nothing is cached. */
  verifyTwoFactorSetup: (payload: {
    setup_token: string;
    code: string;
    pin: string;
  }) => Promise<ActionResult<TwoFactorEnableResponse>>;
  disableTwoFactor: (payload: { pin: string; code: string }) => Promise<ActionResult<{ message: string }>>;
}

/**
 * Server calls of the Profil page, through `auth-client` and the
 * `/api/auth/*` proxies. Plain async functions instead of React Query
 * mutations: a mutation keeps its result in the query cache for minutes,
 * and the 2FA key and backup codes must live only in the sheet's state.
 * After a confirmed change the profile is put in (or reloaded into) both
 * the page cache and the shell's `["auth", "me"]`, so the sidebar name and
 * the 2FA status follow. PIN and 2FA changes sign out other sessions; the
 * proxy renews this session's cookie (`session-renewal.ts`).
 */
export function useProfilActions(): ProfilActions {
  const queryClient = useQueryClient();

  return useMemo<ProfilActions>(() => {
    const reloadProfile = () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: PROFIL_ME_KEY }),
        queryClient.invalidateQueries({ queryKey: AUTH_ME_KEY }),
      ]);

    return {
      saveProfile: async (changes) => {
        const result = await run(() => authClient.updateMe(changes));
        if (result.ok) {
          queryClient.setQueryData(PROFIL_ME_KEY, result.data);
          queryClient.setQueryData(AUTH_ME_KEY, result.data);
        }
        return result;
      },
      changePin: async (payload) => {
        const result = await run(() => authClient.changePin(payload));
        if (result.ok) await reloadProfile(); // the account may have waited for this (`secure_steps`)
        return result;
      },
      setApprovalPin: async (payload) => {
        const result = await run(() => authClient.setApprovalPin(payload));
        if (result.ok) await reloadProfile();
        return result;
      },
      startTwoFactorSetup: () => run(() => authClient.twoFaSetupInit()),
      verifyTwoFactorSetup: async (payload) => {
        const result = await run(() => authClient.twoFaSetupVerify(payload));
        if (result.ok) void reloadProfile();
        return result;
      },
      disableTwoFactor: async (payload) => {
        const result = await run(() => authClient.twoFaDisable(payload));
        if (result.ok) void reloadProfile();
        return result;
      },
    };
  }, [queryClient]);
}
