"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { unblockAction } from "./actions";

export type BlockedPerson = {
  id: string;
  name: string | null;
  blockedAt: string;
};

const fmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** Settings → Blocked people: see who you blocked and undo it. */
export function BlockedList({ people }: { people: BlockedPerson[] }) {
  const [gone, setGone] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = people.filter((p) => !gone.includes(p.id));
  if (!shown.length)
    return (
      <p className="text-sm text-mocha">You haven&rsquo;t blocked anyone.</p>
    );
  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-y divide-oat">
        {shown.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-3 py-2"
          >
            <span className="text-[15px]">
              {p.name ?? "A member who has left"}
              <span className="block text-xs text-mocha">
                Blocked {fmt.format(new Date(p.blockedAt))}
              </span>
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await unblockAction(p.id);
                  if (r.ok) setGone((g) => [...g, p.id]);
                  else setError(r.message ?? "That didn't work.");
                })
              }
            >
              Unblock
            </Button>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      ) : null}
      <p className="text-xs text-mocha">
        Unblocking lets you see each other again in Discover. It doesn&rsquo;t
        bring back an ended match or its messages.
      </p>
    </div>
  );
}
