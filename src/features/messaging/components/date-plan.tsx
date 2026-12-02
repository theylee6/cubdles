"use client";

import { useState, useTransition, type FormEvent } from "react";
import { CalendarHeart, Check, MapPin, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  cancelDateAction,
  dateFeedbackAction,
  proposeDateAction,
  respondDateAction,
  shareDateAction,
  stopSharingDateAction,
} from "../actions";
import type { DateFeedback, DatePlan } from "../types";

function whenLabel(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Local "YYYY-MM-DDTHH:mm" for a datetime-local input, in the browser's zone. */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The plan pinned at the top of the chat: propose → they confirm → share with a friend. */
export function DatePlanBanner({
  plan,
  meId,
  otherName,
  timeZone,
  onChange,
  onPlan,
  feedback = null,
  onReport,
  nowMs = 0,
}: {
  plan: DatePlan;
  meId: string;
  otherName: string;
  timeZone: string;
  onChange: (p: DatePlan) => void;
  onPlan: () => void;
  /** My answer to "Did you meet?" (null until I answer). */
  feedback?: DateFeedback | null;
  onReport?: () => void;
  nowMs?: number;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const mine = plan.proposed_by === meId;

  function run(
    fn: () => Promise<
      { ok: true; plan: DatePlan } | { ok: false; message: string }
    >,
  ) {
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.message);
      setError(null);
      onChange(r.plan);
    });
  }

  const ended = plan.status === "declined" || plan.status === "cancelled";
  return (
    <div
      className={cn(
        "mb-2 rounded-2xl px-3.5 py-2.5 ring-1",
        plan.status === "confirmed"
          ? "bg-sage-soft ring-sage/50"
          : ended
            ? "bg-linen ring-oat"
            : "bg-blush-soft ring-blush",
      )}
    >
      <div className="flex items-start gap-3">
        <CalendarHeart
          className="mt-0.5 size-5 shrink-0 text-clay"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {plan.status === "confirmed"
              ? "Date confirmed"
              : plan.status === "proposed"
                ? mine
                  ? `Waiting for ${otherName} to confirm`
                  : `${otherName} suggested a date`
                : plan.status === "declined"
                  ? mine
                    ? `${otherName} couldn't make that one`
                    : "You passed on that plan"
                  : "Plan called off"}
          </p>
          <p className={cn("text-[15px]", ended && "text-mocha line-through")}>
            {whenLabel(plan.starts_at, timeZone)} · {plan.place_name}
          </p>
          {plan.place_address ? (
            <p className="hidden items-center gap-1 text-sm text-mocha sm:flex">
              <MapPin className="size-3.5" aria-hidden /> {plan.place_address}
            </p>
          ) : null}
          {plan.note && !ended ? (
            <p className="mt-1 line-clamp-2 text-sm text-mocha">
              &ldquo;{plan.note}&rdquo;
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="mt-1 text-sm text-alert">
              {error}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1.5">
            {plan.status === "proposed" && !mine ? (
              <>
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() => run(() => respondDateAction(plan.id, true))}
                >
                  <Check className="size-4" aria-hidden /> Sounds good
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  onClick={onPlan}
                >
                  Another time
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => run(() => respondDateAction(plan.id, false))}
                >
                  Not now
                </Button>
              </>
            ) : null}
            {plan.status === "confirmed" ? (
              <>
                <Button size="sm" onClick={() => setShareOpen(true)}>
                  <Share2 className="size-4" aria-hidden /> Share with a friend
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => run(() => cancelDateAction(plan.id))}
                >
                  Call it off
                </Button>
              </>
            ) : null}
            {plan.status === "proposed" && mine ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  onClick={onPlan}
                >
                  Change
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => run(() => cancelDateAction(plan.id))}
                >
                  Withdraw
                </Button>
              </>
            ) : null}
            {ended ? (
              <Button size="sm" variant="secondary" onClick={onPlan}>
                Plan another
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {plan.status === "confirmed" &&
      nowMs > Date.parse(plan.starts_at) + 3_600_000 ? (
        <DidYouMeet
          planId={plan.id}
          otherName={otherName}
          initial={feedback}
          onReport={onReport}
        />
      ) : null}
      <ShareDateSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        plan={plan}
        otherName={otherName}
        timeZone={timeZone}
      />
    </div>
  );
}

export function PlanDateSheet({
  open,
  onClose,
  matchId,
  otherName,
  onPlanned,
}: {
  open: boolean;
  onClose: () => void;
  matchId: string;
  otherName: string;
  onPlanned: (p: DatePlan) => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [{ min, max }] = useState(() => ({
    min: toLocalInput(new Date(Date.now() + 45 * 60_000)),
    max: toLocalInput(new Date(Date.now() + 59 * 86_400_000)),
  }));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const local = String(f.get("when") ?? "");
    const when = local ? new Date(local) : null;
    if (!when || Number.isNaN(when.getTime()))
      return setError("Pick a day and time.");
    start(async () => {
      const r = await proposeDateAction({
        matchId,
        placeName: String(f.get("place") ?? ""),
        placeAddress: String(f.get("address") ?? "") || undefined,
        startsAt: when.toISOString(),
        note: String(f.get("note") ?? "") || undefined,
      });
      if (!r.ok) return setError(r.message);
      setError(null);
      onPlanned(r.plan);
      onClose();
    });
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Plan a date with ${otherName}`}
      description="Pick somewhere public for a first meet. Once you both confirm, you can share the plan with a friend."
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Where
          <input
            name="place"
            required
            minLength={2}
            maxLength={120}
            placeholder="e.g. Blue Tokai, Bandra"
            className="min-h-11 rounded-2xl bg-cream px-4 text-[15px] font-normal ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Address or landmark{" "}
          <span className="font-normal text-mocha">(optional)</span>
          <input
            name="address"
            maxLength={200}
            className="min-h-11 rounded-2xl bg-cream px-4 text-[15px] font-normal ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          When
          <input
            name="when"
            type="datetime-local"
            required
            min={min}
            max={max}
            className="min-h-11 rounded-2xl bg-cream px-4 text-[15px] font-normal ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          A note <span className="font-normal text-mocha">(optional)</span>
          <textarea
            name="note"
            rows={2}
            maxLength={300}
            placeholder="Coffee, then a walk if we're having fun?"
            className="rounded-2xl bg-cream px-4 py-3 text-[15px] font-normal ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
          />
        </label>
        {error ? (
          <p
            role="alert"
            className="rounded-2xl bg-blush-soft px-4 py-2.5 text-sm ring-1 ring-blush"
          >
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Sending…" : "Suggest this date"}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function ShareDateSheet({
  open,
  onClose,
  plan,
  otherName,
  timeZone,
}: {
  open: boolean;
  onClose: () => void;
  plan: DatePlan;
  otherName: string;
  timeZone: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function create() {
    start(async () => {
      const r = await shareDateAction(plan.id);
      if (!r.ok) return setMsg(r.message);
      setUrl(r.url);
      const text = `I'm meeting ${otherName} on ${whenLabel(plan.starts_at, timeZone)} at ${plan.place_name}. Details: ${r.url}`;
      if (navigator.share) {
        try {
          await navigator.share({ title: "My date plan", text });
          return setMsg("Shared.");
        } catch {
          /* cancelled: fall through to copy */
        }
      }
      try {
        await navigator.clipboard.writeText(text);
        setMsg("Link copied. Paste it to someone you trust.");
      } catch {
        setMsg(null);
      }
    });
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Share my date"
      description={`Send a private link to someone you trust. It shows ${otherName}'s first name, age, one photo, the place and time, and stops working the day after.`}
    >
      {url ? (
        <div className="flex flex-col gap-2">
          <input
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Share link"
            className="min-h-11 rounded-2xl bg-linen px-4 text-sm ring-1 ring-oat"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(url)
                  .then(() => setMsg("Link copied."))
              }
            >
              Copy link
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                start(async () => {
                  const r = await stopSharingDateAction(url);
                  if (r.ok) {
                    setUrl(null);
                    setMsg("Link turned off.");
                  } else setMsg(r.message);
                })
              }
            >
              <X className="size-4" aria-hidden /> Turn off link
            </Button>
          </div>
        </div>
      ) : (
        <Button onClick={create} disabled={pending}>
          <Share2 className="size-4" aria-hidden />{" "}
          {pending ? "Creating…" : "Create link"}
        </Button>
      )}
      {msg ? (
        <p role="status" className="text-sm text-mocha">
          {msg}
        </p>
      ) : null}
    </Sheet>
  );
}

/**
 * "Did you meet?" (Hinge's We Met idea, with safety first): private to you. No-shows and
 * "I didn't feel safe" answers reach our moderators; nothing is shown to the other person.
 */
function DidYouMeet({
  planId,
  otherName,
  initial,
  onReport,
}: {
  planId: string;
  otherName: string;
  initial: DateFeedback | null;
  onReport?: () => void;
}) {
  const [answer, setAnswer] = useState<DateFeedback | null>(initial);
  const [step, setStep] = useState<"ask" | "how" | "done">(
    initial ? "done" : "ask",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(f: DateFeedback) {
    start(async () => {
      const r = await dateFeedbackAction({
        planId,
        outcome: f.outcome,
        rating: f.rating,
        feltSafe: f.felt_safe,
      });
      if (!r.ok) return setError(r.message);
      setError(null);
      setAnswer(f);
      setStep("done");
    });
  }

  return (
    <div className="mt-3 border-t border-oat/80 pt-3">
      {step === "ask" ? (
        <>
          <p className="text-sm font-semibold">Did you meet {otherName}?</p>
          <p className="text-xs text-mocha">
            Only you see your answer. It helps us keep Cubdles safe.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={() => setStep("how")}>
              Yes, we met
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                save({ outcome: "rescheduled", rating: null, felt_safe: null })
              }
            >
              We moved it
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                save({ outcome: "cancelled", rating: null, felt_safe: null })
              }
            >
              It was called off
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                save({ outcome: "no_show", rating: null, felt_safe: null })
              }
            >
              They didn&rsquo;t show up
            </Button>
          </div>
        </>
      ) : null}
      {step === "how" ? (
        <>
          <p className="text-sm font-semibold">How was it?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                save({ outcome: "met", rating: "great", felt_safe: true })
              }
            >
              Great
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                save({ outcome: "met", rating: "good", felt_safe: true })
              }
            >
              Good
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                save({ outcome: "met", rating: "not_for_me", felt_safe: true })
              }
            >
              Not for me
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                save({ outcome: "met", rating: "not_for_me", felt_safe: false })
              }
            >
              I didn&rsquo;t feel safe
            </Button>
          </div>
        </>
      ) : null}
      {step === "done" ? (
        <p className="text-sm text-mocha">
          {answer?.felt_safe === false
            ? "Thank you for telling us. We're sorry. "
            : answer?.outcome === "no_show"
              ? "Sorry they didn't show. Thanks for letting us know. "
              : "Thanks for letting us know. "}
          {answer?.felt_safe === false || answer?.outcome === "no_show" ? (
            onReport ? (
              <button
                type="button"
                onClick={onReport}
                className="font-semibold text-clay underline underline-offset-2"
              >
                Report {otherName}
              </button>
            ) : null
          ) : (
            <button
              type="button"
              onClick={() => setStep("ask")}
              className="text-clay underline underline-offset-2"
            >
              Change answer
            </button>
          )}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-1 text-sm text-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
