/**
 * The one branch choice of admin and owner (T2-25): the sidebar picker and the
 * "Cabang" filter of every page read and write the same value. Cashiers and
 * stock managers have no choice; they always work in their own branch, which
 * the server enforces too.
 */

export const BRANCH_SCOPE_KEY = "ritma_branch_scope";

export interface ScopeBranch {
  store_nbr: number;
  name: string;
}

/** The choice belongs to one account: the next person on this device starts at all branches. */
export function formatScope(userId: string, store: number | null): string {
  return JSON.stringify({ user: userId, store });
}

export function parseScope(raw: string | null, userId: string | null): number | null {
  if (!raw || userId == null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { user, store } = value as { user?: unknown; store?: unknown };
    return user === userId && typeof store === "number" && Number.isInteger(store) && store > 0 ? store : null;
  } catch {
    return null;
  }
}

export interface BranchScope {
  /** What admin or owner picked; null = all branches, and always null for branch roles. */
  picked: number | null;
  /** The branch to ask the server for; null = all branches (or no branch set, for a branch role). */
  storeNbr: number | null;
}

export function resolveScope(input: {
  canChoose: boolean;
  ownStore: number | null;
  stored: number | null;
  /** Active branches; null until the server answered. */
  branches: readonly ScopeBranch[] | null;
}): BranchScope {
  if (!input.canChoose) return { picked: null, storeNbr: input.ownStore };
  const gone =
    input.stored != null &&
    input.branches != null &&
    !input.branches.some((branch) => branch.store_nbr === input.stored);
  const picked = gone ? null : input.stored;
  return { picked, storeNbr: picked };
}

/**
 * The branch the till sells from. An open shift wins. With several branches
 * and no choice there is none: the catalogue would list each item once per branch.
 */
export function tillBranch(input: {
  shiftStore: number | null;
  storeNbr: number | null;
  branches: readonly ScopeBranch[] | null;
}): number | null {
  if (input.shiftStore != null) return input.shiftStore;
  if (input.storeNbr != null) return input.storeNbr;
  return input.branches?.length === 1 ? input.branches[0].store_nbr : null;
}

const listeners = new Set<() => void>();

export function subscribeScope(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Kept in memory as well: private browsing may refuse localStorage. */
let memory: string | null = null;

export function readScope(): string | null {
  try {
    return window.localStorage.getItem(BRANCH_SCOPE_KEY) ?? memory;
  } catch {
    return memory;
  }
}

export function writeScope(raw: string): void {
  memory = raw;
  try {
    window.localStorage.setItem(BRANCH_SCOPE_KEY, raw);
  } catch {
    // The choice then lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}
