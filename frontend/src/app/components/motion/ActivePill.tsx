"use client";

import { useLayoutEffect, useRef } from "react";
import { MOTION_MS } from "@/app/lib/motion";
import { cn } from "@/app/lib/utils";

type Edges = Record<"top" | "right" | "bottom" | "left", number>;

interface ActivePillProps {
  /** The active item inside the parent, e.g. `[aria-current=page]`. */
  selector: string;
  /** Changes when another item becomes active. */
  activeKey: string | null;
  className?: string;
}

/**
 * The shape behind the active item. It slides to the next one: the leading edge
 * takes 360 ms and the trailing edge 550 ms, so it stretches on the way.
 * The parent must be positioned, and its items `relative` so they stay on top.
 */
export function ActivePill({ selector, activeKey, className }: ActivePillProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const placed = useRef<Edges | null>(null);

  useLayoutEffect(() => {
    const pill = ref.current;
    const box = pill?.parentElement;
    if (!pill || !box) return;

    const place = (slide: boolean) => {
      const item = box.querySelector<HTMLElement>(selector);
      pill.hidden = !item;
      if (!item) {
        placed.current = null;
        return;
      }
      const next: Edges = {
        top: item.offsetTop,
        left: item.offsetLeft,
        right: box.clientWidth - item.offsetLeft - item.offsetWidth,
        bottom: box.clientHeight - item.offsetTop - item.offsetHeight,
      };
      const before = placed.current;
      const down = before !== null && next.top > before.top;
      const forward = before !== null && next.left > before.left;
      const { pillFront, pillBack } = MOTION_MS;
      pill.style.transition =
        slide && before
          ? [
              `top ${down ? pillBack : pillFront}ms`,
              `bottom ${down ? pillFront : pillBack}ms`,
              `left ${forward ? pillBack : pillFront}ms`,
              `right ${forward ? pillFront : pillBack}ms`,
            ]
              .map((part) => `${part} var(--ease-out)`)
              .join(", ")
          : "none";
      for (const [edge, value] of Object.entries(next)) pill.style.setProperty(edge, `${value}px`);
      placed.current = next;
    };

    place(true);
    let size = `${box.clientWidth}x${box.clientHeight}`;
    const observer = new ResizeObserver(() => {
      // The observer also reports once when it starts. Without a new size, that must not cut off the slide.
      const now = `${box.clientWidth}x${box.clientHeight}`;
      if (now === size) return;
      size = now;
      place(false);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [selector, activeKey]);

  return <span ref={ref} aria-hidden="true" className={cn("pointer-events-none absolute", className)} />;
}
