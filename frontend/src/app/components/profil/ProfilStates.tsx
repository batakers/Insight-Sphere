"use client";

import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import { cn } from "@/app/lib/utils";
import { ErrorNote } from "../Notes";

/** What the one page note says: the profile failed (network, session, server), or only the history. */
export type ProfilLoadError = "network" | "session" | "server" | "history";

interface ProfilErrorNoteProps {
  error: ProfilLoadError;
  onRetry: () => void;
  retrying: boolean;
}

/** One note for the whole page, never per card ("Keadaan layar", state 3). */
export function ProfilErrorNote({ error, onRetry, retrying }: ProfilErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <ErrorNote onRetry={onRetry} retrying={retrying}>
      {t(`profil.load_error.${error}`)}
    </ErrorNote>
  );
}

/** Grey blocks the size of the final cards: no zeros, no big spinner (state 1). */
export function ProfilSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("profil.loading")} className={cn(PROFIL.cards, "appear-late")}>
      {["h-80", "h-44", "h-64"].map((height) => (
        <Skeleton key={height} aria-hidden="true" className={cn("w-full rounded-3xl", height)} />
      ))}
    </div>
  );
}

/** Riwayat masuk while its rows load. */
export function HistorySkeletonRows() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2 pt-2">
      {[0, 1, 2, 3, 4].map((row) => (
        <Skeleton key={row} className="h-6 w-full" />
      ))}
    </div>
  );
}
