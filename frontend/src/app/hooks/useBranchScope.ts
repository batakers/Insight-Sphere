"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS, hasRole } from "@/app/domain/constants";
import { useActiveBranches } from "@/app/hooks/useBranchName";
import {
  formatScope,
  parseScope,
  readScope,
  resolveScope,
  subscribeScope,
  writeScope,
  type BranchScope,
  type ScopeBranch,
} from "@/app/lib/branch-scope";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";

export interface BranchScopeState extends BranchScope {
  /** Admin and owner choose; other roles stay in their own branch. */
  canChoose: boolean;
  /** Active branches the account may see; null until the server answered. */
  branches: readonly ScopeBranch[] | null;
  choose: (storeNbr: number | null) => void;
}

/** The branch every page works with. See `lib/branch-scope.ts`. */
export function useBranchScope(): BranchScopeState {
  const { user, role } = useAuth();
  const userId = user?.id ?? null;
  const canChoose = hasRole(ROLE_SETS.adminOwner, role);
  const raw = useSyncExternalStore(subscribeScope, readScope, () => null);
  const branches = useActiveBranches(canChoose && user != null && !isDemoDataEnabled());
  const { picked, storeNbr } = resolveScope({
    canChoose,
    ownStore: user?.storeNbr ?? null,
    stored: parseScope(raw, userId),
    branches,
  });
  const choose = useCallback(
    (next: number | null) => {
      if (userId != null) writeScope(formatScope(userId, next));
    },
    [userId],
  );
  return { canChoose, picked, storeNbr, branches, choose };
}

/** A page's filter whose "Cabang" part is the shared choice. */
export function useScopedFilter<F extends { storeNbr: number | null }>(
  initial: F,
): [F, (patch: Partial<F>) => void] {
  const { picked, choose } = useBranchScope();
  const [own, setOwn] = useState(initial);
  const filter = useMemo(() => ({ ...own, storeNbr: picked }), [own, picked]);
  const update = useCallback(
    (patch: Partial<F>) => {
      if (patch.storeNbr !== undefined) choose(patch.storeNbr);
      setOwn((current) => ({ ...current, ...patch }));
    },
    [choose],
  );
  return [filter, update];
}

/** Page number of a list; another branch starts again at page 1. */
export function usePageOfBranch(storeNbr: number | null): [number, (page: number) => void] {
  const [state, setState] = useState({ storeNbr, page: 1 });
  if (state.storeNbr !== storeNbr) setState({ storeNbr, page: 1 });
  const setPage = useCallback((page: number) => setState((current) => ({ ...current, page })), []);
  return [state.storeNbr === storeNbr ? state.page : 1, setPage];
}
