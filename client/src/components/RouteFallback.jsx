/**
 * Theme-aware Suspense and auth-bootstrap fallback.
 * Uses the shared `.skeleton` pulse utility (respecting reduced-motion) so
 * lazy route transitions feel continuous instead of flashing bare text.
 */
export default function RouteFallback({ variant = "app" }) {
  if (variant === "screen") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen page-gradient flex flex-col items-center justify-center gap-3 px-4"
      >
        <div className="flex items-center gap-2.5 text-ink/80">
          <span className="h-2.5 w-2.5 rounded-full bg-signal animate-pulse" aria-hidden="true" />
          <span className="font-display text-lg tracking-tight">Equoria</span>
        </div>
        <span className="sr-only">Loading your space…</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6"
    >
      <div className="space-y-2.5">
        <div className="skeleton h-3 w-28" />
        <div className="skeleton h-7 w-64 max-w-full" />
        <div className="skeleton h-4 w-full max-w-md" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="ui-card rounded-2xl p-5 space-y-3">
          <div className="skeleton h-4 w-32" />
          <div className="skeleton h-28 w-full rounded-xl" />
        </div>
        <div className="ui-card rounded-2xl p-5 space-y-3">
          <div className="skeleton h-4 w-32" />
          <div className="skeleton h-28 w-full rounded-xl" />
        </div>
      </div>
      <span className="sr-only">Loading your space…</span>
    </div>
  );
}
