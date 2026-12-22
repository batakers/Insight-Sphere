import { api, toQuery } from "@/app/lib/api";

export type BranchStatus = "active" | "inactive" | "all";

export interface BranchResponse {
  id: string;
  store_nbr: number;
  /** Store in the training data the AI forecasts follow; null = none. */
  ml_store_nbr: number | null;
  branch_code: string;
  name: string;
  address: string;
  phone: string | null;
  email: string | null;
  opening_time: string | null;
  closing_time: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** One row of `GET /branches`. */
export interface BranchListItem extends BranchResponse {
  /** null for roles that see only their own branch. */
  active_user_count: number | null;
}

/** One store of the AI training data (`GET /branches/ml-stores`). */
export interface MlStoreItem {
  store_nbr: number;
  city: string;
  type: string;
}

/** One entry of `GET /branches/{id}/history`, newest first. */
export interface BranchHistoryItem {
  id: string;
  event_type: string;
  timestamp: string;
  actor_name: string | null;
  changes: { field: string; old: unknown; new: unknown }[];
}

export interface BranchCreateRequest {
  store_nbr: number;
  /** Not sent = the server uses the store with the same number, if there is one. */
  ml_store_nbr?: number | null;
  branch_code: string;
  name: string;
  address: string;
  phone?: string | null;
  email?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
}

export interface BranchUpdateRequest {
  ml_store_nbr?: number | null;
  branch_code?: string;
  name?: string;
  address?: string;
  phone?: string | null;
  email?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
  is_active?: boolean;
}

export interface FetchBranchesParams {
  status?: BranchStatus;
  search?: string;
  skip?: number;
  limit?: number;
}

export function fetchBranches(params: FetchBranchesParams = {}) {
  return api<BranchListItem[]>("/branches", {
    query: toQuery({
      status: params.status,
      search: params.search,
      skip: params.skip,
      limit: params.limit,
    }),
  });
}

export function fetchBranch(branchId: string) {
  return api<BranchResponse>(`/branches/${branchId}`);
}

export function fetchMlStores() {
  return api<MlStoreItem[]>("/branches/ml-stores");
}

export function fetchBranchHistory(branchId: string) {
  return api<BranchHistoryItem[]>(`/branches/${branchId}/history`);
}

export function createBranch(payload: BranchCreateRequest) {
  return api<BranchResponse>("/branches", {
    method: "POST",
    body: payload,
  });
}

export function updateBranch(branchId: string, payload: BranchUpdateRequest) {
  return api<BranchResponse>(`/branches/${branchId}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deactivateBranch(branchId: string) {
  return api<BranchResponse>(`/branches/${branchId}`, {
    method: "DELETE",
  });
}
