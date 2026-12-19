export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse"
        >
          <div className="flex items-center justify-between">
            <div className="h-9 w-9 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="h-5 w-16 rounded bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="mt-4 h-5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="mt-2 h-4 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

export function ListRowsSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between px-5 py-4 animate-pulse">
          <div className="flex items-center gap-3 flex-1">
            <div className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-1.5 flex-1 max-w-sm">
              <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-1/3 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
          <div className="h-4 w-20 rounded bg-slate-100 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}
