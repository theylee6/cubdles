import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BadgeCheck, CalendarHeart, MapPin, ShieldCheck } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { Card, Container } from "@/components/ui/primitives";
import { isSupabaseConfigured } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { createServiceClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "A shared date",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Shared = {
  sharer_name: string | null;
  match_name: string | null;
  match_age: number | null;
  match_city: string | null;
  match_verified: boolean;
  match_photo_path: string | null;
  place_name: string;
  place_address: string | null;
  starts_at: string;
  status: "proposed" | "confirmed" | "declined" | "cancelled";
  expires_at: string;
};

/** "Share my date": what a trusted friend sees. No sign-in; the link expires the day after the date. */
export default function SharedDatePage({ params }: PageProps<"/d/[token]">) {
  return (
    <Container className="max-w-lg py-10">
      <header className="mb-10 flex justify-center">
        <Link href="/" aria-label="Cubdles home">
          <Wordmark />
        </Link>
      </header>
      <Suspense fallback={<p className="text-mocha">Loading…</p>}>
        <SharedDate params={params} />
      </Suspense>
    </Container>
  );
}

async function load(
  token: string,
): Promise<{ data: Shared; photoUrl: string | null } | null> {
  await connection();
  if (
    !isSupabaseConfigured() ||
    !serverEnv.SUPABASE_SERVICE_ROLE_KEY ||
    !/^[A-Za-z0-9_-]{32,64}$/.test(token)
  )
    return null;
  const admin = createServiceClient();
  const { data, error } = await admin.rpc("shared_date", { p_token: token });
  if (error) console.error("shared_date failed", error.code);
  if (!data) return null;
  const shared = data as unknown as Shared;
  let photoUrl: string | null = null;
  if (shared.match_photo_path) {
    const { data: signed } = await admin.storage
      .from("profile-photos")
      .createSignedUrl(shared.match_photo_path, 3600);
    photoUrl = signed?.signedUrl ?? null;
  }
  return { data: shared, photoUrl };
}

async function SharedDate({
  params,
}: {
  params: PageProps<"/d/[token]">["params"];
}) {
  const { token } = await params;
  const result = await load(token);
  if (!result) {
    return (
      <div className="flex flex-col gap-3 text-center">
        <h1 className="text-3xl">This link isn&rsquo;t active</h1>
        <p className="text-mocha">
          It may have expired after the date, or the person who shared it turned
          it off.
        </p>
      </div>
    );
  }
  const { data: d, photoUrl } = result;
  const when = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(d.starts_at));
  const off = d.status === "cancelled" || d.status === "declined";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <p className="text-sm font-medium uppercase tracking-wide text-clay">
          Shared with you
        </p>
        <h1 className="text-3xl">
          {d.sharer_name ?? "Your friend"} is going on a date
        </h1>
        <p className="text-mocha">
          They shared this so someone they trust knows where they&rsquo;ll be.
          It&rsquo;s private to this link.
        </p>
      </div>
      <Card className="flex flex-col gap-5">
        {off ? (
          <p className="rounded-2xl bg-blush-soft px-4 py-3 text-sm ring-1 ring-blush">
            This date has been called off.
          </p>
        ) : null}
        <div className="flex items-center gap-4">
          <span className="size-20 shrink-0 overflow-hidden rounded-full bg-oat">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoUrl}
                alt={`Photo of ${d.match_name ?? "their date"}`}
                className="size-full object-cover"
              />
            ) : null}
          </span>
          <div className="min-w-0">
            <p className="text-sm text-mocha">Meeting</p>
            <p className="text-xl font-medium">
              {d.match_name ?? "Their match"}
              {d.match_age ? `, ${d.match_age}` : ""}
            </p>
            <p className="flex flex-wrap items-center gap-2 text-sm text-mocha">
              {d.match_city ?? null}
              {d.match_verified ? (
                <span className="inline-flex items-center gap-1 text-cocoa">
                  <BadgeCheck className="size-4 text-sage" aria-hidden />{" "}
                  Photo-verified
                </span>
              ) : (
                <span>Not photo-verified</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <CalendarHeart className="mt-0.5 size-5 text-clay" aria-hidden />
          <p>
            <time dateTime={d.starts_at}>{when}</time>
            <span className="block text-sm text-mocha">
              Shown in your device&rsquo;s time zone.
            </span>
          </p>
        </div>
        <div className="flex items-start gap-3">
          <MapPin className="mt-0.5 size-5 text-clay" aria-hidden />
          <p>
            {d.place_name}
            {d.place_address ? (
              <span className="block text-sm text-mocha">
                {d.place_address}
              </span>
            ) : null}
          </p>
        </div>
      </Card>
      <div className="flex items-start gap-3 rounded-2xl bg-linen px-5 py-4 text-sm text-mocha ring-1 ring-oat">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-sage" aria-hidden />
        <p>
          A quick check-in message during the date goes a long way. If
          you&rsquo;re ever worried for their safety, call your local emergency
          number. See our{" "}
          <Link
            href="/safety"
            className="text-clay underline underline-offset-4"
          >
            safety tips
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
