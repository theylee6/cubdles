import "server-only";
import { getCards } from "@/features/discovery/data";
import type { ProfileCard } from "@/features/discovery/types";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { safeTimeZone } from "./copy";
import {
  MESSAGE_COLUMNS,
  type ChatState,
  type ComfortState,
  type ConversationSummary,
  type DateFeedback,
  type DatePlan,
  type Message,
  type Reaction,
} from "./types";

export const PAGE_SIZE = 40;
const MEDIA_BUCKET = "chat-media";
const SIGNED_URL_SECONDS = 60 * 60;

type Client = Awaited<ReturnType<typeof createClient>>;

export async function getMemberTimeZone(userId: string): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profile_private")
    .select("timezone")
    .eq("profile_id", userId)
    .maybeSingle();
  return safeTimeZone(data?.timezone);
}

export async function getConversations(): Promise<ConversationSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_conversations");
  if (error || !data) return [];
  const cards = await getCards(
    data.map((c) => c.other_id),
    supabase,
  );
  const byId = new Map(cards.map((c) => [c.id, c]));
  return data.flatMap((c) => {
    const card = byId.get(c.other_id);
    if (!card) return [];
    return [
      {
        matchId: c.match_id,
        otherId: c.other_id,
        name: card.display_name ?? "Someone",
        photoUrl: card.photos[0]?.url ?? null,
        verified: Boolean(card.verified),
        matchedAt: c.matched_at,
        lastMessageAt: c.last_message_at,
        preview: c.last_message_preview,
        lastMine: Boolean(c.last_message_mine),
        lastKind: c.last_message_kind ?? null,
        unread: c.unread_count,
        muted: Boolean(c.muted),
        hidden: Boolean(c.hidden),
      },
    ];
  });
}

export async function getUnreadConversationsCount(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unread_conversations_count");
  return error ? 0 : (data ?? 0);
}

/**
 * Adds short-lived signed links for voice notes and photos. Only call with messages the member
 * could already read (fetched through row-level security, or checked with chat_media_allowed).
 */
export async function withMediaUrls(messages: Message[]): Promise<Message[]> {
  const paths = messages
    .filter((m) => m.media_path && !m.unsent_at)
    .map((m) => m.media_path as string);
  if (!paths.length) return messages;
  let signed: { path: string | null; signedUrl: string }[] = [];
  try {
    const { data } = await createServiceClient()
      .storage.from(MEDIA_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_SECONDS);
    signed = (data ?? []).flatMap((d) =>
      d.signedUrl ? [{ path: d.path, signedUrl: d.signedUrl }] : [],
    );
  } catch (e) {
    console.error(
      "signing chat media failed",
      e instanceof Error ? e.message : e,
    );
  }
  const byPath = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return messages.map((m) =>
    m.media_path ? { ...m, media_url: byPath.get(m.media_path) ?? null } : m,
  );
}

function asMessages(rows: unknown[] | null): Message[] {
  return (rows ?? []) as Message[];
}

/** Messages before a point in time (newest PAGE_SIZE), returned oldest first. */
export async function getMessagesPage(
  matchId: string,
  before?: string,
  supabase?: Client,
): Promise<{ messages: Message[]; hasMore: boolean }> {
  const sb = supabase ?? (await createClient());
  let q = sb
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("match_id", matchId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (before) q = q.lt("created_at", before);
  const { data } = await q;
  const rows = asMessages(data);
  return {
    messages: await withMediaUrls(rows.slice(0, PAGE_SIZE).reverse()),
    hasMore: rows.length > PAGE_SIZE,
  };
}

export async function getMessagesAfter(
  matchId: string,
  after: string,
): Promise<Message[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("match_id", matchId)
    .gt("created_at", after)
    .order("created_at", { ascending: true })
    .limit(200);
  return withMediaUrls(asMessages(data));
}

export async function getMessageById(id: string): Promise<Message | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const [m] = await withMediaUrls([data as Message]);
  return m;
}

export async function getReactions(
  matchId: string,
  supabase?: Client,
  messageId?: string,
): Promise<Reaction[]> {
  const sb = supabase ?? (await createClient());
  let q = sb
    .from("message_reactions")
    .select("message_id, profile_id, emoji")
    .eq("match_id", matchId)
    .limit(2000);
  if (messageId) q = q.eq("message_id", messageId);
  const { data } = await q;
  return data ?? [];
}

export async function getChatState(
  matchId: string,
  supabase?: Client,
): Promise<ChatState | null> {
  const sb = supabase ?? (await createClient());
  const { data } = await sb.rpc("chat_state", { p_match_id: matchId });
  return (data as ChatState | null) ?? null;
}

/** The live date plan, or the latest one from the last day (so a decline/cancel is visible briefly). */
export async function getDatePlan(
  matchId: string,
  supabase?: Client,
): Promise<DatePlan | null> {
  const sb = supabase ?? (await createClient());
  const { data } = await sb
    .from("date_plans")
    .select(
      "id, match_id, proposed_by, place_name, place_address, starts_at, note, status, responded_by, responded_at, created_at",
    )
    .eq("match_id", matchId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const live =
    data.status === "proposed" ||
    (data.status === "confirmed" &&
      Date.parse(data.starts_at) > Date.now() - 3 * 86_400_000);
  const recent =
    Date.parse(data.responded_at ?? data.created_at) > Date.now() - 86_400_000;
  return live || recent ? (data as DatePlan) : null;
}

/** My own answer to "Did you meet?" for a plan (the other person's is never readable). */
export async function getMyDateFeedback(
  planId: string,
  supabase?: Client,
): Promise<DateFeedback | null> {
  const sb = supabase ?? (await createClient());
  const { data } = await sb
    .from("date_feedback")
    .select("outcome, rating, felt_safe")
    .eq("plan_id", planId)
    .maybeSingle();
  return (data as DateFeedback | null) ?? null;
}

export async function getComfort(
  matchId: string,
  supabase?: Client,
): Promise<ComfortState | null> {
  const sb = supabase ?? (await createClient());
  const { data } = await sb.rpc("comfort_check", { p_match_id: matchId });
  return (data as ComfortState | null) ?? null;
}

export type Conversation = {
  matchId: string;
  matchedAt: string;
  other: ProfileCard;
  messages: Message[];
  hasMore: boolean;
  seenAt: string | null;
  /** When I'd last read this chat before opening it now (for the "new messages" divider). */
  lastReadAt: string | null;
  reactions: Reaction[];
  state: ChatState | null;
  plan: DatePlan | null;
  planFeedback: DateFeedback | null;
  comfort: ComfortState | null;
};

/** One open conversation the member is part of, or null (ended, blocked, or not theirs). */
export async function getConversation(
  matchId: string,
  userId: string,
): Promise<Conversation | null> {
  const supabase = await createClient();
  const { data: match } = await supabase
    .from("matches")
    .select("id, user_a, user_b, ended_at, created_at")
    .eq("id", matchId)
    .maybeSingle();
  if (!match || match.ended_at) return null;
  const otherId = match.user_a === userId ? match.user_b : match.user_a;
  const [[other], page, seen, reactions, state, plan, comfort, myRead] =
    await Promise.all([
      getCards([otherId], supabase),
      getMessagesPage(matchId, undefined, supabase),
      supabase.rpc("conversation_seen_at", { p_match_id: matchId }),
      getReactions(matchId, supabase),
      getChatState(matchId, supabase),
      getDatePlan(matchId, supabase),
      getComfort(matchId, supabase),
      supabase
        .from("match_reads")
        .select("last_read_at")
        .eq("match_id", matchId)
        .eq("profile_id", userId)
        .maybeSingle(),
    ]);
  if (!other) return null;
  await supabase.rpc("mark_conversation_read", { p_match_id: matchId });
  const planFeedback =
    plan?.status === "confirmed"
      ? await getMyDateFeedback(plan.id, supabase)
      : null;
  return {
    matchId,
    matchedAt: match.created_at,
    other,
    messages: page.messages,
    hasMore: page.hasMore,
    seenAt: seen.data ?? null,
    lastReadAt: myRead.data?.last_read_at ?? null,
    reactions,
    state,
    plan,
    planFeedback,
    comfort,
  };
}
