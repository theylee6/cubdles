import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ConsentState = "yes" | "ask" | "no";

const STYLE: Record<ConsentState, string> = {
  yes: "bg-sage-soft text-sage-deep ring-sage-deep/60",
  ask: "bg-amber-soft text-clay-deep ring-clay-deep/50",
  no: "bg-stone-soft text-mocha ring-mocha/40",
};

const SPOKEN: Record<ConsentState, string> = {
  yes: "yes",
  ask: "ask first",
  no: "not for me",
};

/**
 * A comfort answer for one kind of affection. Meaning never relies on colour alone:
 * filled dot = yes, ring = ask first, dash = not for me, and screen readers hear the state.
 */
export function ConsentChip({
  state,
  children,
  className,
}: {
  state: ConsentState;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ring-1",
        STYLE[state],
        className,
      )}
    >
      {state === "yes" ? (
        <span className="size-2 rounded-full bg-current" aria-hidden />
      ) : state === "ask" ? (
        <span className="size-2 rounded-full ring-2 ring-current" aria-hidden />
      ) : (
        <span className="h-0.5 w-2.5 rounded bg-current" aria-hidden />
      )}
      <span>
        {children}
        <span className="sr-only">: {SPOKEN[state]}</span>
      </span>
    </span>
  );
}
