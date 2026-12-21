"use client";

import { Check } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import { cn } from "@/app/lib/utils";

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
    <div role="alert" className={PROFIL.errorNote}>
      <span aria-hidden="true" className={PROFIL.errorDot} />
      <span className="min-w-0 flex-1">{t(`profil.load_error.${error}`)}</span>
      <button type="button" onClick={onRetry} disabled={retrying} className={PROFIL.outlineButton}>
        {t("profil.retry")}
      </button>
    </div>
  );
}

/** Grey blocks the size of the final cards: no zeros, no big spinner (state 1). */
export function ProfilSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("profil.loading")} className={PROFIL.cards}>
      <div className={PROFIL.card}>
        <div className={PROFIL.identity}>
          <span aria-hidden="true" className={cn(PROFIL.skeletonBlock, "size-14 rounded-full md:size-16")} />
          <span aria-hidden="true" className={cn(PROFIL.skeletonBlock, "h-4 w-32")} />
        </div>
        <div className={PROFIL.fields}>
          {Array.from({ length: 4 }, (_, index) => (
            <span key={index} aria-hidden="true" className={cn(PROFIL.skeletonBlock, "h-11 rounded-xl")} />
          ))}
        </div>
      </div>
      <div className={cn(PROFIL.card, "flex flex-col gap-3")}>
        <span aria-hidden="true" className={cn(PROFIL.skeletonBlock, "h-4 w-24")} />
        <span aria-hidden="true" className={cn(PROFIL.skeletonBlock, "h-11")} />
        <span aria-hidden="true" className={cn(PROFIL.skeletonBlock, "h-11")} />
      </div>
      <HistorySkeletonCard />
    </div>
  );
}

/** Riwayat masuk while its rows load. */
export function HistorySkeletonRows() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2 px-2 pt-2 pb-3">
      {Array.from({ length: 5 }, (_, index) => (
        <span key={index} className={cn(PROFIL.skeletonBlock, "h-6")} />
      ))}
    </div>
  );
}

function HistorySkeletonCard() {
  return (
    <div className={PROFIL.cardTight}>
      <span aria-hidden="true" className={cn(PROFIL.skeletonBlock, "mx-2 h-4 w-28")} />
      <HistorySkeletonRows />
    </div>
  );
}

/** A change the server confirmed (role="status"). */
export function SavedNote({ children }: { children: string }) {
  return (
    <p role="status" className={PROFIL.saved}>
      <span aria-hidden="true" className={PROFIL.savedIcon}>
        <Check className="size-3.5" strokeWidth={2.4} />
      </span>
      {children}
    </p>
  );
}

/** A failed save inside a form or sheet (announced at once). */
export function FormError({ id, children }: { id?: string; children: string }) {
  return (
    <div id={id} role="alert" className={PROFIL.formError}>
      <span aria-hidden="true" className={cn(PROFIL.errorDot, "mt-1.5")} />
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}
