import type { ComponentProps } from "react";
import { cn } from "@/app/lib/utils";

function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="skeleton" className={cn("animate-pulse rounded-xl bg-bg-muted", className)} {...props} />;
}

export { Skeleton };
