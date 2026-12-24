import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/app/lib/utils";

/** What happened, oldest first. */
export function Timeline(props: ComponentProps<"ol">) {
  return <ol className="m-0 flex list-none flex-col p-0" {...props} />;
}

const DOT = {
  done: "bg-action-ink",
  /** Still running: lime with a charcoal ring. */
  now: "bg-brand-lime ring-2 ring-action-ink",
  /** Promised, not reached yet. */
  later: "bg-action-ink opacity-30",
} as const;

interface TimelineStepProps {
  title: ReactNode;
  time?: ReactNode;
  /** Grey lines under the title; empty ones are left out. */
  details?: ReactNode[];
  state?: keyof typeof DOT;
  last?: boolean;
}

export function TimelineStep({ title, time, details = [], state = "done", last = false }: TimelineStepProps) {
  return (
    <li className="relative flex gap-3 pb-3.5 last:pb-0">
      {last ? null : <span aria-hidden="true" className="absolute top-4 bottom-0 left-[5px] w-0.5 bg-border-control" />}
      <span aria-hidden="true" className={cn("mt-1 size-3 shrink-0 rounded-full", DOT[state])} />
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-2 text-body">
          <span>{title}</span>
          {time ? <span className="text-right text-small whitespace-nowrap text-text-secondary tabular-nums">{time}</span> : null}
        </div>
        {details.map((detail, index) =>
          detail ? (
            <span key={index} className="block text-caption text-text-secondary tabular-nums">
              {detail}
            </span>
          ) : null,
        )}
      </div>
    </li>
  );
}
