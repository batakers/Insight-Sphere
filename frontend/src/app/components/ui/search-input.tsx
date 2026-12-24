import * as React from "react";
import { Search } from "lucide-react";

import { cn } from "@/app/lib/utils";

/** Search pill: icon, a label for the screen reader, and the field. `children` stand behind the field (a key cap). */
function SearchInput({ label, className, children, ...props }: Omit<React.ComponentProps<"input">, "type"> & { label: string }) {
  return (
    <label
      data-slot="search-input"
      className={cn(
        "flex h-11 w-full min-w-0 shrink-0 items-center gap-2 rounded-full border border-border-input bg-bg-field px-3.5 text-text-strong",
        "focus-within:outline-2 focus-within:outline-focus-ring",
        className,
      )}
    >
      <Search className="size-4 shrink-0" aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input
        type="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        placeholder={label}
        className="min-w-0 flex-1 border-0 bg-transparent text-body text-text-primary outline-none placeholder:text-text-secondary [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
      {children}
    </label>
  );
}

export { SearchInput };
