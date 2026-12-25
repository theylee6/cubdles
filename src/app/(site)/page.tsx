import {
  HeartHandshake,
  MessageCircleHeart,
  ShieldCheck,
} from "lucide-react";
import { BdMascot } from "@/components/brand";
import {
  MugIllustration,
  PillowsIllustration,
  ShieldIllustration,
} from "@/components/illustrations";
import { ButtonLink } from "@/components/ui/button";
import {
  Card,
  Chip,
  Container,
  Eyebrow,
  SectionHeading,
} from "@/components/ui/primitives";

export default function HomePage() {
  return (
    <>
      {/* Hero: an evening scene lit by a lamp */}
      <section className="relative overflow-hidden bg-night text-cream-text">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-amber/30 blur-[70px]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-1/2 h-80 w-[40rem] -translate-x-1/2 rounded-full bg-amber/35 blur-[100px] lg:left-[72%]"
        />
        <Container className="relative grid items-end gap-6 pt-10 sm:pt-16 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
          <div className="flex flex-col gap-6 pb-4 lg:pb-28">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber">
              Dating, but cozier
            </p>
            <h1 className="text-balance text-[2.9rem] font-light leading-[1.02] sm:text-7xl">
              For people who&rsquo;d rather be{" "}
              <span className="text-amber">held</span> than swiped&nbsp;past.
            </h1>
            <p className="max-w-lg text-pretty text-lg leading-relaxed text-cream-text/80">
              Cubdles (said &ldquo;cuddles&rdquo;) matches you on how you like
              to be close: slow mornings, sofa nights, hand-holding, the pace
              that feels right.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <ButtonLink
                href="/join"
                size="lg"
                className="bg-amber text-night shadow-[0_12px_32px_rgb(242_166_90/0.4)] hover:bg-amber-soft"
              >
                Join Cubdles, it&rsquo;s free
              </ButtonLink>
              <ButtonLink
                href="/how-it-works"
                variant="ghost"
                size="lg"
                className="text-cream-text hover:bg-night-2"
              >
                How it works
              </ButtonLink>
            </div>
          </div>
          <BdMascot className="mx-auto -mb-2 w-[min(88%,26rem)] text-cream-text" />
        </Container>
        <svg
          aria-hidden
          viewBox="0 0 390 40"
          preserveAspectRatio="none"
          className="relative -mt-6 block h-10 w-full text-cream"
        >
          <path d="M0 18C65 2 130 34 195 18S325 2 390 18V40H0Z" fill="currentColor" />
        </svg>
      </section>

      {/* Our promise */}
      <section aria-labelledby="promise" className="pb-6 pt-10">
        <Container className="max-w-3xl">
          <h2 id="promise" className="text-3xl sm:text-4xl">
            Our promise
          </h2>
          <ol className="mt-4">
            {[
              "A person checks every photo before anyone sees it.",
              "Nobody can message you until you both say yes.",
              "Report, block or share your date from any chat, any time.",
            ].map((t, i) => (
              <li
                key={t}
                className="flex items-baseline gap-5 border-t-2 border-dashed border-oat py-4 text-lg font-medium"
              >
                <span className="font-display text-2xl text-clay" aria-hidden>
                  0{i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* What makes it different */}
      <section aria-labelledby="different" className="py-20">
        <Container className="flex flex-col gap-12">
          <SectionHeading
            eyebrow="Why Cubdles"
            title={
              <span id="different">Closeness, said out loud — gently</span>
            }
            intro="Most apps leave the most important part for the third date. We put it on the profile, in a way that feels warm rather than awkward."
          />
          <div className="grid gap-5 md:grid-cols-3">
            <Card className="flex flex-col gap-4">
              <HeartHandshake
                className="size-7 text-clay"
                strokeWidth={1.5}
                aria-hidden
              />
              <h3 className="text-xl">An affection profile</h3>
              <p className="leading-relaxed text-mocha">
                A few playful questions — big spoon or little, how quickly you
                warm up, how you show you care — that shape who you see first.
              </p>
            </Card>
            <Card className="flex flex-col gap-4">
              <MessageCircleHeart
                className="size-7 text-clay"
                strokeWidth={1.5}
                aria-hidden
              />
              <h3 className="text-xl">Consent comes first</h3>
              <p className="leading-relaxed text-mocha">
                Pace and boundaries are visible before you match. Nobody can
                message you until you&rsquo;ve both said yes, and you can
                unmatch or block in two taps.
              </p>
            </Card>
            <Card className="flex flex-col gap-4">
              <ShieldCheck
                className="size-7 text-clay"
                strokeWidth={1.5}
                aria-hidden
              />
              <h3 className="text-xl">Real people, checked</h3>
              <p className="leading-relaxed text-mocha">
                Every account is 18+, every photo is reviewed, and a verified
                badge appears only when a live selfie check has actually passed.
              </p>
            </Card>
          </div>
        </Container>
      </section>

      {/* Affection profile showcase */}
      <section aria-labelledby="affection" className="py-20">
        <Container>
          <div className="grid items-center gap-12 rounded-[var(--radius-sheet)] bg-linen px-6 py-12 ring-1 ring-oat/70 sm:px-12 lg:grid-cols-2">
            <div className="flex flex-col gap-6">
              <Eyebrow>Your affection profile</Eyebrow>
              <h2 id="affection" className="text-balance text-3xl sm:text-4xl">
                Small answers that say a lot
              </h2>
              <p className="text-lg leading-relaxed text-mocha">
                Takes about two minutes. Change it any time. Nothing here is
                ever shown as a number — just soft badges that start better
                conversations.
              </p>
              <dl className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <dt className="text-sm font-medium text-cocoa">
                    Cuddle style
                  </dt>
                  <dd className="flex flex-wrap gap-2">
                    <Chip>Big spoon</Chip>
                    <Chip selected>Little spoon</Chip>
                    <Chip>Either, happily</Chip>
                  </dd>
                </div>
                <div className="flex flex-col gap-2">
                  <dt className="text-sm font-medium text-cocoa">Pace</dt>
                  <dd className="flex flex-wrap gap-2">
                    <Chip selected>Slow & steady</Chip>
                    <Chip>Somewhere in between</Chip>
                    <Chip>I warm up fast</Chip>
                  </dd>
                </div>
                <div className="flex flex-col gap-2">
                  <dt className="text-sm font-medium text-cocoa">
                    I feel most cared for through
                  </dt>
                  <dd className="flex flex-wrap gap-2">
                    <Chip selected>Quality time</Chip>
                    <Chip selected>Touch</Chip>
                    <Chip>Kind words</Chip>
                    <Chip>Little acts</Chip>
                  </dd>
                </div>
              </dl>
            </div>
            <div className="flex items-center justify-center gap-6">
              <PillowsIllustration className="w-48 sm:w-64" />
              <MugIllustration className="hidden w-28 sm:block" />
            </div>
          </div>
        </Container>
      </section>

      {/* Steps */}
      <section aria-labelledby="steps" className="py-20">
        <Container className="flex flex-col gap-12">
          <SectionHeading
            eyebrow="How it works"
            title={<span id="steps">Three unhurried steps</span>}
            align="center"
          />
          <ol className="grid gap-5 md:grid-cols-3">
            {[
              {
                n: "1",
                t: "Make a profile that sounds like you",
                d: "Photos, a few prompts, and your affection profile. Save and finish later whenever you like.",
              },
              {
                n: "2",
                t: "Meet people who fit",
                d: "Swipe or browse. Your daily picks show why you might click — shared interests, intentions, and pace.",
              },
              {
                n: "3",
                t: "Talk when you both say yes",
                d: "A match opens a private chat. Share photos and voice notes, and take it at your pace.",
              },
            ].map((s) => (
              <li
                key={s.n}
                className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-cream p-6 ring-1 ring-oat"
              >
                <span className="font-display flex size-10 items-center justify-center rounded-full bg-blush-soft text-lg text-clay">
                  {s.n}
                </span>
                <h3 className="text-xl">{s.t}</h3>
                <p className="leading-relaxed text-mocha">{s.d}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Safety band */}
      <section aria-labelledby="safety" className="py-20">
        <Container className="grid items-center gap-10 md:grid-cols-[auto_1fr]">
          <ShieldIllustration className="mx-auto w-36" />
          <div className="flex flex-col gap-4">
            <h2 id="safety" className="text-3xl">
              Warm doesn&rsquo;t mean careless
            </h2>
            <p className="max-w-2xl text-lg leading-relaxed text-mocha">
              Cubdles is for dating — never for paid &ldquo;cuddle
              sessions&rdquo; or anything sold. Our moderators review reports,
              and you control who sees you, what they see, and when.
            </p>
            <div>
              <ButtonLink href="/safety" variant="secondary">
                Visit the Safety centre
              </ButtonLink>
            </div>
          </div>
        </Container>
      </section>

      {/* Final CTA */}
      <section className="pb-8 pt-12">
        <Container>
          <div className="relative flex flex-col items-center gap-6 overflow-hidden rounded-[var(--radius-sheet)] bg-night px-6 pb-0 pt-16 text-center text-cream-text">
            <div aria-hidden className="pointer-events-none absolute bottom-0 left-1/2 h-56 w-[30rem] -translate-x-1/2 rounded-full bg-amber/35 blur-[80px]" />
            <h2 className="relative text-balance text-3xl font-light sm:text-5xl">
              Someone out there is also a little spoon.
            </h2>
            <p className="relative max-w-lg text-lg text-cream-text/80">
              Join free, take your time, and see who feels like home.
            </p>
            <ButtonLink
              href="/join"
              size="lg"
              className="relative bg-amber text-night shadow-[0_12px_32px_rgb(242_166_90/0.4)] hover:bg-amber-soft"
            >
              Join Cubdles
            </ButtonLink>
            <BdMascot className="relative mt-4 w-64 text-cream-text sm:w-80" />
          </div>
        </Container>
      </section>
    </>
  );
}
