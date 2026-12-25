"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  BadgeCheck,
  BellOff,
  CalendarHeart,
  ChevronDown,
  Copy,
  EyeOff,
  Flag,
  HeartHandshake,
  MoreHorizontal,
  Reply,
  ShieldCheck,
  Smile,
  Undo2,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConsentChip } from "@/components/ui/consent-chip";
import { Menu, Sheet } from "@/components/ui/sheet";
import { ReportButton } from "@/features/safety/components/report-dialog";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  chatStateAction,
  comfortAction,
  datePlanAction,
  loadEarlierAction,
  loadNewerAction,
  markReadAction,
  messageAction,
  reactAction,
  reactionsForMessageAction,
  sendMediaAction,
  sendMessageAction,
  setConversationSettingsAction,
  unsendAction,
} from "../actions";
import {
  groupByDay,
  mergeMessages,
  normalizeTimestamp,
  timeLabel,
} from "../copy";
import { contactAlertText, scanMessage } from "../safety-scan";
import {
  REACTIONS,
  type ChatMessage,
  type ChatState,
  type ComfortState,
  type DateFeedback,
  type DatePlan,
  type GifMedia,
  type Message,
  type Reaction,
} from "../types";
import { usePresence, type ChatSignal } from "../use-presence";
import { ComfortCheckSheet } from "./comfort-check";
import { comfortLabel } from "../comfort";
import { Composer } from "./composer";
import { DatePlanBanner, PlanDateSheet } from "./date-plan";
import {
  GifBubble,
  messageSnippet,
  PhotoBubble,
  ReactionRow,
  ReplyQuote,
  SafetyNote,
  VoicePlayer,
} from "./message-parts";
import { SafetySheet } from "./safety-sheet";

export type ChatProps = {
  matchId: string;
  meId: string;
  other: {
    id: string;
    name: string;
    photoUrl: string | null;
    age: number | null;
    verified: boolean;
  };
  initialMessages: Message[];
  initialHasMore: boolean;
  initialSeenAt: string | null;
  initialLastReadAt?: string | null;
  initialReactions?: Reaction[];
  initialState?: ChatState | null;
  initialPlan?: DatePlan | null;
  initialComfort?: ComfortState | null;
  initialPlanFeedback?: DateFeedback | null;
  openers?: string[];
  gifsEnabled?: boolean;
  timeZone: string;
  nowIso: string;
  /** Turn off live updates (used by the development preview). */
  live?: boolean;
  /** Whether I share my online status (privacy setting). */
  shareOnline?: boolean;
};

const POLL_MS = 15_000;
const UNSEND_WINDOW_MS = 15 * 60_000;
const FOREVER = "2100-01-01T00:00:00.000Z";

/** One conversation: live delivery, rich messages, reactions, replies, dates, safety. */
export function Chat({
  matchId,
  meId,
  other,
  initialMessages,
  initialHasMore,
  initialSeenAt,
  initialLastReadAt = null,
  initialReactions = [],
  initialState = null,
  initialPlan = null,
  initialComfort = null,
  initialPlanFeedback = null,
  openers = [],
  gifsEnabled = false,
  timeZone,
  nowIso,
  live = true,
  shareOnline = true,
}: ChatProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    initialMessages.map((m) => ({ ...m, status: "sent" })),
  );
  const [reactions, setReactions] = useState<Reaction[]>(initialReactions);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [seenAt, setSeenAt] = useState<string | null>(initialSeenAt);
  const [chatState, setChatState] = useState<ChatState | null>(initialState);
  const [plan, setPlan] = useState<DatePlan | null>(initialPlan);
  const [comfort, setComfort] = useState<ComfortState | null>(initialComfort);
  const [planOpen, setPlanOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "safety" | "plan" | "comfort">(
    null,
  );
  const [report, setReport] = useState<{ messageId?: string } | null>(null);
  const [insert, setInsert] = useState<{ text: string; nonce: number } | null>(
    null,
  );
  const [showJump, setShowJump] = useState(false);
  const [mutedUntil, setMutedUntil] = useState<string | null>(
    initialState?.muted_until ?? null,
  );
  const [unreadFrom] = useState<string | null>(initialLastReadAt);

  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const preserveFrom = useRef<number | null>(null);
  const pendingMedia = useRef(new Map<string, FormData>());
  const latestRef = useRef<string | null>(
    initialMessages.at(-1)?.created_at ?? null,
  );
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);

  const confirmed = useMemo(
    () => messages.filter((m) => m.status === "sent"),
    [messages],
  );
  const byId = useMemo(
    () => new Map(messages.map((m) => [m.id, m])),
    [messages],
  );
  const latestConfirmed = confirmed.at(-1)?.created_at ?? null;
  useEffect(() => {
    latestRef.current = latestConfirmed;
  }, [latestConfirmed]);

  const photosUnlocked = Boolean(chatState?.photos_unlocked);
  const unlockedRef = useRef(photosUnlocked);
  useEffect(() => {
    unlockedRef.current = photosUnlocked;
  }, [photosUnlocked]);

  const refreshState = useCallback(async () => {
    const s = await chatStateAction(matchId);
    if (s) setChatState(s);
  }, [matchId]);

  const onSignal = useCallback(
    (sig: ChatSignal) => {
      if (sig.kind === "reaction")
        void reactionsForMessageAction(matchId, sig.messageId).then((rs) =>
          setReactions((cur) => [
            ...cur.filter((r) => r.message_id !== sig.messageId),
            ...rs,
          ]),
        );
      if (sig.kind === "plan") void datePlanAction(matchId).then(setPlan);
      if (sig.kind === "comfort")
        void comfortAction(matchId).then((c) => c && setComfort(c));
    },
    [matchId],
  );

  const { otherOnline, otherTyping, notifyTyping, notifyStopped, signal } =
    usePresence({
      matchId,
      meId,
      otherId: other.id,
      shareOnline,
      enabled: live,
      onSignal,
    });

  // ---------- scrolling ----------
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (preserveFrom.current !== null) {
      el.scrollTop = el.scrollHeight - preserveFrom.current;
      preserveFrom.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, plan]);

  function onScroll() {
    const el = listRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    stickToBottom.current = atBottom;
    if (atBottom) setShowJump(false);
  }

  function jumpToLatest() {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    stickToBottom.current = true;
    setShowJump(false);
  }

  function scrollToMessage(id: string) {
    const el = document.getElementById(`msg-${id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.add("ring-2", "ring-clay");
    setTimeout(() => el?.classList.remove("ring-2", "ring-clay"), 1200);
  }

  // ---------- receiving ----------
  const receive = useCallback(
    (incoming: Message[]) => {
      if (!incoming.length) return;
      setMessages((cur) =>
        mergeMessages(
          cur,
          incoming.map((m) => {
            const prev = cur.find(
              (x) => x.id === m.id || x.client_id === m.client_id,
            );
            return {
              ...m,
              created_at: normalizeTimestamp(m.created_at),
              unsent_at: m.unsent_at ? normalizeTimestamp(m.unsent_at) : null,
              // Keep a signed link (or local preview) we already have.
              media_url:
                m.media_url ??
                (m.media_path === prev?.media_path ? prev?.media_url : null),
              local_url: prev?.local_url ?? null,
              status: "sent" as const,
            };
          }),
        ),
      );
      const fromThem = incoming.some((m) => m.sender_id !== meId);
      // Recheck the photo unlock as the conversation grows.
      if (!unlockedRef.current && live) void refreshState();
      if (fromThem && !stickToBottom.current) setShowJump(true);
      if (fromThem && document.visibilityState === "visible")
        void markReadAction(matchId);
    },
    [matchId, meId, live, refreshState],
  );

  // A clock for time-based UI (unsend window, mute), ticking twice a minute.
  const [nowMs, setNowMs] = useState(() => Date.parse(nowIso));
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const catchUp = useCallback(async () => {
    const after = latestRef.current;
    if (!after) return router.refresh();
    const r = await loadNewerAction(matchId, after);
    receive(r.messages);
    if (r.seenAt) setSeenAt(normalizeTimestamp(r.seenAt));
  }, [matchId, receive, router]);

  useEffect(() => {
    if (!live || !isSupabaseConfigured()) return;
    const supabase = createClient();
    let poll: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    const channel = supabase.channel(`chat:${matchId}`);

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session)
        await supabase.realtime.setAuth(data.session.access_token);
      channel
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `match_id=eq.${matchId}`,
          },
          (payload) => receive([payload.new as Message]),
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "messages",
            filter: `match_id=eq.${matchId}`,
          },
          (payload) => {
            const m = payload.new as Message;
            receive([m]);
            if (m.unsent_at)
              setReactions((cur) => cur.filter((r) => r.message_id !== m.id));
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "date_plans",
            filter: `match_id=eq.${matchId}`,
          },
          () => void datePlanAction(matchId).then(setPlan),
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "match_reads",
            filter: `match_id=eq.${matchId}`,
          },
          (payload) => {
            const row = payload.new as {
              profile_id?: string;
              last_read_at?: string;
            };
            if (row.profile_id === other.id && row.last_read_at)
              setSeenAt(normalizeTimestamp(row.last_read_at));
          },
        )
        .subscribe((status) => {
          // If live updates can't connect, fall back to checking every few seconds.
          if (status === "SUBSCRIBED") {
            if (poll) clearInterval(poll);
            poll = null;
            void catchUp();
          } else if (
            (status === "CHANNEL_ERROR" ||
              status === "TIMED_OUT" ||
              status === "CLOSED") &&
            !poll &&
            !cancelled
          ) {
            poll = setInterval(() => void catchUp(), POLL_MS);
          }
        });
    })();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void catchUp();
        void markReadAction(matchId);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      if (poll) clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [live, matchId, other.id, receive, catchUp]);

  // ---------- sending ----------
  function pendingBase(
    clientId: string,
  ): Omit<ChatMessage, "kind" | "body" | "media" | "media_path"> {
    return {
      id: `local-${clientId}`,
      match_id: matchId,
      sender_id: meId,
      client_id: clientId,
      reply_to_id: replyToId,
      unsent_at: null,
      // Sorts after everything confirmed until the server assigns the real time.
      created_at: new Date(
        Math.max(Date.now(), Date.parse(latestRef.current ?? nowIso) + 1),
      ).toISOString(),
      status: "sending",
    };
  }

  function settle(
    clientId: string,
    r: Awaited<ReturnType<typeof sendMessageAction>>,
  ) {
    if (r.ok) {
      pendingMedia.current.delete(clientId);
      setMessages((cur) => {
        const prev = cur.find((m) => m.client_id === clientId);
        return mergeMessages(cur, [
          {
            ...r.message,
            created_at: normalizeTimestamp(r.message.created_at),
            local_url: prev?.local_url ?? null,
            status: "sent",
          },
        ]);
      });
      setError(null);
      if (!unlockedRef.current) void refreshState();
    } else {
      setMessages((cur) =>
        cur.map((m) =>
          m.client_id === clientId ? { ...m, status: "failed" } : m,
        ),
      );
      setError(r.message);
      if (
        r.code === "conversation_closed" ||
        r.code === "recipient_unavailable"
      )
        setClosed(true);
      if (r.code === "photos_locked") void refreshState();
    }
  }

  function queue(
    msg: ChatMessage,
    run: () => Promise<Awaited<ReturnType<typeof sendMessageAction>>>,
  ) {
    stickToBottom.current = true;
    notifyStopped();
    setReplyToId(null);
    setMessages((cur) => [...cur, msg]);
    void run().then((r) => settle(msg.client_id, r));
  }

  function sendText(body: string) {
    const clientId = crypto.randomUUID();
    const replyTo = replyToId;
    queue(
      {
        ...pendingBase(clientId),
        kind: "text",
        body,
        media: null,
        media_path: null,
      },
      () => sendMessageAction(matchId, body, clientId, { replyTo }),
    );
  }

  function sendGif(gif: GifMedia) {
    const clientId = crypto.randomUUID();
    const replyTo = replyToId;
    queue(
      {
        ...pendingBase(clientId),
        kind: "gif",
        body: "",
        media: gif,
        media_path: null,
      },
      () => sendMessageAction(matchId, "", clientId, { replyTo, gif }),
    );
  }

  function sendFile(
    kind: "voice" | "photo",
    blob: Blob,
    extra: { meta?: object; localUrl: string },
  ) {
    const clientId = crypto.randomUUID();
    const fd = new FormData();
    fd.set("matchId", matchId);
    fd.set("clientId", clientId);
    fd.set("kind", kind);
    if (replyToId) fd.set("replyTo", replyToId);
    if (extra.meta) fd.set("meta", JSON.stringify(extra.meta));
    fd.set("file", blob, kind === "voice" ? "voice" : "photo.jpg");
    pendingMedia.current.set(clientId, fd);
    queue(
      {
        ...pendingBase(clientId),
        kind,
        body: "",
        media: (extra.meta as ChatMessage["media"]) ?? null,
        media_path: null,
        local_url: extra.localUrl,
      },
      () => sendMediaAction(fd),
    );
  }

  function retry(msg: ChatMessage) {
    setMessages((cur) =>
      cur.map((m) =>
        m.client_id === msg.client_id ? { ...m, status: "sending" } : m,
      ),
    );
    const fd = pendingMedia.current.get(msg.client_id);
    const run = fd
      ? sendMediaAction(fd)
      : sendMessageAction(matchId, msg.body, msg.client_id, {
          replyTo: msg.reply_to_id,
          gif: msg.kind === "gif" ? (msg.media as GifMedia) : undefined,
        });
    void run.then((r) => settle(msg.client_id, r));
  }

  async function loadEarlier() {
    const first = confirmed[0]?.created_at;
    if (!first) return;
    setLoadingEarlier(true);
    const r = await loadEarlierAction(matchId, first);
    preserveFrom.current =
      (listRef.current?.scrollHeight ?? 0) - (listRef.current?.scrollTop ?? 0);
    setMessages((cur) =>
      mergeMessages(
        cur,
        r.messages.map((m) => ({ ...m, status: "sent" as const })),
      ),
    );
    setHasMore(r.hasMore);
    setLoadingEarlier(false);
  }

  // ---------- message actions ----------
  async function toggleReaction(messageId: string, emoji: string) {
    const mineNow = reactions.find(
      (r) => r.message_id === messageId && r.profile_id === meId,
    );
    const next = mineNow?.emoji === emoji ? null : emoji;
    // Optimistic.
    setReactions((cur) => [
      ...cur.filter(
        (r) => !(r.message_id === messageId && r.profile_id === meId),
      ),
      ...(next
        ? [{ message_id: messageId, profile_id: meId, emoji: next }]
        : []),
    ]);
    const r = await reactAction(messageId, next);
    if (!r.ok) return setError(r.message);
    setReactions((cur) => [
      ...cur.filter((x) => x.message_id !== messageId),
      ...r.reactions,
    ]);
    signal({ kind: "reaction", messageId });
  }

  async function unsend(m: ChatMessage) {
    setActionsFor(null);
    const r = await unsendAction(m.id);
    if (!r.ok) return setError(r.message);
    receive([r.message]);
    setReactions((cur) => cur.filter((x) => x.message_id !== m.id));
  }

  function openActions(id: string) {
    setActionsFor(id);
  }

  function startLongPress(e: ReactPointerEvent, id: string) {
    if (e.pointerType === "mouse") return;
    longPress.current = setTimeout(() => openActions(id), 450);
  }
  function endLongPress() {
    if (longPress.current) clearTimeout(longPress.current);
  }

  async function mute(until: string | null) {
    const r = await setConversationSettingsAction(matchId, until, false);
    if (!r.ok) return setError(r.message);
    setMutedUntil(until);
    setNowMs(Date.now());
  }

  async function hideChat() {
    const r = await setConversationSettingsAction(matchId, mutedUntil, true);
    if (!r.ok) return setError(r.message);
    router.push("/app/matches");
  }

  // "Seen" goes under my latest message that they've read.
  const seenMessageId = useMemo(() => {
    if (!seenAt) return null;
    const seen = Date.parse(seenAt);
    const mine = confirmed.filter(
      (m) => m.sender_id === meId && Date.parse(m.created_at) <= seen,
    );
    const last = mine.at(-1);
    const lastOverall = confirmed.at(-1);
    return last && lastOverall && last.id === lastOverall.id ? last.id : null;
  }, [seenAt, confirmed, meId]);

  const firstUnreadId = useMemo(() => {
    if (!unreadFrom) return null;
    const t = Date.parse(unreadFrom);
    return (
      initialMessages.find(
        (m) => m.sender_id !== meId && Date.parse(m.created_at) > t,
      )?.id ?? null
    );
  }, [unreadFrom, initialMessages, meId]);

  const groups = groupByDay(messages, nowIso, timeZone);
  const muted = Boolean(mutedUntil && Date.parse(mutedUntil) > nowMs);
  const replyTo = replyToId ? byId.get(replyToId) : null;
  const actionMsg = actionsFor ? byId.get(actionsFor) : null;
  const nameOf = (id: string) => (id === meId ? "You" : other.name);
  const reactionsByMessage = useMemo(() => {
    const map = new Map<string, Reaction[]>();
    for (const r of reactions)
      map.set(r.message_id, [...(map.get(r.message_id) ?? []), r]);
    return map;
  }, [reactions]);

  return (
    <section
      aria-label={`Conversation with ${other.name}`}
      className="flex h-full min-h-0 flex-col"
    >
      {/* ---------- header ---------- */}
      <header className="flex items-center gap-1.5 border-b border-oat px-2 py-2 sm:px-4">
        <Link
          href="/app/matches"
          className="rounded-full p-2 text-mocha hover:bg-linen lg:hidden"
          aria-label="Back to matches"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <Link
          href={`/app/profile/${other.id}`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-1 hover:bg-linen"
        >
          <span className="relative size-11 shrink-0">
            <span className="block size-11 overflow-hidden rounded-full bg-linen">
              {other.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={other.photoUrl}
                  alt=""
                  className="size-full object-cover"
                />
              ) : null}
            </span>
            {otherOnline ? (
              <span
                className="absolute bottom-0 right-0 size-3 rounded-full bg-sage ring-2 ring-cream"
                aria-hidden
              />
            ) : null}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1 truncate font-medium">
              {other.name}
              {other.age ? `, ${other.age}` : ""}
              {other.verified ? (
                <BadgeCheck
                  className="size-4 shrink-0 text-clay"
                  aria-label="Photo-verified"
                />
              ) : null}
              {muted ? (
                <BellOff
                  className="size-3.5 shrink-0 text-mocha"
                  aria-label="Muted"
                />
              ) : null}
            </span>
            <span className="block truncate text-xs text-mocha">
              {otherTyping ? (
                <span className="text-clay">typing…</span>
              ) : otherOnline ? (
                "Online now"
              ) : (
                "Tap to view profile"
              )}
            </span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setSheet("plan")}
          className="hidden size-10 place-items-center rounded-full text-mocha hover:bg-linen sm:grid"
          aria-label={`Plan a date with ${other.name}`}
          title="Plan a date"
        >
          <CalendarHeart className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setSheet("safety")}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-plum-soft px-3 text-sm font-semibold text-plum hover:bg-plum-soft/70"
          aria-label="Safety: report, block, unmatch or share your date"
        >
          <ShieldCheck className="size-4" aria-hidden />
          <span aria-hidden>Safety</span>
        </button>
        <Menu
          label="More options"
          trigger={<MoreHorizontal className="size-5" aria-hidden />}
          items={[
            {
              label: "View profile",
              icon: <User className="size-4" aria-hidden />,
              onSelect: () => router.push(`/app/profile/${other.id}`),
            },
            {
              label: "Plan a date",
              icon: <CalendarHeart className="size-4" aria-hidden />,
              onSelect: () => setSheet("plan"),
            },
            {
              label: "Comfort check",
              icon: <HeartHandshake className="size-4" aria-hidden />,
              onSelect: () => setSheet("comfort"),
            },
            {
              label: "Mute for 8 hours",
              icon: <BellOff className="size-4" aria-hidden />,
              onSelect: () =>
                void mute(new Date(Date.now() + 8 * 3_600_000).toISOString()),
              hidden: muted,
            },
            {
              label: "Mute until I turn it back on",
              icon: <BellOff className="size-4" aria-hidden />,
              onSelect: () => void mute(FOREVER),
              hidden: muted,
            },
            {
              label: "Unmute",
              icon: <BellOff className="size-4" aria-hidden />,
              onSelect: () => void mute(null),
              hidden: !muted,
            },
            {
              label: "Hide chat",
              icon: <EyeOff className="size-4" aria-hidden />,
              onSelect: () => void hideChat(),
            },
          ]}
        />
      </header>

      {plan || (comfort?.other_answered && !comfort.mine) || comfort?.mutual?.length ? (
        <div className="flex flex-col gap-2 border-b border-oat px-3 py-2 sm:px-5">
          {plan ? (
            planOpen ? (
              <div>
                <DatePlanBanner
                  plan={plan}
                  meId={meId}
                  otherName={other.name}
                  timeZone={timeZone}
                  onChange={(p) => {
                    setPlan(p);
                    signal({ kind: "plan" });
                  }}
                  onPlan={() => setSheet("plan")}
                  feedback={initialPlanFeedback}
                  onReport={() => setReport({})}
                  nowMs={nowMs}
                />
                <button
                  type="button"
                  onClick={() => setPlanOpen(false)}
                  className="-mt-1 mb-1 text-xs font-medium text-mocha underline-offset-2 hover:underline"
                >
                  Hide plan
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPlanOpen(true)}
                aria-expanded={false}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm ring-1",
                  plan.status === "confirmed"
                    ? "bg-sage-soft ring-sage/50"
                    : plan.status === "proposed"
                      ? "bg-blush-soft ring-blush"
                      : "bg-linen ring-oat",
                )}
              >
                <CalendarHeart className="size-4 shrink-0 text-clay" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-semibold">
                    {plan.status === "confirmed"
                      ? "Date confirmed"
                      : plan.status === "proposed"
                        ? plan.proposed_by === meId
                          ? "Date suggested"
                          : `${other.name} suggested a date`
                        : "Date plan"}
                  </span>
                  {" · "}
                  {new Date(plan.starts_at).toLocaleString("en-IN", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone,
                  })}
                </span>
                <span className="shrink-0 text-xs font-semibold text-clay">
                  {plan.status === "proposed" && plan.proposed_by !== meId
                    ? "Reply"
                    : "View"}
                </span>
                <ChevronDown className="size-4 shrink-0 text-mocha" aria-hidden />
              </button>
            )
          ) : null}
          {comfort?.other_answered && !comfort.mine ? (
            <button
              type="button"
              onClick={() => setSheet("comfort")}
              className="flex w-full items-center gap-2.5 rounded-xl bg-sage-soft px-3 py-2 text-left text-sm ring-1 ring-sage/50"
            >
              <HeartHandshake className="size-4 shrink-0 text-clay" aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-semibold">{other.name} did a Comfort check.</span>{" "}
                Do yours
              </span>
            </button>
          ) : null}
          {comfort?.mutual?.length ? (
            <button
              type="button"
              onClick={() => setSheet("comfort")}
              className="flex w-full flex-wrap items-center gap-1.5 rounded-xl bg-sage-soft/60 px-3 py-2 text-left"
              aria-label={`You both said yes to: ${comfort.mutual.map(comfortLabel).join(", ")}. Open Comfort check`}
            >
              <span className="text-xs font-semibold text-sage-deep" aria-hidden>
                You both said yes:
              </span>
              {comfort.mutual.slice(0, 3).map((k) => (
                <ConsentChip key={k} state="yes" className="py-0.5 text-xs">
                  {comfortLabel(k)}
                </ConsentChip>
              ))}
              {comfort.mutual.length > 3 ? (
                <span className="text-xs font-medium text-sage-deep" aria-hidden>
                  +{comfort.mutual.length - 3} more
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* ---------- messages ---------- */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={listRef}
          onScroll={onScroll}
          className="h-full overflow-y-auto px-3 py-3 sm:px-5"
          role="log"
          aria-live="polite"
          aria-relevant="additions"
        >
          {hasMore ? (
            <div className="mb-4 flex justify-center">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadEarlier()}
                disabled={loadingEarlier}
              >
                {loadingEarlier ? "Loading…" : "Load earlier messages"}
              </Button>
            </div>
          ) : null}

          {messages.length === 0 ? (
            <div className="mx-auto mt-8 flex max-w-sm flex-col items-center gap-4 text-center">
              <span className="size-20 overflow-hidden rounded-full bg-linen ring-4 ring-blush-soft">
                {other.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={other.photoUrl}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : null}
              </span>
              <div>
                <p className="font-display text-2xl text-cocoa">
                  You and {other.name} matched
                </p>
                <p className="mt-1 text-sm text-mocha">
                  Start with something about them. Tap an idea to make it yours.
                </p>
              </div>
              {openers.length ? (
                <ul className="flex w-full flex-col gap-2">
                  {openers.map((o) => (
                    <li key={o}>
                      <button
                        type="button"
                        onClick={() =>
                          setInsert({ text: o, nonce: Date.now() })
                        }
                        className="w-full rounded-2xl bg-linen px-4 py-3 text-left text-[15px] ring-1 ring-oat hover:bg-blush-soft"
                      >
                        {o}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {groups.map((g) => (
            <div key={g.label + g.items[0].client_id} className="flex flex-col">
              <p className="my-3 text-center text-xs font-medium text-mocha">
                {g.label}
              </p>
              {g.items.map((m, i) => {
                const mine = m.sender_id === meId;
                const next = g.items[i + 1];
                const lastInRun =
                  !next ||
                  next.sender_id !== m.sender_id ||
                  Date.parse(next.created_at) - Date.parse(m.created_at) >
                    5 * 60_000;
                const quoted = m.reply_to_id ? byId.get(m.reply_to_id) : null;
                const scan =
                  !mine && m.kind === "text" && !m.unsent_at
                    ? scanMessage(m.body)
                    : null;
                const alert = scan
                  ? contactAlertText(scan.contact, other.name)
                  : null;
                const showBother =
                  Boolean(scan?.harmful) && !dismissed.has(`b-${m.id}`);
                const showAlert = Boolean(alert) && !dismissed.has(`a-${m.id}`);
                const media = m.kind === "photo" || m.kind === "gif";
                return (
                  <div key={m.client_id}>
                    {m.id === firstUnreadId ? (
                      <div
                        className="my-3 flex items-center gap-3 text-xs font-semibold text-clay"
                        role="separator"
                      >
                        <span className="h-px flex-1 bg-blush" /> New messages{" "}
                        <span className="h-px flex-1 bg-blush" />
                      </div>
                    ) : null}
                    <div
                      className={cn(
                        "group flex flex-col",
                        mine ? "items-end" : "items-start",
                        lastInRun ? "mb-2.5" : "mb-0.5",
                      )}
                    >
                      <div
                        className={cn(
                          "flex max-w-[85%] items-center gap-1 sm:max-w-[75%]",
                          mine && "flex-row-reverse",
                        )}
                      >
                        <div
                          id={`msg-${m.id}`}
                          onDoubleClick={() =>
                            m.status === "sent" &&
                            !m.unsent_at &&
                            void toggleReaction(m.id, "❤️")
                          }
                          onPointerDown={(e) =>
                            m.status === "sent" &&
                            !m.unsent_at &&
                            startLongPress(e, m.id)
                          }
                          onPointerUp={endLongPress}
                          onPointerLeave={endLongPress}
                          onContextMenu={(e) => {
                            if (m.status !== "sent" || m.unsent_at) return;
                            e.preventDefault();
                            openActions(m.id);
                          }}
                          className={cn(
                            "min-w-0 whitespace-pre-wrap break-words text-[15px] leading-relaxed transition-shadow",
                            m.unsent_at
                              ? "rounded-3xl px-4 py-2 italic text-mocha ring-1 ring-oat"
                              : media && !quoted
                                ? "rounded-2xl"
                                : mine
                                  ? cn(
                                      "rounded-3xl bg-[linear-gradient(160deg,#b45c40,#a04f37)] px-4 py-2.5 text-cream shadow-[0_4px_14px_rgb(160_79_55/0.22)]",
                                      lastInRun && "rounded-br-lg",
                                    )
                                  : cn(
                                      "rounded-3xl bg-white px-4 py-2.5 text-cocoa shadow-[0_2px_10px_rgb(46_37_34/0.07)] ring-1 ring-oat/70",
                                      lastInRun && "rounded-bl-lg",
                                    ),
                            m.status === "sending" && "opacity-70",
                            m.status === "failed" && "ring-2 ring-alert",
                          )}
                        >
                          {m.unsent_at ? (
                            mine ? (
                              "You unsent a message"
                            ) : (
                              `${other.name} unsent a message`
                            )
                          ) : (
                            <>
                              {m.reply_to_id ? (
                                <ReplyQuote
                                  name={
                                    quoted
                                      ? nameOf(quoted.sender_id)
                                      : "Earlier message"
                                  }
                                  snippet={
                                    quoted
                                      ? messageSnippet(quoted)
                                      : "Scroll up to see it"
                                  }
                                  mine={mine && !media}
                                  onClick={() =>
                                    quoted
                                      ? scrollToMessage(quoted.id)
                                      : void messageAction(m.reply_to_id!).then(
                                          (q) => q && receive([q]),
                                        )
                                  }
                                />
                              ) : null}
                              {m.kind === "voice" ? (
                                <VoicePlayer m={m} mine={mine} />
                              ) : m.kind === "photo" ? (
                                <PhotoBubble
                                  m={m}
                                  mine={mine}
                                  revealed={revealed.has(m.id)}
                                  onReveal={() =>
                                    setRevealed((s) => new Set(s).add(m.id))
                                  }
                                  onOpen={setLightbox}
                                />
                              ) : m.kind === "gif" ? (
                                <GifBubble m={m} />
                              ) : (
                                m.body
                              )}
                            </>
                          )}
                        </div>
                        {m.status === "sent" && !m.unsent_at ? (
                          <div className="hidden shrink-0 items-center opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 md:flex">
                            <button
                              type="button"
                              onClick={() => void toggleReaction(m.id, "❤️")}
                              className="rounded-full p-1.5 text-mocha hover:bg-linen"
                              aria-label="Like message"
                            >
                              <Smile className="size-4" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => setReplyToId(m.id)}
                              className="rounded-full p-1.5 text-mocha hover:bg-linen"
                              aria-label="Reply"
                            >
                              <Reply className="size-4" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => openActions(m.id)}
                              className="rounded-full p-1.5 text-mocha hover:bg-linen"
                              aria-label="More message options"
                            >
                              <MoreHorizontal className="size-4" aria-hidden />
                            </button>
                          </div>
                        ) : null}
                      </div>
                      <ReactionRow
                        reactions={reactionsByMessage.get(m.id) ?? []}
                        meId={meId}
                        mine={mine}
                        onToggle={(e) => void toggleReaction(m.id, e)}
                      />
                      {m.status === "failed" ? (
                        <button
                          type="button"
                          onClick={() => retry(m)}
                          className="mt-0.5 px-2 text-[11px] font-medium text-alert underline underline-offset-2"
                        >
                          Not sent. Tap to retry
                        </button>
                      ) : lastInRun || m.id === seenMessageId ? (
                        <p className="mt-0.5 px-2 text-[11px] text-mocha">
                          {m.status === "sending" ? (
                            "Sending…"
                          ) : (
                            <>
                              <time dateTime={m.created_at}>
                                {timeLabel(m.created_at, timeZone)}
                              </time>
                              {m.id === seenMessageId ? " · Seen" : ""}
                            </>
                          )}
                        </p>
                      ) : null}
                      {showBother ? (
                        <SafetyNote
                          tone="warning"
                          actions={
                            <>
                              <button
                                type="button"
                                className="font-semibold text-clay underline underline-offset-2"
                                onClick={() => setReport({ messageId: m.id })}
                              >
                                Report message
                              </button>
                              <button
                                type="button"
                                className="text-mocha underline underline-offset-2"
                                onClick={() =>
                                  setDismissed((s) =>
                                    new Set(s).add(`b-${m.id}`),
                                  )
                                }
                              >
                                I&rsquo;m okay
                              </button>
                            </>
                          }
                        >
                          Does this bother you? You don&rsquo;t have to put up
                          with messages like this.
                        </SafetyNote>
                      ) : null}
                      {showAlert ? (
                        <SafetyNote
                          tone="info"
                          actions={
                            <button
                              type="button"
                              className="text-mocha underline underline-offset-2"
                              onClick={() =>
                                setDismissed((s) => new Set(s).add(`a-${m.id}`))
                              }
                            >
                              Got it
                            </button>
                          }
                        >
                          {alert}
                        </SafetyNote>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          {otherTyping ? (
            <div
              className="mb-2 flex items-center gap-1 rounded-3xl bg-linen px-4 py-3 ring-1 ring-oat"
              style={{ width: "fit-content" }}
              aria-label={`${other.name} is typing`}
            >
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-1.5 animate-bounce rounded-full bg-mocha"
                  style={{ animationDelay: `${i * 120}ms` }}
                />
              ))}
            </div>
          ) : null}
        </div>
        {showJump ? (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-cocoa px-4 py-2 text-sm text-cream shadow-[var(--shadow-float)]"
          >
            <ArrowDown className="size-4" aria-hidden /> New messages
          </button>
        ) : null}
      </div>

      {error ? (
        <p
          role="alert"
          className="mx-3 mb-2 rounded-2xl bg-blush-soft px-4 py-2.5 text-sm ring-1 ring-blush sm:mx-5"
        >
          {error}
        </p>
      ) : null}

      <div className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        <Composer
          matchId={matchId}
          otherName={other.name}
          disabled={closed}
          photosUnlocked={photosUnlocked}
          photosRemaining={{
            mine: chatState?.my_messages ?? 0,
            theirs: chatState?.their_messages ?? 0,
          }}
          gifsEnabled={gifsEnabled}
          replyTo={
            replyTo
              ? {
                  name: nameOf(replyTo.sender_id),
                  snippet: messageSnippet(replyTo),
                }
              : null
          }
          onCancelReply={() => setReplyToId(null)}
          onSendText={sendText}
          onSendGif={sendGif}
          onSendVoice={(blob, meta) =>
            sendFile("voice", blob, {
              meta,
              localUrl: URL.createObjectURL(blob),
            })
          }
          onSendPhoto={(blob, localUrl) =>
            sendFile("photo", blob, { localUrl })
          }
          onTyping={notifyTyping}
          insert={insert}
        />
      </div>

      {/* ---------- sheets ---------- */}
      <Sheet
        open={Boolean(actionMsg)}
        onClose={() => setActionsFor(null)}
        title="Message"
      >
        {actionMsg ? (
          <div className="flex flex-col gap-3">
            <div
              className="flex justify-between gap-1 rounded-full bg-linen p-1.5 ring-1 ring-oat"
              role="group"
              aria-label="React"
            >
              {REACTIONS.map((e) => {
                const on = reactions.some(
                  (r) =>
                    r.message_id === actionMsg.id &&
                    r.profile_id === meId &&
                    r.emoji === e,
                );
                return (
                  <button
                    key={e}
                    type="button"
                    aria-pressed={on}
                    aria-label={`React ${e}`}
                    onClick={() => {
                      setActionsFor(null);
                      void toggleReaction(actionMsg.id, e);
                    }}
                    className={cn(
                      "grid size-11 place-items-center rounded-full text-2xl transition hover:scale-110",
                      on && "bg-blush",
                    )}
                  >
                    {e}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col">
              <ActionRow
                icon={<Reply className="size-5" aria-hidden />}
                onClick={() => {
                  setReplyToId(actionMsg.id);
                  setActionsFor(null);
                }}
              >
                Reply
              </ActionRow>
              {actionMsg.kind === "text" ? (
                <ActionRow
                  icon={<Copy className="size-5" aria-hidden />}
                  onClick={() => {
                    void navigator.clipboard?.writeText(actionMsg.body);
                    setActionsFor(null);
                  }}
                >
                  Copy text
                </ActionRow>
              ) : null}
              {actionMsg.sender_id === meId &&
              nowMs - Date.parse(actionMsg.created_at) < UNSEND_WINDOW_MS ? (
                <ActionRow
                  icon={<Undo2 className="size-5" aria-hidden />}
                  onClick={() => void unsend(actionMsg)}
                >
                  Unsend for everyone
                </ActionRow>
              ) : null}
              {actionMsg.sender_id !== meId ? (
                <ActionRow
                  icon={<Flag className="size-5" aria-hidden />}
                  tone="danger"
                  onClick={() => {
                    setReport({ messageId: actionMsg.id });
                    setActionsFor(null);
                  }}
                >
                  Report this message
                </ActionRow>
              ) : null}
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        title="Photo"
        wide
      >
        {lightbox ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={lightbox}
            alt="Photo in chat"
            className="max-h-[70dvh] w-full rounded-2xl object-contain"
          />
        ) : null}
      </Sheet>

      <SafetySheet
        open={sheet === "safety"}
        onClose={() => setSheet(null)}
        matchId={matchId}
        otherId={other.id}
        otherName={other.name}
        onReport={() => setReport({})}
      />
      <PlanDateSheet
        open={sheet === "plan"}
        onClose={() => setSheet(null)}
        matchId={matchId}
        otherName={other.name}
        onPlanned={(p) => {
          setPlan(p);
          signal({ kind: "plan" });
        }}
      />
      <ComfortCheckSheet
        open={sheet === "comfort"}
        onClose={() => setSheet(null)}
        matchId={matchId}
        otherName={other.name}
        state={comfort}
        onSaved={(s) => {
          setComfort(s);
          signal({ kind: "comfort" });
        }}
      />
      {live ? (
        <ReportButton
          reportedId={other.id}
          name={other.name}
          matchId={matchId}
          messageId={report?.messageId}
          afterBlockHref="/app/matches"
          hideTrigger
          open={report !== null}
          onOpenChange={(o) => !o && setReport(null)}
        />
      ) : null}
    </section>
  );
}

function ActionRow({
  icon,
  children,
  onClick,
  tone,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
  tone?: "danger";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center gap-4 rounded-2xl px-3 py-3 text-left text-[15px] hover:bg-linen",
        tone === "danger" ? "text-alert" : "text-cocoa",
      )}
    >
      {icon}
      {children}
    </button>
  );
}
