/** Perkiraan AI demo (`/api/analytics/forecasts`, SPEC 4.7). Datanya dari supermarket Favorita, bukan dari toko. */
import { api, toQuery } from "@/app/lib/api";

export const HORIZONS = [7, 14, 21, 28] as const;
export type Horizon = (typeof HORIZONS)[number];

export interface ForecastDriver {
  factor: "sales" | "holiday" | "payday" | "weekday";
  /** Added to the forecast per day, compared with the usual forecast. */
  effect: number;
  /**
   * The factor now and its average over the 28 days before: units a day, holidays within the horizon,
   * days since payday, or the weekday (0 = Monday).
   */
  now: number | null;
  usual: number | null;
}

export interface Forecast {
  store_nbr: number;
  branch_name: string;
  family: string;
  favorita_store: number;
  /** Units over the horizon, and over the same number of days before it. */
  total: number;
  previous: number | null;
  /** 0.1 = 10% more; null when less than one a day was sold. */
  change: number | null;
  /** The usual forecast per day. */
  usual: number;
  /** Units per window of the horizon, oldest first; the last one ended yesterday. */
  history: number[];
  drivers: ForecastDriver[];
}

export interface HorizonAccuracy {
  horizon_days: Horizon;
  /** Total difference divided by total sold (WAPE); 0.14 = 14%. */
  wape: number;
  /** The same for a plain average of the last 28 days. */
  usual_wape: number;
  /** Units per day. */
  mae: number;
  /** Above zero: forecasts too high. */
  bias: number;
  r2: number;
  forecasts: number;
}

export interface ForecastList {
  horizon_days: Horizon;
  /** Null until the nightly batch has run once. */
  date_from: string | null;
  date_to: string | null;
  /** Of this horizon, from the last batch that went well. */
  accuracy: HorizonAccuracy | null;
  items: Forecast[];
}

const query = (horizon: Horizon, storeNbr: number | null) =>
  toQuery({ horizon_days: horizon, ...(storeNbr === null ? {} : { store_nbr: storeNbr }) });

export const fetchForecasts = (horizon: Horizon, storeNbr: number | null) =>
  api<ForecastList>("/api/analytics/forecasts", { query: query(horizon, storeNbr) });

export const downloadForecasts = (horizon: Horizon, storeNbr: number | null) =>
  api<Blob, "blob">("/api/analytics/forecasts/file", {
    query: query(horizon, storeNbr),
    responseType: "blob",
    timeout: 60_000,
  });
