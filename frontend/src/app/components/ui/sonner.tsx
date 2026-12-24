"use client";

import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";

/** Short messages in the corner: white cards with a Ritma status icon, in both themes. */
function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="top-right"
      icons={{
        success: <CircleCheck className="size-5 text-action-ink" aria-hidden="true" />,
        error: <CircleAlert className="size-5 text-danger-text" aria-hidden="true" />,
        warning: <TriangleAlert className="size-5 text-warning-text" aria-hidden="true" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-start gap-3 rounded-2xl border border-border-panel bg-bg-panel p-4 text-text-primary shadow-e2 dark:bg-bg-nested",
          title: "text-body font-medium",
          description: "mt-0.5 text-small text-text-secondary",
          icon: "shrink-0",
        },
      }}
    />
  );
}

export { Toaster };
