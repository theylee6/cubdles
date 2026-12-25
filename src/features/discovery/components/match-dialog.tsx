"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { BdMascot } from "@/components/brand";
import { Button, buttonClasses } from "@/components/ui/button";
import type { ProfileCard } from "../types";

/** The "it's a match" moment. Native <dialog> for focus trapping and Escape handling. */
export function MatchDialog({
  card,
  onClose,
}: {
  card: ProfileCard | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (card && !d.open) d.showModal();
    if (!card && d.open) d.close();
  }, [card]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="match-title"
      className="m-auto w-[min(92vw,420px)] overflow-hidden rounded-[var(--radius-sheet)] bg-night p-0 text-cream-text shadow-[var(--shadow-float)] backdrop:bg-night/60 backdrop:backdrop-blur-sm"
    >
      {card ? (
        <div className="relative flex flex-col items-center gap-5 px-6 pb-8 pt-10 text-center">
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-10 h-44 w-72 -translate-x-1/2 rounded-full bg-amber/40 blur-[60px]" />
          <BdMascot className="relative w-48 text-cream-text" blanket={false} />
          <h2 id="match-title" className="relative text-4xl font-light">
            You both said <span className="text-amber">yes</span>.
          </h2>
          <p className="relative text-cream-text/80">
            You and {card.display_name} can talk now. Try a Comfort check in the
            chat to see what you&rsquo;re both happy with, privately.
          </p>
          <div className="flex w-full flex-col gap-3">
            <Link
              href={
                card.match_id ? `/app/matches/${card.match_id}` : "/app/matches"
              }
              className={buttonClasses(
                "primary",
                "lg",
                "w-full bg-amber text-night shadow-[0_12px_32px_rgb(242_166_90/0.35)] hover:bg-amber-soft",
              )}
            >
              {card.match_id
                ? `Message ${card.display_name ?? "them"}`
                : "Go to matches"}
            </Link>
            <Button
              variant="ghost"
              onClick={onClose}
              className="text-cream-text hover:bg-night-2"
            >
              Keep discovering
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
