import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/features/member/page-header";
import { searchMembers } from "@/features/admin/data";
import { requireModerator } from "@/lib/auth/staff";

export const metadata = { title: "Members" };

export default function AdminMembers({
  searchParams,
}: PageProps<"/admin/members">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Members searchParams={searchParams} />
    </Suspense>
  );
}

async function Members({
  searchParams,
}: {
  searchParams: PageProps<"/admin/members">["searchParams"];
}) {
  await requireModerator("/admin/members");
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.slice(0, 80) : "";
  const rows = q.trim().length >= 2 ? await searchMembers(q) : [];
  return (
    <>
      <PageHeader
        title="Members"
        subtitle="Search by name, email or member id. Every search and record you open is audited."
      />
      <form className="mb-4 flex gap-2" role="search">
        <label htmlFor="q" className="sr-only">
          Search members
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q}
          minLength={2}
          placeholder="Name, email or id"
          className="min-h-11 flex-1 rounded-full bg-cream px-4 ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
        />
        <button className="rounded-full bg-cocoa px-5 text-cream">
          Search
        </button>
      </form>
      {q && rows.length === 0 ? (
        <p className="text-mocha">No members found.</p>
      ) : null}
      {rows.length ? (
        <div className="overflow-x-auto rounded-[var(--radius-card)] ring-1 ring-oat">
          <table className="w-full text-left text-sm">
            <thead className="bg-linen text-mocha">
              <tr>
                <th className="p-3">Member</th>
                <th className="p-3">Status</th>
                <th className="p-3">Photos</th>
                <th className="p-3">Open reports</th>
                <th className="p-3">Joined</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-t border-oat">
                  <td className="p-3">
                    <Link
                      href={`/admin/members/${m.id}`}
                      className="font-medium text-clay underline underline-offset-4"
                    >
                      {m.display_name ?? "(no name yet)"}
                    </Link>
                    <span className="block text-xs text-mocha">{m.email}</span>
                  </td>
                  <td className="p-3">
                    {m.status}
                    {m.verified ? " · verified" : ""}
                  </td>
                  <td className="p-3">{m.approved_photos}</td>
                  <td className="p-3">{m.open_reports}</td>
                  <td className="p-3">{m.created_at.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}
