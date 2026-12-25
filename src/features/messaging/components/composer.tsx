"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ImageIcon,
  Lock,
  Mic,
  Plus,
  SendHorizontal,
  Smile,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { prepareImageForUpload } from "@/features/photos/client-resize";
import { cn } from "@/lib/utils";
import { MAX_MESSAGE_LENGTH } from "../copy";
import { scanMessage } from "../safety-scan";
import type { GifMedia } from "../types";
import { formatDuration } from "./message-parts";

const MAX_VOICE_MS = 60_000;

export type ComposerProps = {
  matchId: string;
  otherName: string;
  disabled: boolean;
  photosUnlocked: boolean;
  photosRemaining: { mine: number; theirs: number };
  gifsEnabled: boolean;
  replyTo: { name: string; snippet: string } | null;
  onCancelReply: () => void;
  onSendText: (body: string) => void;
  onSendGif: (gif: GifMedia) => void;
  onSendVoice: (
    blob: Blob,
    meta: { duration_ms: number; waveform: number[] },
  ) => void;
  onSendPhoto: (blob: Blob, localUrl: string) => void;
  onTyping: () => void;
  /** Text to drop into the box (e.g. a chosen opener). */
  insert: { text: string; nonce: number } | null;
};

function draftKey(matchId: string) {
  return `cubdles:draft:${matchId}`;
}

export function Composer(p: ComposerProps) {
  const [draft, setDraft] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useVoiceRecorder();

  // Drafts survive leaving the chat (this device only). Read after mount so server and browser agree.
  useEffect(() => {
    let saved = "";
    try {
      saved = localStorage.getItem(draftKey(p.matchId)) ?? "";
    } catch {
      /* storage unavailable */
    }
    if (!saved) return;
    let alive = true;
    void Promise.resolve().then(() => alive && setDraft((d) => d || saved));
    return () => {
      alive = false;
    };
  }, [p.matchId]);
  useEffect(() => {
    try {
      if (draft) localStorage.setItem(draftKey(p.matchId), draft);
      else localStorage.removeItem(draftKey(p.matchId));
    } catch {
      /* storage unavailable */
    }
  }, [draft, p.matchId]);
  // A chosen opener replaces the draft (derived from the prop, no effect needed).
  const [lastInsert, setLastInsert] = useState<number | null>(null);
  if (p.insert && p.insert.nonce !== lastInsert) {
    setLastInsert(p.insert.nonce);
    setDraft(p.insert.text);
  }
  useEffect(() => {
    if (p.insert) box.current?.focus();
  }, [p.insert]);
  useEffect(() => {
    if (p.replyTo) box.current?.focus();
  }, [p.replyTo]);

  function trySend(force = false) {
    const body = draft.trim();
    if (!body || p.disabled) return;
    if (body.length > MAX_MESSAGE_LENGTH) {
      setNotice(
        `Messages can be up to ${MAX_MESSAGE_LENGTH.toLocaleString("en")} characters.`,
      );
      return;
    }
    // "Are you sure?": a gentle pause before sending something that may hurt.
    if (!force && scanMessage(body).harmful) {
      setConfirm(body);
      return;
    }
    setConfirm(null);
    setNotice(null);
    setDraft("");
    p.onSendText(body);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      trySend();
    }
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setAttachOpen(false);
    if (!file.type.startsWith("image/"))
      return setNotice("Choose a photo (JPEG, PNG or WebP).");
    try {
      const blob = await prepareImageForUpload(file, 1600, 0.86);
      if (blob.size > 3.8 * 1024 * 1024)
        return setNotice("That photo is too large. Try another.");
      p.onSendPhoto(blob, URL.createObjectURL(blob));
    } catch {
      setNotice("We couldn't read that photo. Try another.");
    }
  }

  async function startVoice() {
    setNotice(null);
    const err = await recorder.start();
    if (err) setNotice(err);
  }

  async function sendVoice() {
    const r = await recorder.stop();
    if (!r) return;
    if (r.duration_ms < 800)
      return setNotice("Hold on a little longer to record a voice note.");
    p.onSendVoice(r.blob, {
      duration_ms: Math.min(r.duration_ms, MAX_VOICE_MS),
      waveform: r.waveform,
    });
  }

  const remaining = MAX_MESSAGE_LENGTH - draft.length;
  const lockedHint = `Photos unlock once you've both sent 3 messages (you: ${Math.max(0, 3 - p.photosRemaining.mine)} more, ${p.otherName}: ${Math.max(0, 3 - p.photosRemaining.theirs)} more).`;

  if (p.disabled) {
    return (
      <p className="rounded-2xl bg-linen px-4 py-3 text-center text-sm text-mocha">
        This conversation has ended.
      </p>
    );
  }

  return (
    <div className="border-t border-oat bg-cream pt-2">
      {!p.replyTo && !notice ? (
        <p className="mb-1.5 px-1 text-xs text-mocha">
          Never send money or bank details to someone you haven&rsquo;t met.
        </p>
      ) : null}
      {p.replyTo ? (
        <div className="mb-2 flex items-center gap-3 rounded-2xl bg-linen px-3 py-2 text-sm ring-1 ring-oat">
          <div className="min-w-0 flex-1 border-l-4 border-clay pl-2">
            <p className="text-xs font-semibold">
              Replying to {p.replyTo.name}
            </p>
            <p className="truncate text-mocha">{p.replyTo.snippet}</p>
          </div>
          <button
            type="button"
            onClick={p.onCancelReply}
            className="rounded-full p-1.5 hover:bg-oat"
            aria-label="Cancel reply"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="mb-2 rounded-2xl bg-blush-soft px-4 py-2 text-sm ring-1 ring-blush"
        >
          {notice}
        </p>
      ) : null}

      {recorder.recording ? (
        <div className="flex items-center gap-3 rounded-3xl bg-linen px-3 py-2 ring-1 ring-oat">
          <button
            type="button"
            onClick={recorder.cancel}
            className="rounded-full p-2 text-mocha hover:bg-oat"
            aria-label="Discard recording"
          >
            <Trash2 className="size-5" aria-hidden />
          </button>
          <span
            className="size-2.5 animate-pulse rounded-full bg-alert"
            aria-hidden
          />
          <span className="w-11 text-sm tabular-nums" aria-live="off">
            {formatDuration(recorder.elapsed)}
          </span>
          <div
            className="flex h-7 flex-1 items-center gap-[2px] overflow-hidden"
            aria-hidden
          >
            {recorder.levels.slice(-48).map((v, i) => (
              <span
                key={i}
                className="w-[3px] shrink-0 rounded-full bg-clay"
                style={{ height: `${Math.max(10, v * 100)}%` }}
              />
            ))}
          </div>
          <span className="sr-only" role="status">
            Recording voice note
          </span>
          <Button
            onClick={sendVoice}
            aria-label="Send voice note"
            className="size-11 shrink-0 rounded-full p-0"
          >
            <SendHorizontal className="size-5" aria-hidden />
          </Button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            trySend();
          }}
          className="flex items-end gap-1.5"
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setAttachOpen((v) => !v)}
              aria-expanded={attachOpen}
              aria-label="Add a photo or GIF"
              className="grid size-11 place-items-center rounded-full text-mocha hover:bg-linen"
            >
              <Plus
                className={cn("size-5 transition", attachOpen && "rotate-45")}
                aria-hidden
              />
            </button>
            {attachOpen ? (
              <div className="absolute bottom-12 left-0 z-20 w-64 rounded-2xl bg-cream p-1.5 shadow-[var(--shadow-float)] ring-1 ring-oat">
                <button
                  type="button"
                  disabled={!p.photosUnlocked}
                  onClick={() => fileInput.current?.click()}
                  className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-linen disabled:cursor-not-allowed disabled:hover:bg-transparent"
                >
                  {p.photosUnlocked ? (
                    <ImageIcon
                      className="mt-0.5 size-5 text-clay"
                      aria-hidden
                    />
                  ) : (
                    <Lock className="mt-0.5 size-5 text-mocha" aria-hidden />
                  )}
                  <span>
                    <span className="block text-[15px]">Photo</span>
                    <span className="block text-xs text-mocha">
                      {p.photosUnlocked
                        ? `${p.otherName} sees it blurred until they tap.`
                        : lockedHint}
                    </span>
                  </span>
                </button>
                {p.gifsEnabled ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAttachOpen(false);
                      setGifOpen(true);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-linen"
                  >
                    <Smile className="size-5 text-clay" aria-hidden />
                    <span className="text-[15px]">GIF</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                void pickPhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <label htmlFor="message" className="sr-only">
            Message {p.otherName}
          </label>
          <textarea
            id="message"
            ref={box}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (e.target.value) p.onTyping();
            }}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={`Message ${p.otherName}`}
            className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none rounded-3xl bg-linen/70 px-4 py-2.5 text-[15px] ring-1 ring-oat outline-none focus:bg-cream focus:ring-2 focus:ring-clay"
          />
          {draft.trim() ? (
            <Button
              type="submit"
              aria-label="Send"
              className="size-11 shrink-0 rounded-full p-0"
            >
              <SendHorizontal className="size-5" aria-hidden />
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={startVoice}
              aria-label="Record a voice note"
              className="size-11 shrink-0 rounded-full p-0"
            >
              <Mic className="size-5" aria-hidden />
            </Button>
          )}
        </form>
      )}
      {remaining < 200 ? (
        <p className="mt-1 text-right text-xs text-mocha" aria-live="polite">
          {remaining} characters left
        </p>
      ) : null}

      <Sheet
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title="Are you sure?"
        description="This message might come across as hurtful. Cubdles is a kind place, and people can report messages that make them uncomfortable."
      >
        <blockquote className="rounded-2xl bg-linen px-4 py-3 text-[15px] ring-1 ring-oat">
          {confirm}
        </blockquote>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => trySend(true)}>
            Send anyway
          </Button>
          <Button
            onClick={() => {
              setConfirm(null);
              box.current?.focus();
            }}
          >
            Edit message
          </Button>
        </div>
      </Sheet>

      {p.gifsEnabled ? (
        <GifPicker
          open={gifOpen}
          onClose={() => setGifOpen(false)}
          onPick={(g) => {
            setGifOpen(false);
            p.onSendGif(g);
          }}
        />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Voice recording
// ---------------------------------------------------------------------------
function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const t of [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ]) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return undefined;
}

/** Downsample loudness readings to `n` bars scaled 0–1. */
export function toWaveform(levels: number[], n = 48): number[] {
  if (!levels.length) return [];
  const out: number[] = [];
  const step = levels.length / n;
  for (let i = 0; i < n; i++) {
    const slice = levels.slice(
      Math.floor(i * step),
      Math.max(Math.floor((i + 1) * step), Math.floor(i * step) + 1),
    );
    out.push(slice.length ? Math.max(...slice) : 0);
  }
  const max = Math.max(...out, 0.01);
  return out.map((v) => Math.round((v / max) * 100) / 100);
}

function useVoiceRecorder() {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const rec = useRef<{
    mr: MediaRecorder;
    stream: MediaStream;
    ctx: AudioContext;
    chunks: Blob[];
    started: number;
    timer: ReturnType<typeof setInterval>;
    levels: number[];
    resolve?: (b: Blob) => void;
  } | null>(null);

  function cleanup() {
    const r = rec.current;
    if (!r) return;
    clearInterval(r.timer);
    r.stream.getTracks().forEach((t) => t.stop());
    void r.ctx.close().catch(() => {});
    rec.current = null;
    setRecording(false);
  }

  useEffect(() => cleanup, []);

  async function start(): Promise<string | null> {
    if (rec.current) return null;
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    )
      return "Voice notes aren't supported in this browser.";
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      return "Allow microphone access to record a voice note.";
    }
    const mime = pickMime();
    const mr = new MediaRecorder(
      stream,
      mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined,
    );
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    const state = {
      mr,
      stream,
      ctx,
      chunks: [] as Blob[],
      started: Date.now(),
      levels: [] as number[],
      timer: 0 as unknown as ReturnType<typeof setInterval>,
    };
    state.timer = setInterval(() => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const level = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      state.levels.push(level);
      setLevels([...state.levels]);
      const ms = Date.now() - state.started;
      setElapsed(ms);
      if (ms >= MAX_VOICE_MS) mr.stop();
    }, 100);
    mr.ondataavailable = (e) => e.data.size && state.chunks.push(e.data);
    mr.onstop = () => {
      const r = rec.current;
      r?.resolve?.(
        new Blob(state.chunks, { type: mr.mimeType || "audio/webm" }),
      );
    };
    rec.current = state;
    mr.start(250);
    setLevels([]);
    setElapsed(0);
    setRecording(true);
    return null;
  }

  async function stop(): Promise<{
    blob: Blob;
    duration_ms: number;
    waveform: number[];
  } | null> {
    const r = rec.current;
    if (!r) return null;
    const duration_ms = Date.now() - r.started;
    const waveform = toWaveform(r.levels);
    const blob = await new Promise<Blob>((resolve) => {
      r.resolve = resolve;
      if (r.mr.state !== "inactive") r.mr.stop();
      else resolve(new Blob(r.chunks, { type: r.mr.mimeType || "audio/webm" }));
    });
    cleanup();
    return { blob, duration_ms, waveform };
  }

  function cancel() {
    const r = rec.current;
    if (r && r.mr.state !== "inactive") {
      r.mr.onstop = null;
      r.mr.stop();
    }
    cleanup();
  }

  return { recording, elapsed, levels, start, stop, cancel };
}

// ---------------------------------------------------------------------------
// GIF picker (GIPHY, via our server so the key stays private)
// ---------------------------------------------------------------------------
type GifItem = {
  id: string;
  url: string;
  width: number;
  height: number;
  title: string;
};

function GifPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (g: GifMedia) => void;
}) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<GifItem[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(
      () => {
        setState("loading");
        fetch(`/api/gifs?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
          .then(
            (r) => r.json() as Promise<{ items?: GifItem[]; error?: string }>,
          )
          .then((b) => {
            setItems(b.items ?? []);
            setState(b.error ? "error" : "idle");
          })
          .catch((e) => {
            if ((e as Error).name !== "AbortError") setState("error");
          });
      },
      q ? 300 : 0,
    );
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  return (
    <Sheet open={open} onClose={onClose} title="Send a GIF" wide>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search GIFs (try “hug” or “cozy”)"
        aria-label="Search GIFs"
        className="min-h-11 rounded-full bg-linen px-4 text-[15px] ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
      />
      <div
        className="grid max-h-[50dvh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3"
        aria-busy={state === "loading"}
      >
        {items.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() =>
              onPick({
                url: g.url,
                width: g.width,
                height: g.height,
                title: g.title,
              })
            }
            className="overflow-hidden rounded-xl bg-oat focus-visible:ring-2 focus-visible:ring-clay"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={g.url}
              alt={g.title || "GIF"}
              loading="lazy"
              width={g.width}
              height={g.height}
              className="h-auto w-full"
            />
          </button>
        ))}
        {state === "idle" && !items.length ? (
          <p className="col-span-full py-6 text-center text-sm text-mocha">
            No GIFs found.
          </p>
        ) : null}
        {state === "error" ? (
          <p className="col-span-full py-6 text-center text-sm text-mocha">
            GIFs aren&rsquo;t available right now.
          </p>
        ) : null}
      </div>
      <p className="text-right text-xs text-mocha">Powered by GIPHY</p>
    </Sheet>
  );
}
