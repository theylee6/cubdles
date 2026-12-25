"use client";

import { useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Sparkles,
  BadgeCheck,
} from "lucide-react";
import { Chip } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import {
  cuddleStyleText,
  intentionText,
  lifestyleText,
  loveLanguageText,
  paceText,
  reasonText,
} from "../copy";
import type { ProfileCard } from "../types";

/**
 * Presentational profile: photo carousel, basics, why-you-might-click, prompts, affection, interests.
 * `compact` shows just the first screen (for the swipe deck); full shows everything (profile page).
 */
export function ProfileView({
  card,
  compact = false,
  className,
}: {
  card: ProfileCard;
  compact?: boolean;
  className?: string;
}) {
  const reasons = (card.compatibility?.reasons ?? [])
    .map(reasonText)
    .filter((x): x is string => Boolean(x));
  const a = card.affection;
  const affectionBadges = [
    cuddleStyleText(a?.cuddle_style),
    paceText(a?.pace),
    a?.touch_comfort ? `Cuddle love ${a.touch_comfort}/5` : null,
    ...(a?.love_languages ?? []).map(loveLanguageText),
  ].filter((x): x is string => Boolean(x));
  const meta = [card.distance_label, card.city, card.last_active_label].filter(
    Boolean,
  );

  return (
    <article
      className={cn(
        "overflow-hidden rounded-[var(--radius-sheet)] bg-cream ring-1 ring-oat shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <PhotoCarousel card={card} />
      {/* The details sit on a "blanket" pulled up over the photo, with a stitched edge. */}
      <div className="relative -mt-8 flex flex-col gap-5 rounded-t-[2rem] bg-cream p-5 pt-4 sm:p-6 sm:pt-5">
        <div aria-hidden className="mx-auto mb-1 h-0 w-[calc(100%-1rem)] border-t-2 border-dashed border-clay/40" />
        <header className="flex flex-col gap-1">
          <h2 className="text-4xl font-light leading-none">
            {card.display_name}
            {card.age ? <span className="text-mocha">, {card.age}</span> : null}
            {card.verified ? (
              <span className="ml-2 inline-flex translate-y-[-5px] items-center gap-1 rounded-full bg-sage-soft px-2.5 py-0.5 align-middle font-sans text-xs font-semibold text-sage-deep">
                <BadgeCheck className="size-3.5" aria-hidden /> Verified
              </span>
            ) : null}
          </h2>
          <p className="text-sm text-mocha">
            {[card.gender, card.pronouns].filter(Boolean).join(" · ")}
          </p>
          {meta.length ? (
            <p className="flex items-center gap-1.5 text-sm text-mocha">
              <MapPin className="size-4" aria-hidden /> {meta.join(" · ")}
            </p>
          ) : null}
        </header>

        {reasons.length ? (
          <section
            aria-label="Why you might click"
            className="rounded-2xl bg-blush-soft px-4 py-3"
          >
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-clay-deep">
              <Sparkles className="size-3.5" aria-hidden /> Why you might click
            </p>
            <ul className="flex flex-col gap-0.5 text-sm text-cocoa">
              {reasons.slice(0, compact ? 2 : 6).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {affectionBadges.length ? <ClosenessTable a={a} /> : null}

        {card.prompts[0] ? (
          <Prompt q={card.prompts[0].question} a={card.prompts[0].answer} />
        ) : null}

        {!compact ? (
          <>
            {card.bio ? (
              <p className="whitespace-pre-line leading-relaxed text-cocoa">
                {card.bio}
              </p>
            ) : null}
            {intentionText(card.intention) ? (
              <p className="text-sm">
                <span className="text-mocha">Looking for </span>
                {intentionText(card.intention)?.toLowerCase()}
              </p>
            ) : null}
            {card.prompts.slice(1).map((p) => (
              <Prompt key={p.question} q={p.question} a={p.answer} />
            ))}
            {card.interests.length ? (
              <div className="flex flex-wrap gap-2" aria-label="Interests">
                {card.interests.map((i) => (
                  <Chip key={i}>{i}</Chip>
                ))}
              </div>
            ) : null}
            <Facts card={card} />
          </>
        ) : null}
      </div>
    </article>
  );
}

function Prompt({ q, a }: { q: string; a: string }) {
  return (
    <section className="rounded-2xl bg-linen px-4 py-3 ring-1 ring-oat/70">
      <p className="text-sm text-mocha">{q}</p>
      <p className="font-display text-xl leading-snug">{a}</p>
    </section>
  );
}

function Facts({ card }: { card: ProfileCard }) {
  const facts = [
    card.job_title,
    card.education,
    ...Object.entries(card.lifestyle ?? {}).map(([k, v]) =>
      lifestyleText(k, v),
    ),
  ].filter((x): x is string => Boolean(x));
  if (!facts.length) return null;
  return (
    <ul className="flex flex-col gap-1 text-sm text-mocha" aria-label="About">
      {facts.map((f) => (
        <li key={f}>{f}</li>
      ))}
    </ul>
  );
}

function PhotoCarousel({ card }: { card: ProfileCard }) {
  const photos = card.photos.filter((p) => p.url);
  const [i, setI] = useState(0);
  if (!photos.length) {
    return (
      <div className="flex aspect-[4/5] items-center justify-center bg-linen text-mocha">
        No photos yet
      </div>
    );
  }
  const photo = photos[Math.min(i, photos.length - 1)];
  return (
    <div className="relative aspect-[4/5] bg-linen">
      {/* eslint-disable-next-line @next/next/no-img-element -- signed URLs from private storage */}
      <img
        src={photo.url!}
        alt={`${card.display_name ?? "Profile"} — photo ${i + 1} of ${photos.length}`}
        className="size-full object-cover"
      />
      {photos.length > 1 ? (
        <>
          <div className="absolute inset-x-3 top-3 flex gap-1" aria-hidden>
            {photos.map((p, j) => (
              <span
                key={p.id}
                className={cn(
                  "h-1 flex-1 rounded-full",
                  j === i ? "bg-cream" : "bg-cream/45",
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setI((i - 1 + photos.length) % photos.length)}
            aria-label="Previous photo"
            className="absolute inset-y-0 left-0 flex w-1/3 items-center justify-start pl-2 text-cream/0 hover:text-cream focus-visible:text-cream"
          >
            <ChevronLeft className="size-8 drop-shadow" />
          </button>
          <button
            type="button"
            onClick={() => setI((i + 1) % photos.length)}
            aria-label="Next photo"
            className="absolute inset-y-0 right-0 flex w-1/3 items-center justify-end pr-2 text-cream/0 hover:text-cream focus-visible:text-cream"
          >
            <ChevronRight className="size-8 drop-shadow" />
          </button>
        </>
      ) : null}
    </div>
  );
}

type Affection = NonNullable<ProfileCard["affection"]>;

function Scale({ value, low, high }: { value: number; low: string; high: string }) {
  const word = value <= 2 ? low : value >= 4 ? high : "Somewhere in between";
  return (
    <span className="flex items-center gap-2">
      <span className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={cn(
              "size-2 rounded-full",
              i <= value ? "bg-clay" : "bg-oat",
            )}
          />
        ))}
      </span>
      <span className="text-sm text-mocha">
        {word}
        <span className="sr-only"> ({value} of 5)</span>
      </span>
    </span>
  );
}

/** "How I like to be close": the affection profile as rows, quicker to read than a cloud of tags. */
function ClosenessTable({ a }: { a: Affection | null }) {
  if (!a) return null;
  const rows: { label: string; value: ReactNode }[] = [];
  const style = cuddleStyleText(a.cuddle_style);
  if (style) rows.push({ label: "Cuddle style", value: style });
  const pace = paceText(a.pace);
  if (pace) rows.push({ label: "Pace", value: pace });
  if (a.touch_comfort)
    rows.push({
      label: "Cuddles",
      value: <Scale value={a.touch_comfort} low="A little goes a long way" high="Can't get enough" />,
    });
  if (a.public_affection)
    rows.push({
      label: "Holding hands in public",
      value: <Scale value={a.public_affection} low="Keep it private" high="Love it" />,
    });
  if (a.love_languages?.length)
    rows.push({ label: "Feels cared for through", value: a.love_languages.map(loveLanguageText).join(", ") });
  if (!rows.length) return null;
  return (
    <section aria-labelledby="closeness" className="rounded-[var(--radius-card)] bg-linen px-4 py-3 ring-1 ring-oat">
      <h3 id="closeness" className="font-display text-lg font-semibold">
        How I like to be close
      </h3>
      <dl className="mt-1 divide-y divide-oat">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
            <dt className="font-display text-[0.95rem]">{r.label}</dt>
            <dd className="text-right text-sm font-medium">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-xs text-mocha">A starting point, not a promise. Always ask in the moment.</p>
    </section>
  );
}
