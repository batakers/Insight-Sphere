"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Leaves its content out until it scrolls into view, and keeps it from then
 * on. For charts below the fold: their library loads only for who gets there.
 * The parent reserves the height.
 */
function WhenVisible({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return seen ? children : <div ref={ref} className="h-full" />;
}

export { WhenVisible };
