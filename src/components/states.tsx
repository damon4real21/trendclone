"use client";

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="overflow-hidden rounded-xl border border-edge bg-panel"
      role="status"
      aria-label="Loading"
    >
      <div className="flex items-center gap-6 border-b border-edge bg-raise/60 px-4 py-3">
        {["w-6", "w-40", "w-14", "w-20", "w-14", "w-24", "w-16"].map((w, i) => (
          <span
            key={i}
            className={`h-2.5 animate-pulse rounded bg-edge2 ${w}`}
            style={{ animationDelay: `${i * 70}ms` }}
          />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className="flex items-center gap-6 border-b border-edge/50 px-4 py-3.5 last:border-b-0"
          style={{ opacity: 1 - r * 0.07 }}
        >
          <span className="h-3 w-6 animate-pulse rounded bg-edge" />
          <span className="flex items-center gap-2.5">
            <span className="h-7 w-7 animate-pulse rounded-full bg-edge" />
            <span
              className="h-3 w-36 animate-pulse rounded bg-edge"
              style={{ animationDelay: `${r * 60}ms` }}
            />
          </span>
          <span className="h-3 w-12 animate-pulse rounded bg-edge/70" />
          <span className="h-3 w-16 animate-pulse rounded bg-edge/70" />
          <span className="h-3 w-12 animate-pulse rounded bg-edge/70" />
          <span className="h-3 w-20 animate-pulse rounded bg-edge/70" />
          <span className="ml-auto h-6 w-16 animate-pulse rounded-md bg-edge" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-dashed border-edge2 bg-panel/60 px-6 py-14 text-center">
      <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-edge2 bg-raise">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-fog"
          aria-hidden
        >
          <path d="M3 17l5-6 4 4 6-8 3 4" />
        </svg>
      </div>
      <h3 className="font-mono text-sm font-semibold tracking-wide text-paper">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-fog">{body}</p>
    </div>
  );
}

export function ErrorBanner({
  message,
  tone = "danger",
}: {
  message: string;
  tone?: "danger" | "warn";
}) {
  const cls =
    tone === "warn"
      ? "border-warn/30 bg-warn/5 text-warn"
      : "border-danger/30 bg-danger/5 text-danger";
  return (
    <p
      role="alert"
      className={`rounded-lg border px-3.5 py-2.5 font-mono text-xs leading-relaxed tracking-wide ${cls}`}
    >
      {message}
    </p>
  );
}