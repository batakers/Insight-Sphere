export default function Loading() {
  return (
    <div className="appear-late">
      <div className="flex-1 p-6 space-y-6 animate-pulse">
        {/* Page header */}
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <div className="h-7 w-52 bg-bg-muted rounded-xl" />
            <div className="h-4 w-80 bg-bg-muted/60 rounded-lg" />
          </div>
          <div className="h-10 w-32 bg-bg-muted rounded-xl" />
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="bg-bg-panel rounded-2xl border border-border-panel p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="h-3 w-20 bg-bg-muted/60 rounded-full" />
                <div className="size-8 bg-bg-muted/60 rounded-xl" />
              </div>
              <div className="h-6 w-28 bg-bg-muted rounded-lg" />
              <div className="h-3 w-16 bg-bg-muted/60 rounded-full" />
            </div>
          ))}
        </div>

        {/* Filter / search bar */}
        <div className="bg-bg-panel rounded-2xl border border-border-panel p-4 flex gap-3">
          <div className="h-9 flex-1 bg-bg-muted/60 rounded-xl" />
          <div className="h-9 w-24 bg-bg-muted/60 rounded-xl" />
          <div className="h-9 w-24 bg-bg-muted/60 rounded-xl" />
        </div>

        {/* Table */}
        <div className="bg-bg-panel rounded-2xl border border-border-panel overflow-hidden">
          {/* Header row */}
          <div className="px-4 py-3 border-b border-border-panel flex gap-4">
            {[32, 20, 16, 14, 14].map((w, i) => (
              <div
                key={i}
                className="h-3 bg-bg-muted/60 rounded-full"
                style={{ width: `${w}%` }}
              />
            ))}
          </div>
          {/* Data rows */}
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="px-4 py-3 border-b border-border-divider last:border-0 flex items-center gap-4"
            >
              <div className="size-9 bg-bg-muted/60 rounded-full shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-32 bg-bg-muted rounded" />
                <div className="h-2.5 w-48 bg-bg-muted/60 rounded" />
              </div>
              <div className="h-5 w-16 bg-bg-muted/60 rounded-full" />
              <div className="h-3 w-20 bg-bg-muted/60 rounded" />
              <div className="size-8 bg-bg-muted/60 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
