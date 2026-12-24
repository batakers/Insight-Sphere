"use client";

import { useId, type ReactNode } from "react";
import { RevealGroup, RevealItem } from "@/app/components/motion/Reveal";
import { Card } from "@/app/components/ui/card";
import { Skeleton } from "@/app/components/ui/skeleton";
import { cn } from "@/app/lib/utils";
import { Pager, type PageSlice } from "./Pager";

/** Padding of a card whose rows bring their own. */
export const LIST_CARD = "px-2 pt-2 pb-3 sm:px-2 md:px-4";

/** Grey rows the size of the final list: no zeros, no big spinner. Hidden for the first moment, so a fast answer never flashes. */
export function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="appear-late flex flex-col gap-3 p-2">
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <Skeleton key={row} aria-hidden="true" className="h-12 w-full" />
      ))}
    </div>
  );
}

interface ListCardProps {
  label: string;
  /** What the screen reader hears until the first answer is here; null after that. */
  loading: string | null;
  /** Instead of the rows when there are none: one sentence, or an `EmptyNote`. */
  empty: ReactNode;
  slice: PageSlice | { total: number };
  /** Absent for a list that always fits on one page. */
  onPage?: (page: number) => void;
  /** The rows are from before; new ones are on their way. */
  stale?: boolean;
  children: ReactNode;
}

/** The main list of a page: grey rows, then the rows with their pager, or one sentence. */
export function ListCard({ label, loading, empty, slice, onPage, stale = false, children }: ListCardProps) {
  const entrance = useId();
  return (
    <RevealGroup aria-busy={stale} className={cn("transition-opacity", stale && "pointer-events-none opacity-55")}>
      <Card aria-label={label} className={LIST_CARD}>
        {loading ? (
          <ListSkeleton label={loading} />
        ) : (
          // The rows come after the card, so they have their own entrance: once, not again for another day or filter.
          <RevealGroup once={entrance}>
            {slice.total === 0 ? (
              typeof empty === "string" ? (
                <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                  {empty}
                </p>
              ) : (
                empty
              )
            ) : (
              <>
                {children}
                {onPage && "page" in slice ? (
                  <RevealItem>
                    <Pager label={label} slice={slice} onPage={onPage} />
                  </RevealItem>
                ) : null}
              </>
            )}
          </RevealGroup>
        )}
      </Card>
    </RevealGroup>
  );
}
