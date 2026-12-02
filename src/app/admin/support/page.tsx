import Link from "next/link";
import { Suspense } from "react";
import { ContactStatusButtons } from "@/features/admin/components/member-actions";
import { getContactMessages } from "@/features/admin/data";
import { PageHeader, PageSkeleton } from "@/features/member/page-header";
import { requireModerator } from "@/lib/auth/staff";
import { cn } from "@/lib/utils";

export const metadata = { title: "Support inbox" };

const TABS = [
  { status: "new", label: "New" },
  { status: "open", label: "In progress" },
  { status: "closed", label: "Closed" },
] as const;

export default function AdminSupport({
  searchParams,
}: PageProps<"/admin/support">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Support searchParams={searchParams} />
    </Suspense>
  );
}

async function Support({
  searchParams,
}: {
  searchParams: PageProps<"/admin/support">["searchParams"];
}) {
  await requireModerator("/admin/support");
  const raw = (await searchParams).status;
  const status = TABS.find((t) => t.status === raw)?.status ?? "new";
  const rows = await getContactMessages(status);
  return (
    <>
      <PageHeader
        title="Support inbox"
        subtitle="Messages from the contact form. Safety messages come first. Reply from your support email."
      />
      <nav aria-label="Status" className="mb-4 flex gap-1">
        {TABS.map((t) => (
          <Link
            key={t.status}
            href={`/admin/support?status=${t.status}`}
            aria-current={t.status === status ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-2 text-sm text-mocha hover:bg-linen",
              t.status === status && "bg-linen font-medium text-cocoa",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {rows === null ? (
        <p className="text-mocha">You need the support role to read these.</p>
      ) : rows.length ? (
        <ul className="flex flex-col gap-3">
          {rows.map((c) => (
            <li
              key={c.id}
              className="flex flex-col gap-2 rounded-2xl bg-cream px-4 py-3 ring-1 ring-oat"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span>
                  <strong>{c.name}</strong> ·{" "}
                  <a
                    className="text-clay underline underline-offset-4"
                    href={`mailto:${c.email}`}
                  >
                    {c.email}
                  </a>
                  {c.user_id ? (
                    <>
                      {" "}
                      ·{" "}
                      <Link
                        className="text-clay underline underline-offset-4"
                        href={`/admin/members/${c.user_id}`}
                      >
                        member
                      </Link>
                    </>
                  ) : null}
                </span>
                <span className="text-mocha">
                  {c.topic} · {c.created_at.slice(0, 16).replace("T", " ")} UTC
                </span>
              </div>
              <p className="whitespace-pre-wrap text-[15px]">{c.message}</p>
              <ContactStatusButtons id={c.id} status={c.status} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-mocha">Nothing here.</p>
      )}
    </>
  );
}
