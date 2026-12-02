import Link from "next/link";

export default function AdminForbidden() {
  return (
    <div className="mx-auto max-w-xl px-6 py-20 text-center">
      <div className="rounded-2xl border border-border-military bg-bg-card p-8">
        <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-accent-red">
          403 · Доступ ограничен
        </p>
        <h1
          className="mb-3 text-2xl font-bold text-text-primary"
          style={{ fontFamily: "var(--font-roboto-slab), serif" }}
        >
          Нет доступа к редактору
        </h1>
        <p className="mb-6 text-sm text-text-secondary">
          Раздел управления статьями доступен только администраторам портала.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-border-military bg-bg-elevated px-4 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-card-hover"
          >
            На главную
          </Link>
          <Link
            href="/api/auth/login"
            className="rounded-lg bg-[#5865F2] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Войти через Discord
          </Link>
        </div>
      </div>
    </div>
  );
}
