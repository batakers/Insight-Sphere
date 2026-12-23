import { api } from "@/app/lib/api";

/** One set for every branch (SPEC 4.15). Empty texts mean the built-in ones. */
export interface StoreSettingsValues {
  store_name: string;
  /** Empty: the store name. */
  receipt_name: string;
  receipt_thanks: string;
  receipt_show_cashier: boolean;
  /** Open the print window after a sale. */
  receipt_auto_print: boolean;
}

export interface StoreSettings extends StoreSettingsValues {
  /** null until saved once. */
  updated_at: string | null;
  updated_by_name: string | null;
}

export const fetchStoreSettings = () => api<StoreSettings>("/settings");

/** Admin and owner only. */
export const saveStoreSettings = (values: StoreSettingsValues) =>
  api<StoreSettings>("/settings", { method: "PUT", body: values });

export interface PublicStore {
  /** null when it is not set. */
  storeName: string | null;
  isDemo: boolean;
}

/** For the sign-in page, without a session; null when the server does not answer. */
export async function fetchPublicStore(): Promise<PublicStore | null> {
  try {
    const response = await fetch("/api/store", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as { store_name?: unknown; is_demo?: unknown };
    return {
      storeName: typeof data.store_name === "string" && data.store_name ? data.store_name : null,
      isDemo: data.is_demo === true,
    };
  } catch {
    return null;
  }
}
