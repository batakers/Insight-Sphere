"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createPinResetLink,
  deleteUser,
  describeAuthError,
  fetchInvitations,
  fetchInviteLink,
  fetchUsers,
  inviteUser,
  revokeInvitation,
  unlockUserLogin,
  updateUser,
  type BackendUser,
  type BackendUserListItem,
  type InviteUserRequest,
  type PendingInvite,
  type PinConfirmation,
  type PinResetLink,
  type UserUpdateRequest,
} from "@/app/lib/auth-client";
import { fetchBranches, type BranchResponse } from "@/app/lib/branch-client";
import { PENGGUNA_RULES } from "@/app/lib/pengguna-view";

/** Query keys of the Pengguna page. `["auth", "me"]` is the shell's copy of the own account. */
export const PENGGUNA_USERS_KEY = ["pengguna", "users"] as const;
export const PENGGUNA_INVITES_KEY = ["pengguna", "invites"] as const;
export const PENGGUNA_BRANCHES_KEY = ["pengguna", "branches"] as const;
const AUTH_ME_KEY = ["auth", "me"] as const;

/** The branch fields the page needs (names, and which ones can take new accounts). */
export type PenggunaBranch = Pick<BranchResponse, "store_nbr" | "name" | "is_active">;

export interface PenggunaDataState {
  /** null until `GET /auth/users` answered once. */
  users: BackendUserListItem[] | null;
  /** null until the waiting invites answered once. */
  invites: PendingInvite[] | null;
  /** null until the branch list answered once (names fall back to "Cabang N"). */
  branches: PenggunaBranch[] | null;
  /** First load: users or invites have not answered yet. */
  isLoading: boolean;
  /** The latest attempt of one of the lists failed. Old rows stay on screen. */
  isError: boolean;
  /** When the users on screen arrived (device clock, ms). */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

/**
 * Live data for Pengguna: every account in one request (a store has tens;
 * the API allows 500), the waiting invites, and every branch, active or not, so an account on a
 * closed branch still shows its name. Lists refresh when the window comes
 * back into focus; after a change they are reloaded by `usePenggunaActions`.
 */
export function usePenggunaData(enabled: boolean): PenggunaDataState {
  const [isRetrying, setIsRetrying] = useState(false);

  const users = useQuery({
    queryKey: PENGGUNA_USERS_KEY,
    queryFn: () => fetchUsers({ limit: PENGGUNA_RULES.fetchLimit }),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const invites = useQuery({
    queryKey: PENGGUNA_INVITES_KEY,
    queryFn: () => fetchInvitations(PENGGUNA_RULES.fetchLimit),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const branches = useQuery({
    queryKey: PENGGUNA_BRANCHES_KEY,
    queryFn: () => fetchBranches({ status: "all", limit: 200 }),
    enabled,
    staleTime: 5 * 60_000,
  });

  const { refetch: refetchUsers } = users;
  const { refetch: refetchInvites } = invites;
  const { refetch: refetchBranches } = branches;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void Promise.all([refetchUsers(), refetchInvites(), refetchBranches()]).finally(() => setIsRetrying(false));
  }, [refetchBranches, refetchInvites, refetchUsers]);

  return {
    users: users.data ?? null,
    invites: invites.data ?? null,
    branches: branches.data ?? null,
    isLoading: enabled && (users.isPending || invites.isPending),
    isError: enabled && (users.isError || invites.isError || branches.isError),
    updatedAt: users.data !== undefined && users.dataUpdatedAt > 0 ? users.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}

/** What went wrong, from `describeAuthError` (status 0 = never reached our server). */
export interface PenggunaFailure {
  status: number;
  detail: unknown;
}

/** Server answer of one action: the data, or what went wrong. */
export type PenggunaResult<T> = { ok: true; data: T } | { ok: false; failure: PenggunaFailure };

export interface PenggunaActions {
  /** `PATCH /auth/users/{id}` with only the changed fields. */
  update: (userId: string, changes: UserUpdateRequest) => Promise<PenggunaResult<BackendUserListItem>>;
  /** `DELETE /auth/users/{id}` (soft delete: `is_active` false). */
  deactivate: (userId: string) => Promise<PenggunaResult<BackendUserListItem>>;
  /** `PATCH /auth/users/{id}` with `is_active: true`. */
  reactivate: (userId: string, confirmation?: PinConfirmation) => Promise<PenggunaResult<BackendUserListItem>>;
  /** `POST /auth/users/{id}/unlock-login`. */
  unlock: (userId: string) => Promise<PenggunaResult<{ message: string }>>;
  /** `POST /auth/users/{id}/reset-pin-link`: the link to send, the PIN itself is set by the employee. */
  resetPin: (userId: string, confirmation?: PinConfirmation) => Promise<PenggunaResult<PinResetLink>>;
  /** `POST /auth/invite-user`. */
  invite: (request: InviteUserRequest) => Promise<PenggunaResult<PendingInvite>>;
  /** `POST /auth/invitations/{id}/link`: the link of a waiting owner or admin invite. */
  inviteLink: (inviteId: string, confirmation: PinConfirmation) => Promise<PenggunaResult<{ link: string }>>;
  /** `DELETE /auth/invitations/{id}`: its link stops working. */
  revokeInvite: (inviteId: string) => Promise<PenggunaResult<void>>;
}

/**
 * Server calls of the Pengguna page, through `auth-client` and its Next
 * auth proxies. A result is returned only after the server answered,
 * so the panel shows "saved" only then. After a confirmed change the list is
 * reloaded (React Query invalidate) and, when the account is the admin's own,
 * the shell's copy is replaced so the sidebar name follows.
 */
export function usePenggunaActions(): PenggunaActions {
  const queryClient = useQueryClient();

  return useMemo<PenggunaActions>(() => {
    const reloadUsers = () => queryClient.invalidateQueries({ queryKey: PENGGUNA_USERS_KEY });
    const reloadInvites = () => queryClient.invalidateQueries({ queryKey: PENGGUNA_INVITES_KEY });

    async function run<T>(call: () => Promise<T>, reload?: () => Promise<void>): Promise<PenggunaResult<T>> {
      try {
        const data = await call();
        await reload?.();
        return { ok: true, data };
      } catch (error) {
        return { ok: false, failure: describeAuthError(error) };
      }
    }

    const syncOwnAccount = (saved: BackendUserListItem) => {
      queryClient.setQueryData<BackendUser | null>(AUTH_ME_KEY, (current) =>
        current && current.id === saved.id ? { ...current, ...saved } : current,
      );
    };

    return {
      update: async (userId, changes) => {
        const result = await run(() => updateUser(userId, changes), reloadUsers);
        if (result.ok) syncOwnAccount(result.data);
        return result;
      },
      deactivate: (userId) => run(() => deleteUser(userId), reloadUsers),
      reactivate: (userId, confirmation) =>
        run(() => updateUser(userId, { is_active: true, ...confirmation }), reloadUsers),
      unlock: (userId) => run(() => unlockUserLogin(userId), reloadUsers),
      resetPin: (userId, confirmation) => run(() => createPinResetLink(userId, confirmation)),
      invite: (request) => run(() => inviteUser(request), reloadInvites),
      inviteLink: (inviteId, confirmation) => run(() => fetchInviteLink(inviteId, confirmation)),
      revokeInvite: (inviteId) => run(() => revokeInvitation(inviteId), reloadInvites),
    };
  }, [queryClient]);
}
