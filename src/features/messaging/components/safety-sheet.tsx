"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Ban, BookOpen, ChevronRight, Flag, HeartOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { blockAction } from "@/features/discovery/actions";
import { cn } from "@/lib/utils";
import { unmatchAction } from "../actions";

const UNMATCH_REASONS = [
  { value: "no_spark", label: "No spark" },
  { value: "not_responding", label: "We stopped talking" },
  { value: "met_someone", label: "I met someone" },
  { value: "made_uncomfortable", label: "They made me uncomfortable" },
  { value: "other", label: "Something else" },
] as const;

type Step = "menu" | "unmatch" | "block";

/**
 * One calm place for ending or reporting a conversation (Tinder/Bumble put these behind a shield),
 * so they're always findable but never the first thing you see.
 */
export function SafetySheet({
  open,
  onClose,
  matchId,
  otherId,
  otherName,
  onReport,
}: {
  open: boolean;
  onClose: () => void;
  matchId: string;
  otherId: string;
  otherName: string;
  onReport: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("menu");
  const [reason, setReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function close() {
    setStep("menu");
    setReason(null);
    setError(null);
    onClose();
  }

  function unmatch() {
    start(async () => {
      const r = await unmatchAction(matchId, reason);
      if (!r.ok) return setError(r.message);
      router.push("/app/matches");
    });
  }

  function block() {
    start(async () => {
      const r = await blockAction(otherId);
      if (!r.ok) return setError(r.message ?? "That didn't work.");
      router.push("/app/matches");
    });
  }

  const row =
    "flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left ring-1 ring-oat hover:bg-linen";

  return (
    <Sheet
      open={open}
      onClose={close}
      title={
        step === "unmatch"
          ? `Unmatch ${otherName}?`
          : step === "block"
            ? `Block ${otherName}?`
            : "Safety"
      }
      description={
        step === "menu"
          ? "Everything here is private. We never tell anyone you reported or blocked them."
          : step === "unmatch"
            ? "You'll stop seeing each other's chat. Telling us why is optional and helps keep Cubdles kind."
            : "You'll be hidden from each other everywhere on Cubdles and this chat will close."
      }
    >
      {step === "menu" ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className={row}
            onClick={() => {
              close();
              onReport();
            }}
          >
            <Flag className="size-5 text-clay" aria-hidden />
            <span className="flex-1">
              <span className="block font-medium">Report {otherName}</span>
              <span className="block text-sm text-mocha">
                For anything that broke our guidelines or felt unsafe.
              </span>
            </span>
            <ChevronRight className="size-4 text-mocha" aria-hidden />
          </button>
          <button
            type="button"
            className={row}
            onClick={() => setStep("unmatch")}
          >
            <HeartOff className="size-5 text-mocha" aria-hidden />
            <span className="flex-1">
              <span className="block font-medium">Unmatch</span>
              <span className="block text-sm text-mocha">
                End the conversation quietly.
              </span>
            </span>
            <ChevronRight className="size-4 text-mocha" aria-hidden />
          </button>
          <button
            type="button"
            className={row}
            onClick={() => setStep("block")}
          >
            <Ban className="size-5 text-mocha" aria-hidden />
            <span className="flex-1">
              <span className="block font-medium">Block</span>
              <span className="block text-sm text-mocha">
                Never see each other again.
              </span>
            </span>
            <ChevronRight className="size-4 text-mocha" aria-hidden />
          </button>
          <Link href="/safety" className={row}>
            <BookOpen className="size-5 text-mocha" aria-hidden />
            <span className="flex-1">
              <span className="block font-medium">Dating safety tips</span>
              <span className="block text-sm text-mocha">
                Meeting safely, spotting scams, getting help.
              </span>
            </span>
            <ChevronRight className="size-4 text-mocha" aria-hidden />
          </Link>
        </div>
      ) : null}

      {step === "unmatch" ? (
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">
              Why are you unmatching? (optional)
            </legend>
            {UNMATCH_REASONS.map((r) => (
              <label
                key={r.value}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 ring-1 ring-oat hover:bg-linen",
                  reason === r.value && "bg-linen ring-2 ring-clay",
                )}
              >
                <input
                  type="radio"
                  name="unmatch-reason"
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                  className="accent-[var(--color-clay)]"
                />
                {r.label}
              </label>
            ))}
          </fieldset>
          {reason === "made_uncomfortable" ? (
            <div className="rounded-2xl bg-blush-soft px-4 py-3 text-sm ring-1 ring-blush">
              <p>
                We&rsquo;re sorry. Reporting lets our team look at the
                conversation and protect others. They won&rsquo;t know it was
                you.
              </p>
              <Button
                size="sm"
                className="mt-2"
                onClick={() => {
                  close();
                  onReport();
                }}
              >
                Report instead
              </Button>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-alert">
              {error}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setStep("menu")}>
              Back
            </Button>
            <Button onClick={unmatch} disabled={pending}>
              {pending ? "Unmatching…" : "Unmatch"}
            </Button>
          </div>
        </div>
      ) : null}

      {step === "block" ? (
        <div className="flex flex-col gap-4">
          {error ? (
            <p role="alert" className="text-sm text-alert">
              {error}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setStep("menu")}>
              Back
            </Button>
            <Button onClick={block} disabled={pending}>
              {pending ? "Blocking…" : `Block ${otherName}`}
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
