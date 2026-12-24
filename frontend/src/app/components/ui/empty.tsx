import * as React from "react";

import { cn } from "@/app/lib/utils";

/** The place of a list that has nothing in it. */
function Empty({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty"
      className={cn("flex flex-col items-center gap-3 px-4 py-12 text-center", className)}
      {...props}
    />
  );
}

function EmptyTitle({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="empty-title" className={cn("m-0 text-body-lg font-medium", className)} {...props} />;
}

function EmptyDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p data-slot="empty-description" className={cn("m-0 text-small text-text-secondary", className)} {...props} />
  );
}

export { Empty, EmptyTitle, EmptyDescription };
