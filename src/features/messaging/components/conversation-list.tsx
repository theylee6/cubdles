"use client";

import Link from "next/link";
import { useState } from "react";
import { BadgeCheck, BellOff, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { listTimeLabel } from "../copy";
import type { ConversationSummary } from "../types";

type Filter = "all" | "your_turn" | "unread";

function Avatar({
  c,
  size = "md",
}: {
  c: ConversationSummary;
  size?: "md" | "lg";
}) {
  return (
    <span
      className={cn(
        "relative block shrink-0",
        size === "lg" ? "size-16" : "size-14",
      )}
    >
      <span className="block size-full overflow-hidden rounded-full bg-linen">
        {c.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.photoUrl} alt="" className="size-full object-cover" />
        ) : null}
      </span>
      {c.verified ? (
        <span
          className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-cream"
          aria-hidden
        >
          <BadgeCheck className="size-4 text-clay" />
        </span>
      ) : null}
    </span>
  );
}

/**
 * Matches and conversations: new matches as a row of faces, then chats with "Your turn" first
 * (Hinge's nudge against accidental ghosting), search, filters and hidden chats.
 */
export function ConversationList({
  items,
  nowIso,
  timeZone,
  activeId,
}: {
  items: ConversationSummary[];
  nowIso: string;
  timeZone: string;
  activeId?: string;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showHidden, setShowHidden] = useState(false);

  const visible = items.filter((c) => !c.hidden);
  const hidden = items.filter((c) => c.hidden);
  const fresh = visible.filter((c) => !c.lastMessageAt);
  const chats = visible.filter((c) => c.lastMessageAt);
  const yourTurn = chats.filter((c) => !c.lastMine).length;

  const needle = q.trim().toLowerCase();
  const shown = (showHidden ? hidden : chats)
    .filter((c) => !needle || c.name.toLowerCase().includes(needle))
    .filter((c) =>
      filter === "your_turn"
        ? !c.lastMine
        : filter === "unread"
          ? c.unread > 0
          : true,
    );

  if (!items.length) {
    return (
      <div className="m-4 rounded-[var(--radius-card)] bg-linen px-5 py-10 text-center text-mocha ring-1 ring-oat">
        <p className="font-display text-xl text-cocoa">No matches yet</p>
        <p className="mt-2 text-sm">
          When you and someone both like each other, they&rsquo;ll appear here
          and you can start talking.
        </p>
        <Link
          href="/app/discover"
          className="mt-4 inline-block font-medium text-clay underline underline-offset-4"
        >
          Go to Discover
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 py-3">
      {fresh.length && !showHidden ? (
        <section aria-labelledby="new-matches" className="flex flex-col gap-2">
          <h2 id="new-matches" className="px-4 text-sm font-semibold">
            New matches{" "}
            <span className="font-normal text-mocha">{fresh.length}</span>
          </h2>
          <ul className="flex gap-3 overflow-x-auto px-4 pb-1">
            {fresh.map((c) => (
              <li key={c.matchId}>
                <Link
                  href={`/app/matches/${c.matchId}`}
                  className={cn(
                    "flex w-[4.5rem] flex-col items-center gap-1.5 rounded-2xl p-1 text-center hover:bg-linen",
                    activeId === c.matchId && "bg-linen",
                  )}
                >
                  <span className="block rounded-full p-0.5 ring-2 ring-clay">
                    <Avatar c={c} size="lg" />
                  </span>
                  <span className="w-full truncate text-xs font-medium">
                    {c.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-col gap-2 px-4">
        <label className="relative">
          <span className="sr-only">Search conversations</span>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-mocha"
            aria-hidden
          />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name"
            className="min-h-10 w-full rounded-full bg-linen pl-10 pr-4 text-[15px] ring-1 ring-oat outline-none focus:bg-cream focus:ring-2 focus:ring-clay"
          />
        </label>
        <div
          className="flex gap-2"
          role="group"
          aria-label="Filter conversations"
        >
          {(
            [
              ["all", "All"],
              ["your_turn", `Your turn${yourTurn ? ` · ${yourTurn}` : ""}`],
              ["unread", "Unread"],
            ] as [Filter, string][]
          ).map(([f, label]) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-sm ring-1",
                filter === f
                  ? "bg-cocoa text-cream ring-cocoa"
                  : "bg-cream text-cocoa ring-oat hover:bg-linen",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section aria-label={showHidden ? "Hidden chats" : "Conversations"}>
        {shown.length ? (
          <ul className="flex flex-col">
            {shown.map((c) => {
              const unread = c.unread > 0;
              const turn = !c.lastMine;
              return (
                <li key={c.matchId}>
                  <Link
                    href={`/app/matches/${c.matchId}`}
                    aria-current={activeId === c.matchId ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 px-4 py-2.5 hover:bg-linen",
                      activeId === c.matchId && "bg-linen",
                    )}
                  >
                    <Avatar c={c} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span
                          className={cn(
                            "flex min-w-0 items-center gap-1.5 truncate",
                            unread ? "font-semibold" : "font-medium",
                          )}
                        >
                          {c.name}
                          {c.muted ? (
                            <BellOff
                              className="size-3.5 shrink-0 text-mocha"
                              aria-label="Muted"
                            />
                          ) : null}
                        </span>
                        <span className="shrink-0 text-xs text-mocha">
                          {listTimeLabel(
                            c.lastMessageAt ?? c.matchedAt,
                            nowIso,
                            timeZone,
                          )}
                        </span>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-sm",
                            unread ? "font-medium text-cocoa" : "text-mocha",
                          )}
                        >
                          {c.lastMine ? "You: " : ""}
                          {c.preview}
                        </span>
                        {unread ? (
                          <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-clay px-1.5 text-xs font-semibold text-white">
                            <span className="sr-only">Unread messages: </span>
                            {c.unread > 9 ? "9+" : c.unread}
                          </span>
                        ) : turn ? (
                          <span className="shrink-0 rounded-full bg-blush-soft px-2 py-0.5 text-[11px] font-semibold text-clay ring-1 ring-blush">
                            Your turn
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-mocha">
            {showHidden
              ? "No hidden chats."
              : chats.length
                ? "Nothing matches that."
                : "No conversations yet. Say hello to a new match above!"}
          </p>
        )}
      </section>

      {hidden.length ? (
        <button
          type="button"
          onClick={() => setShowHidden((v) => !v)}
          className="mx-4 flex items-center justify-center gap-1.5 rounded-full py-2 text-sm text-mocha hover:bg-linen"
          aria-expanded={showHidden}
        >
          {showHidden
            ? "Back to conversations"
            : `Hidden chats (${hidden.length})`}
          <ChevronDown
            className={cn("size-4 transition", showHidden && "rotate-180")}
            aria-hidden
          />
        </button>
      ) : null}
    </div>
  );
}
