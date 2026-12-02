import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Card } from "@/components/ui/primitives";
import { MemberStatusForm } from "@/features/admin/components/member-actions";
import { getMemberDetail, SIGNAL_LABELS } from "@/features/admin/data";
import { PageHeader, PageSkeleton } from "@/features/member/page-header";
import { reasonLabel, type ReportReason } from "@/features/safety/copy";
import { requireModerator } from "@/lib/auth/staff";

export const metadata = { title: "Member" };

export default function AdminMember({
  params,
}: PageProps<"/admin/members/[memberId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Member params={params} />
    </Suspense>
  );
}

async function Member({
  params,
}: {
  params: PageProps<"/admin/members/[memberId]">["params"];
}) {
  const { memberId } = await params;
  if (!z.uuid().safeParse(memberId).success) notFound();
  await requireModerator(`/admin/members/${memberId}`);
  const m = await getMemberDetail(memberId);
  if (!m) notFound();
  const stat = (label: string, value: string | number) => (
    <div className="rounded-2xl bg-linen px-4 py-3">
      <p className="text-xs text-mocha">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
  return (
    <>
      <PageHeader
        title={m.name ?? "(no name yet)"}
        subtitle={`${m.email ?? "no email"} · ${m.status}${m.status_reason ? ` (${m.status_reason})` : ""}`}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {stat("Joined", m.created_at.slice(0, 10))}
            {stat("Last active", m.last_active_at?.slice(0, 10) ?? "never")}
            {stat("Email confirmed", m.email_confirmed ? "Yes" : "No")}
            {stat("Matches", m.matches)}
            {stat("Messages (7 days)", m.messages_7d)}
            {stat("Likes (24 h)", m.likes_24h)}
            {stat("Blocked by", m.blocked_by)}
            {stat("Reports made", m.reports_made)}
            {stat("Verified", m.verified ? "Yes" : "No")}
          </div>
          <Card className="flex flex-col gap-2">
            <h2 className="text-lg">Signals</h2>
            {m.signals.length ? (
              <ul className="list-disc pl-5 text-sm">
                {m.signals.map((s) => (
                  <li key={s.code}>
                    {SIGNAL_LABELS[s.code] ?? s.code} ({s.count})
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-mocha">No automatic signals.</p>
            )}
          </Card>
          <Card className="flex flex-col gap-2">
            <h2 className="text-lg">Reports about them</h2>
            {m.reports.length ? (
              <ul className="flex flex-col gap-1 text-sm">
                {m.reports.map((r) => (
                  <li key={r.id}>
                    <Link
                      className="text-clay underline underline-offset-4"
                      href={`/admin/reports/${r.id}`}
                    >
                      {reasonLabel(r.reason as ReportReason)}
                    </Link>{" "}
                    · {r.status} · {r.created_at.slice(0, 10)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-mocha">None.</p>
            )}
          </Card>
          <Card className="flex flex-col gap-2">
            <h2 className="text-lg">Photos</h2>
            <div className="flex flex-wrap gap-2">
              {m.photos.map((p) => (
                <figure key={p.id} className="w-28">
                  {m.photoUrls[p.path] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={m.photoUrls[p.path]}
                      alt=""
                      className="aspect-[3/4] w-28 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="aspect-[3/4] w-28 rounded-xl bg-oat" />
                  )}
                  <figcaption className="text-xs text-mocha">
                    {p.status}
                  </figcaption>
                </figure>
              ))}
              {!m.photos.length ? (
                <p className="text-sm text-mocha">No photos.</p>
              ) : null}
            </div>
          </Card>
          <Card className="flex flex-col gap-2">
            <h2 className="text-lg">History</h2>
            {m.history.length ? (
              <ul className="text-sm">
                {m.history.map((h, i) => (
                  <li key={i}>
                    {h.created_at.slice(0, 16).replace("T", " ")} · {h.action}{" "}
                    {h.after ? JSON.stringify(h.after) : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-mocha">No staff actions yet.</p>
            )}
          </Card>
        </div>
        <Card className="flex flex-col gap-3 self-start">
          <h2 className="text-lg">Account status</h2>
          <MemberStatusForm memberId={m.id} status={m.status} />
          <p className="text-xs text-mocha">
            Banning also stops this email from creating a new account. Restoring
            lifts that.
          </p>
        </Card>
      </div>
    </>
  );
}
