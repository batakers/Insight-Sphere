"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

import { cn } from "@/app/lib/utils";

/**
 * Scrolls sideways inside its card when it must; the page never does. A box that
 * scrolls holds its titles back, so only a table that fits keeps them in view
 * while the page scrolls.
 *
 * `tall`: rows with two lines, 56 px for a mouse as well (DESIGN 10).
 */
function Table({ tall = false, className, ...props }: React.ComponentProps<"table"> & { tall?: boolean }) {
  const ref = React.useRef<HTMLTableElement>(null);
  const [fits, setFits] = React.useState(false);

  React.useLayoutEffect(() => {
    const table = ref.current;
    const box = table?.parentElement;
    if (!table || !box) return;
    const observer = new ResizeObserver(() => setFits(table.offsetWidth <= box.clientWidth));
    observer.observe(table);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      data-slot="table-container"
      data-fits={fits || undefined}
      data-tall={tall || undefined}
      className="group/table relative w-full overflow-x-auto overscroll-x-contain data-fits:overflow-visible"
    >
      <table
        ref={ref}
        data-slot="table"
        className={cn(
          "w-full border-separate border-spacing-0 text-body text-text-primary",
          // A row that gets the focus stops below the titles.
          "[&_tbody_button]:scroll-mt-14",
          className,
        )}
        {...props}
      />
    </div>
  );
}

function TableHeader(props: React.ComponentProps<"thead">) {
  return <thead data-slot="table-header" {...props} />;
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody data-slot="table-body" className={cn("[&>tr:last-child>*]:border-b-0", className)} {...props} />;
}

function TableRow(props: React.ComponentProps<"tr">) {
  return <tr data-slot="table-row" {...props} />;
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      scope="col"
      className={cn(
        "border-b border-border-divider px-2 py-1 text-left align-bottom text-caption font-normal text-text-secondary",
        "group-data-fits/table:sticky group-data-fits/table:top-0 group-data-fits/table:z-20 group-data-fits/table:bg-bg-panel",
        className,
      )}
      {...props}
    />
  );
}

/** 56 px for a finger or two lines, 40 px for a mouse. More text makes a row higher. */
const CELL =
  "h-14 border-b border-border-divider px-2 py-1.5 align-middle pointer-fine:h-10 pointer-fine:group-data-tall/table:h-14";

/** The cell that names its row: a screen reader says it while the user walks through the other cells. */
function TableRowHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-row-head"
      scope="row"
      className={cn(CELL, "text-left font-normal", className)}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(CELL, className)}
      {...props}
    />
  );
}

type SortDirection = "asc" | "desc" | false;

/** Column title that sorts. The arrow shows the direction, and `aria-sort` on the `<th>` says it. */
function SortButton({ sorted, className, children, ...props }: React.ComponentProps<"button"> & { sorted: SortDirection }) {
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <button
      data-slot="sort-button"
      type="button"
      className={cn(
        "pressable -mx-1 inline-flex min-h-11 items-center gap-1 rounded-sm px-1 outline-none hover:text-text-primary pointer-fine:min-h-7.5",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring",
        sorted && "font-medium text-text-primary",
        className,
      )}
      {...props}
    >
      {children}
      <Icon className={cn("size-3.5 shrink-0", !sorted && "text-chart-compare")} aria-hidden="true" />
    </button>
  );
}

const ariaSort = (sorted: SortDirection) =>
  sorted === "asc" ? ("ascending" as const) : sorted === "desc" ? ("descending" as const) : ("none" as const);

export { Table, TableHeader, TableBody, TableRow, TableHead, TableRowHead, TableCell, SortButton, ariaSort };
