"use client";

import { useEffect, useRef, useState } from "react";
import { EyeOff, ImageIcon, Mic, Pause, Play, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { mediaUrlAction } from "../actions";
import type {
  ChatMessage,
  GifMedia,
  PhotoMedia,
  Reaction,
  VoiceMedia,
} from "../types";

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Signed link for an attachment; live updates arrive without one, so fetch it once. */
export function useMediaUrl(m: ChatMessage): string | null {
  const known = m.local_url ?? m.media_url ?? null;
  const path = m.media_path;
  const [fetched, setFetched] = useState<{
    path: string;
    url: string | null;
  } | null>(null);
  useEffect(() => {
    if (known || !path || m.status !== "sent") return;
    let alive = true;
    void mediaUrlAction(path).then((url) => {
      if (alive) setFetched({ path, url });
    });
    return () => {
      alive = false;
    };
  }, [known, path, m.status]);
  return known ?? (fetched && fetched.path === path ? fetched.url : null);
}

/** Text preview of any message, for quotes, notifications and the list. */
export function messageSnippet(
  m: Pick<ChatMessage, "kind" | "body" | "unsent_at">,
): string {
  if (m.unsent_at) return "Message unsent";
  if (m.kind === "voice") return "Voice note";
  if (m.kind === "photo") return m.body ? `Photo: ${m.body}` : "Photo";
  if (m.kind === "gif") return "GIF";
  return m.body;
}

export function VoicePlayer({ m, mine }: { m: ChatMessage; mine: boolean }) {
  const url = useMediaUrl(m);
  const media = (m.media ?? { duration_ms: 0, waveform: [] }) as VoiceMedia;
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const bars = media.waveform?.length
    ? media.waveform
    : Array.from({ length: 32 }, () => 0.3);
  const total = media.duration_ms || 0;

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  }

  return (
    <div className="flex w-60 max-w-full items-center gap-3 py-0.5 sm:w-72">
      <button
        type="button"
        onClick={toggle}
        disabled={!url}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-full disabled:opacity-50",
          mine ? "bg-cream/20 text-cream" : "bg-clay text-cream",
        )}
      >
        {playing ? (
          <Pause className="size-4" aria-hidden />
        ) : (
          <Play className="size-4 translate-x-px" aria-hidden />
        )}
      </button>
      <div
        className="flex h-8 min-w-0 flex-1 items-center gap-[2px] overflow-hidden"
        aria-hidden
      >
        {bars.map((v, i) => (
          <span
            key={i}
            className={cn(
              "min-w-px flex-1 rounded-full transition-colors",
              i / bars.length < progress
                ? mine
                  ? "bg-cream"
                  : "bg-clay"
                : mine
                  ? "bg-cream/40"
                  : "bg-cocoa/25",
            )}
            style={{ height: `${Math.max(12, Math.round(v * 100))}%` }}
          />
        ))}
      </div>
      <span
        className={cn(
          "w-9 text-right text-xs tabular-nums",
          mine ? "text-cream/90" : "text-mocha",
        )}
      >
        {formatDuration(
          playing || progress > 0 ? total * (1 - progress) : total,
        )}
      </span>
      {url ? (
        <audio
          ref={audio}
          src={url}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
          }}
          onTimeUpdate={(e) => {
            const a = e.currentTarget;
            const d =
              Number.isFinite(a.duration) && a.duration > 0
                ? a.duration
                : total / 1000;
            if (d) setProgress(Math.min(1, a.currentTime / d));
          }}
        />
      ) : null}
      <span className="sr-only">Voice note, {formatDuration(total)}</span>
    </div>
  );
}

/**
 * Photos are always blurred for the person receiving them until they choose to look (Bumble's
 * Private Detector idea, without guessing): nobody sees an image they didn't ask to see.
 */
export function PhotoBubble({
  m,
  mine,
  revealed,
  onReveal,
  onOpen,
}: {
  m: ChatMessage;
  mine: boolean;
  revealed: boolean;
  onReveal: () => void;
  onOpen: (url: string) => void;
}) {
  const url = useMediaUrl(m);
  const media = (m.media ?? {}) as PhotoMedia;
  const ratio =
    media.width && media.height ? media.width / media.height : 4 / 3;
  const show = mine || revealed;
  return (
    <div className="flex flex-col gap-2">
      <div
        className="relative w-60 max-w-full overflow-hidden rounded-2xl bg-oat sm:w-72"
        style={{ aspectRatio: String(Math.min(Math.max(ratio, 0.6), 1.8)) }}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={m.body ? `Photo: ${m.body}` : "Photo"}
            className={cn(
              "size-full object-cover transition",
              !show && "scale-110 blur-2xl",
            )}
            onClick={() => show && onOpen(url)}
          />
        ) : (
          <span className="grid size-full place-items-center text-mocha">
            <ImageIcon className="size-6" aria-hidden />
          </span>
        )}
        {!show ? (
          <button
            type="button"
            onClick={onReveal}
            className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-cocoa/30 px-4 text-center text-cream"
          >
            <EyeOff className="size-6" aria-hidden />
            <span className="text-sm font-semibold">Tap to view photo</span>
            <span className="text-xs text-cream/90">
              We blur every photo so you choose what you see.
            </span>
          </button>
        ) : null}
      </div>
      {m.body ? <p className="px-1 text-[15px]">{m.body}</p> : null}
    </div>
  );
}

export function GifBubble({ m }: { m: ChatMessage }) {
  const g = (m.media ?? {}) as GifMedia;
  if (!g.url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={g.url}
      alt={g.title ? `GIF: ${g.title}` : "GIF"}
      width={g.width}
      height={g.height}
      loading="lazy"
      className="h-auto w-56 max-w-full rounded-2xl"
    />
  );
}

export function ReplyQuote({
  name,
  snippet,
  mine,
  onClick,
}: {
  name: string;
  snippet: string;
  mine: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "mb-1.5 block w-full max-w-full rounded-xl border-l-4 px-3 py-1.5 text-left text-sm",
        mine
          ? "border-cream/70 bg-cream/15 text-cream"
          : "border-clay bg-cream text-cocoa",
      )}
    >
      <span className="block text-xs font-semibold">{name}</span>
      <span className="line-clamp-2 opacity-90">{snippet}</span>
    </button>
  );
}

export function ReactionRow({
  reactions,
  meId,
  mine,
  onToggle,
}: {
  reactions: Reaction[];
  meId: string;
  mine: boolean;
  onToggle: (emoji: string) => void;
}) {
  if (!reactions.length) return null;
  const grouped = new Map<string, { count: number; byMe: boolean }>();
  for (const r of reactions) {
    const g = grouped.get(r.emoji) ?? { count: 0, byMe: false };
    g.count += 1;
    if (r.profile_id === meId) g.byMe = true;
    grouped.set(r.emoji, g);
  }
  return (
    <div
      className={cn(
        "-mt-2 flex gap-1 px-2",
        mine ? "justify-end" : "justify-start",
      )}
    >
      {[...grouped].map(([emoji, g]) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onToggle(emoji)}
          aria-pressed={g.byMe}
          aria-label={`${emoji} ${g.count}${g.byMe ? ", including you" : ""}`}
          className={cn(
            "relative z-10 rounded-full bg-cream px-1.5 py-0.5 text-sm shadow-sm ring-1",
            g.byMe ? "ring-clay" : "ring-oat",
          )}
        >
          {emoji}
          {g.count > 1 ? (
            <span className="ml-0.5 text-xs text-mocha">{g.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function SafetyNote({
  tone,
  children,
  actions,
}: {
  tone: "warning" | "info";
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div
      role="note"
      className={cn(
        "mb-2 mt-1 flex max-w-[85%] gap-2 rounded-2xl px-3 py-2 text-sm ring-1",
        tone === "warning" ? "bg-blush-soft ring-blush" : "bg-linen ring-oat",
      )}
    >
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-clay" aria-hidden />
      <div className="flex flex-col gap-1.5">
        <p>{children}</p>
        {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
      </div>
    </div>
  );
}

export function VoiceIcon() {
  return <Mic className="size-4" aria-hidden />;
}
