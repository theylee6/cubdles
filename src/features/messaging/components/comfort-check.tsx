"use client";

import { useState, useTransition } from "react";
import { HeartHandshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { saveComfortAction } from "../actions";
import { COMFORT_ITEMS, comfortLabel } from "../comfort";
import type { ComfortState } from "../types";

/**
 * Comfort check: each person privately ticks the kinds of closeness they'd be happy with.
 * Cubdles only ever shows what you BOTH ticked, so nobody has to ask awkwardly and nobody sees a "no".
 * It's a starting point, never a promise: consent is always in the moment.
 */
export function ComfortCheckSheet({
  open,
  onClose,
  matchId,
  otherName,
  state,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  matchId: string;
  otherName: string;
  state: ComfortState | null;
  onSaved: (s: ComfortState) => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Comfort check"
      description={
        <>
          Tick what you&rsquo;d feel comfortable with when you meet. {otherName}{" "}
          never sees your answers: you&rsquo;ll both only see what you{" "}
          <strong>both</strong> ticked.
        </>
      }
    >
      {/* Remounts each time the sheet opens, so it starts from the saved answers. */}
      {open ? (
        <ComfortBody
          matchId={matchId}
          otherName={otherName}
          state={state}
          onSaved={onSaved}
        />
      ) : null}
    </Sheet>
  );
}

function ComfortBody({
  matchId,
  otherName,
  state,
  onSaved,
}: {
  matchId: string;
  otherName: string;
  state: ComfortState | null;
  onSaved: (s: ComfortState) => void;
}) {
  const [picked, setPicked] = useState<string[]>(state?.mine ?? []);
  const [editing, setEditing] = useState(!state?.mine);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle(key: string) {
    setPicked((p) =>
      p.includes(key) ? p.filter((k) => k !== key) : [...p, key],
    );
  }

  function save() {
    start(async () => {
      const r = await saveComfortAction(matchId, picked);
      if (!r.ok) return setError(r.message);
      setError(null);
      setEditing(false);
      onSaved(r.state);
    });
  }

  return editing ? (
    <>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">
          Kinds of closeness you&rsquo;re comfortable with
        </legend>
        {COMFORT_ITEMS.map((i) => {
          const on = picked.includes(i.key);
          return (
            <label
              key={i.key}
              className={cn(
                "cursor-pointer select-none rounded-full px-4 py-2 text-[15px] ring-1 transition",
                on
                  ? "bg-clay text-cream ring-clay"
                  : "bg-cream ring-oat hover:bg-linen",
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={() => toggle(i.key)}
              />
              {i.label}
            </label>
          );
        })}
      </fieldset>
      <p className="text-xs text-mocha">
        You can change this any time. Ticking nothing is completely fine.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        {state?.mine ? (
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        ) : null}
        <Button onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save privately"}
        </Button>
      </div>
    </>
  ) : (
    <ComfortResult
      state={state}
      otherName={otherName}
      onEdit={() => setEditing(true)}
    />
  );
}

function ComfortResult({
  state,
  otherName,
  onEdit,
}: {
  state: ComfortState | null;
  otherName: string;
  onEdit: () => void;
}) {
  if (!state?.other_answered) {
    return (
      <div className="flex flex-col gap-3">
        <p className="rounded-2xl bg-linen px-4 py-3 text-[15px] ring-1 ring-oat">
          Saved. We&rsquo;ll show what you have in common once {otherName} has
          done theirs.
        </p>
        <Button variant="secondary" onClick={onEdit}>
          Change my answers
        </Button>
      </div>
    );
  }
  const mutual = state.mutual ?? [];
  return (
    <div className="flex flex-col gap-3">
      {mutual.length ? (
        <>
          <p className="text-sm font-medium">
            You&rsquo;re both comfortable with
          </p>
          <ul className="flex flex-wrap gap-2">
            {mutual.map((k) => (
              <li
                key={k}
                className="flex items-center gap-1.5 rounded-full bg-sage-soft px-3 py-1.5 text-[15px] ring-1 ring-sage/50"
              >
                <HeartHandshake className="size-4 text-clay" aria-hidden />{" "}
                {comfortLabel(k)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="rounded-2xl bg-linen px-4 py-3 text-[15px] ring-1 ring-oat">
          Nothing in common yet, and that&rsquo;s okay. Take things at whatever
          pace feels right and talk about it when you meet.
        </p>
      )}
      <p className="text-xs text-mocha">
        A starting point, not a promise: check in with each other in the moment,
        and anyone can change their mind.
      </p>
      <Button variant="secondary" onClick={onEdit}>
        Change my answers
      </Button>
    </div>
  );
}
