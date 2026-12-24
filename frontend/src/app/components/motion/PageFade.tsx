"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/** The old page comes back if the new one is not there by then (slow network, or the click was cancelled). */
const GIVE_UP_MS = 600;

/** The other page of this app that a click opens, or null. */
function pageOpenedBy(event: MouseEvent): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href);
  return url.origin === window.location.origin && url.pathname !== window.location.pathname ? url.pathname : null;
}

/** The page fades out with a little blur as soon as another menu item is pressed (DESIGN 8). */
export function PageFade({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  /** The page that is being left. As soon as the path changes, this no longer matches. */
  const [leaving, setLeaving] = useState<string | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const onClick = (event: MouseEvent) => {
      if (!pageOpenedBy(event)) return;
      window.clearTimeout(timer);
      setLeaving(window.location.pathname);
      timer = window.setTimeout(() => setLeaving(null), GIVE_UP_MS);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.clearTimeout(timer);
    };
  }, []);

  return <div className={leaving === pathname ? "page-leaving" : undefined}>{children}</div>;
}
