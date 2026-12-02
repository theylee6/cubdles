import Link from "next/link";
import { Suspense } from "react";
import { getWatchlist, SIGNAL_LABELS } from "@/features/admin/data";
import { PageHeader, PageSkeleton } from "@/features/member/page-header";
import { requireModerator } from "@/lib/auth/staff";

export const metadata = { title: "Watchlist" };

export default function AdminWatchlist() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Watchlist />
    </Suspense>
  );
}

async function Watchlist() {
  await requireModerator("/admin/watchlist");
  const rows = await getWatchlist();
  return (
    <>
      <PageHeader
        title="Watchlist"
        subtitle="Members with automatic warning signs, highest first. Nothing happens automatically: review and decide."
      />
      {rows.length ? (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className="rounded-2xl bg-cream px-4 py-3 ring-1 ring-oat"
            >
              <div className="flex items-baseline justify-between gap-2">
                <Link
                  href={`/admin/members/${r.id}`}
                  className="font-medium text-clay underline underline-offset-4"
                >
                  {r.display_name ?? "(no name)"}
                </Link>
                <span className="text-sm font-semibold">Score {r.score}</span>
              </div>
              <p className="text-sm text-mocha">
                {r.signals
                  .map((s) => `${SIGNAL_LABELS[s.code] ?? s.code} (${s.count})`)
                  .join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-mocha">Nobody is showing warning signs right now.</p>
      )}
    </>
  );
}
