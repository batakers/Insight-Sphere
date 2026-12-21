"use client";

import { cn } from "@/app/lib/utils";
import { E, Z } from "@/app/lib/elevation";

/** Garis tipis di atas layar selama data diambil. Arang di atas jalur abu-abu (token Ritma). */
export function LoadingBar({ isLoading }: { isLoading: boolean }) {
  if (!isLoading) return null;

  return (
    <div className={cn("fixed top-0 left-0 right-0 h-0.5 bg-bg-muted overflow-hidden animate-in fade-in duration-150", Z.toast)}>
      <div
        className={cn(E.glowPrimary, "h-full w-1/2 bg-action-ink animate-pulse")}
      />
    </div>
  );
}
