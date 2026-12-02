"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PhotoRejectedError, processPhoto } from "@/features/photos/processing";
import { getSessionUser } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";
import { allow, LIMITS } from "@/lib/rate-limit";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { isComfortKey } from "./comfort";
import { MAX_MESSAGE_LENGTH, messageErrorKey, messageErrorText } from "./copy";
import {
  getChatState,
  getComfort,
  getDatePlan,
  getMessageById,
  getMessagesAfter,
  getMessagesPage,
  getReactions,
  getUnreadConversationsCount,
  withMediaUrls,
} from "./data";
import {
  REACTIONS,
  type ChatState,
  type ComfortState,
  type DatePlan,
  type Message,
  type Reaction,
  type SendResult,
} from "./types";

const uuid = z.uuid();
const iso = z.iso.datetime({ offset: true });
const MEDIA_BUCKET = "chat-media";
const MAX_VOICE_BYTES = 3 * 1024 * 1024;

type Plain = { ok: true } | { ok: false; message: string };

function fail(
  raw: string | undefined | null,
  what: string,
): { ok: false; code: string; message: string } {
  const code = messageErrorKey(raw);
  if (code === "unknown") console.error(`${what} failed`, raw);
  return { ok: false, code, message: messageErrorText(code) };
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------
const gifSchema = z.object({
  url: z
    .string()
    .regex(
      /^https:\/\/(media\d*|i)\.giphy\.com\/[A-Za-z0-9/._-]+\.(gif|webp)$/,
    ),
  width: z.number().int().min(1).max(2000),
  height: z.number().int().min(1).max(2000),
  title: z.string().max(120).optional(),
});

/** Text or GIF (no file). Retries with the same clientId never duplicate. */
export async function sendMessageAction(
  matchId: string,
  body: string,
  clientId: string,
  opts: { replyTo?: string | null; gif?: z.input<typeof gifSchema> } = {},
): Promise<SendResult> {
  if (
    !uuid.safeParse(matchId).success ||
    !uuid.safeParse(clientId).success ||
    typeof body !== "string" ||
    (opts.replyTo && !uuid.safeParse(opts.replyTo).success)
  )
    return { ok: false, code: "invalid", message: messageErrorText("invalid") };
  const gif = opts.gif ? gifSchema.safeParse(opts.gif) : null;
  if (gif && !gif.success)
    return {
      ok: false,
      code: "invalid_message",
      message: messageErrorText("invalid_message"),
    };
  if (!gif && !body.trim())
    return {
      ok: false,
      code: "empty_message",
      message: messageErrorText("empty_message"),
    };
  if (body.length > MAX_MESSAGE_LENGTH * 2)
    return {
      ok: false,
      code: "message_too_long",
      message: messageErrorText("message_too_long"),
    };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("send_message", {
    p_match_id: matchId,
    p_body: gif ? "" : body,
    p_client_id: clientId,
    p_kind: gif ? "gif" : "text",
    p_reply_to: opts.replyTo ?? undefined,
    p_media: gif ? (gif.data as unknown as Json) : undefined,
  });
  if (error || !data) return fail(error?.message, "send_message");
  return { ok: true, message: data as unknown as Message };
}

function audioType(b: Uint8Array): { ext: string; type: string } | null {
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3)
    return { ext: "webm", type: "audio/webm" };
  if (String.fromCharCode(...b.slice(4, 8)) === "ftyp")
    return { ext: "m4a", type: "audio/mp4" };
  if (String.fromCharCode(...b.slice(0, 4)) === "OggS")
    return { ext: "ogg", type: "audio/ogg" };
  if (
    String.fromCharCode(...b.slice(0, 3)) === "ID3" ||
    (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)
  )
    return { ext: "mp3", type: "audio/mpeg" };
  return null;
}

const voiceMeta = z.object({
  duration_ms: z.number().int().min(500).max(60_500),
  waveform: z.array(z.number().min(0).max(1)).max(64),
});

/** Voice note or photo: validate the file on the server, store it privately, then send. */
export async function sendMediaAction(formData: FormData): Promise<SendResult> {
  const matchId = String(formData.get("matchId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const kind = String(formData.get("kind") ?? "");
  const replyTo = String(formData.get("replyTo") ?? "") || null;
  const caption = String(formData.get("caption") ?? "").slice(0, 500);
  const file = formData.get("file");
  if (
    !uuid.safeParse(matchId).success ||
    !uuid.safeParse(clientId).success ||
    (kind !== "voice" && kind !== "photo") ||
    !(file instanceof File) ||
    (replyTo && !uuid.safeParse(replyTo).success)
  )
    return {
      ok: false,
      code: "invalid_media",
      message: messageErrorText("invalid_media"),
    };

  const user = await getSessionUser();
  if (!user)
    return {
      ok: false,
      code: "not_authenticated",
      message: messageErrorText("not_authenticated"),
    };
  const supabase = await createClient();

  // A retry of something already sent returns the original.
  const { data: existing } = await supabase
    .from("messages")
    .select("id")
    .eq("sender_id", user.id)
    .eq("client_id", clientId)
    .maybeSingle();
  if (existing) {
    const m = await getMessageById(existing.id);
    if (m) return { ok: true, message: m };
  }

  if (!(await allow(LIMITS.chatUploadUser, user.id)))
    return {
      ok: false,
      code: "rate_limited",
      message: messageErrorText("rate_limited"),
    };

  if (kind === "photo") {
    const state = await getChatState(matchId, supabase);
    if (!state)
      return {
        ok: false,
        code: "conversation_closed",
        message: messageErrorText("conversation_closed"),
      };
    if (!state.photos_unlocked)
      return {
        ok: false,
        code: "photos_locked",
        message: messageErrorText("photos_locked"),
      };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  let upload: { data: Uint8Array | Buffer; ext: string; type: string };
  let media: Record<string, unknown>;
  if (kind === "voice") {
    const meta = voiceMeta.safeParse(
      JSON.parse(String(formData.get("meta") ?? "{}")),
    );
    const detected = audioType(bytes);
    if (!meta.success || !detected || bytes.length > MAX_VOICE_BYTES)
      return {
        ok: false,
        code: "invalid_media",
        message: messageErrorText("invalid_media"),
      };
    upload = { data: bytes, ...detected };
    media = meta.data;
  } else {
    try {
      const p = await processPhoto(bytes);
      upload = { data: p.data, ext: "webp", type: p.contentType };
      media = { width: p.width, height: p.height };
    } catch (e) {
      if (e instanceof PhotoRejectedError)
        return { ok: false, code: "invalid_media", message: e.userMessage };
      console.error("chat photo processing failed", e);
      return {
        ok: false,
        code: "invalid_media",
        message: messageErrorText("invalid_media"),
      };
    }
  }

  const path = `${matchId}/${user.id}/${randomUUID()}.${upload.ext}`;
  const stored = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, upload.data, {
      contentType: upload.type,
      cacheControl: "3600",
      upsert: false,
    });
  if (stored.error) {
    // Usually means the conversation has ended (the folder policy refuses).
    console.error("chat media upload failed", stored.error.message);
    return {
      ok: false,
      code: "conversation_closed",
      message: messageErrorText("invalid_media"),
    };
  }

  const { data, error } = await supabase.rpc("send_message", {
    p_match_id: matchId,
    p_body: kind === "photo" ? caption : "",
    p_client_id: clientId,
    p_kind: kind,
    p_reply_to: replyTo ?? undefined,
    p_media_path: path,
    p_media: media as Json,
  });
  if (error || !data) {
    await supabase.storage.from(MEDIA_BUCKET).remove([path]);
    return fail(error?.message, "send media");
  }
  const [signed] = await withMediaUrls([data as unknown as Message]);
  return { ok: true, message: signed };
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
export async function loadEarlierAction(
  matchId: string,
  before: string,
): Promise<{ messages: Message[]; hasMore: boolean }> {
  if (!uuid.safeParse(matchId).success || !iso.safeParse(before).success)
    return { messages: [], hasMore: false };
  return getMessagesPage(matchId, before);
}

/** Catch-up when the live connection dropped or the tab was in the background. */
export async function loadNewerAction(
  matchId: string,
  after: string,
): Promise<{ messages: Message[]; seenAt: string | null }> {
  if (!uuid.safeParse(matchId).success || !iso.safeParse(after).success)
    return { messages: [], seenAt: null };
  const supabase = await createClient();
  const [messages, seen] = await Promise.all([
    getMessagesAfter(matchId, after),
    supabase.rpc("conversation_seen_at", { p_match_id: matchId }),
  ]);
  return { messages, seenAt: seen.data ?? null };
}

/** One message (e.g. a live update that needs a signed media link, or a quoted older message). */
export async function messageAction(id: string): Promise<Message | null> {
  if (!uuid.safeParse(id).success) return null;
  return getMessageById(id);
}

export async function markReadAction(matchId: string): Promise<void> {
  if (!uuid.safeParse(matchId).success) return;
  const supabase = await createClient();
  await supabase.rpc("mark_conversation_read", { p_match_id: matchId });
}

export async function unreadCountAction(): Promise<number> {
  return getUnreadConversationsCount();
}

export async function chatStateAction(
  matchId: string,
): Promise<ChatState | null> {
  if (!uuid.safeParse(matchId).success) return null;
  return getChatState(matchId);
}

// ---------------------------------------------------------------------------
// Message actions
// ---------------------------------------------------------------------------
export async function unsendAction(
  messageId: string,
): Promise<{ ok: true; message: Message } | { ok: false; message: string }> {
  if (!uuid.safeParse(messageId).success)
    return { ok: false, message: messageErrorText("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unsend_message", {
    p_message_id: messageId,
  });
  if (error || !data)
    return { ok: false, message: fail(error?.message, "unsend").message };
  return { ok: true, message: data as unknown as Message };
}

export async function reactAction(
  messageId: string,
  emoji: string | null,
): Promise<
  { ok: true; reactions: Reaction[] } | { ok: false; message: string }
> {
  if (
    !uuid.safeParse(messageId).success ||
    (emoji !== null && !(REACTIONS as readonly string[]).includes(emoji))
  )
    return { ok: false, message: messageErrorText("invalid_message") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("react_to_message", {
    p_message_id: messageId,
    // A null emoji removes your reaction.
    p_emoji: emoji as string,
  });
  if (error)
    return { ok: false, message: fail(error.message, "react").message };
  const { data: msg } = await supabase
    .from("messages")
    .select("match_id")
    .eq("id", messageId)
    .maybeSingle();
  return {
    ok: true,
    reactions: msg ? await getReactions(msg.match_id, supabase, messageId) : [],
  };
}

export async function reactionsForMessageAction(
  matchId: string,
  messageId: string,
): Promise<Reaction[]> {
  if (!uuid.safeParse(matchId).success || !uuid.safeParse(messageId).success)
    return [];
  return getReactions(matchId, undefined, messageId);
}

// ---------------------------------------------------------------------------
// Conversation settings and ending
// ---------------------------------------------------------------------------
export async function setConversationSettingsAction(
  matchId: string,
  mutedUntil: string | null,
  hidden: boolean,
): Promise<Plain> {
  if (
    !uuid.safeParse(matchId).success ||
    (mutedUntil && !iso.safeParse(mutedUntil).success)
  )
    return { ok: false, message: messageErrorText("not_found") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_conversation_settings", {
    p_match_id: matchId,
    p_muted_until: mutedUntil as string,
    p_hidden: hidden,
  });
  if (error)
    return {
      ok: false,
      message: fail(error.message, "conversation settings").message,
    };
  revalidatePath("/app/matches");
  return { ok: true };
}

const FEEDBACK = [
  "no_spark",
  "met_someone",
  "not_responding",
  "made_uncomfortable",
  "other",
] as const;

export async function unmatchAction(
  matchId: string,
  feedback: string | null,
): Promise<Plain> {
  if (!uuid.safeParse(matchId).success)
    return { ok: false, message: messageErrorText("not_found") };
  const f = FEEDBACK.find((x) => x === feedback);
  const supabase = await createClient();
  const { error } = await supabase.rpc("unmatch", {
    p_match_id: matchId,
    p_feedback: f,
  });
  if (error)
    return {
      ok: false,
      message: "We couldn't unmatch just now. Please try again.",
    };
  revalidatePath("/app/matches");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------
const dateSchema = z.object({
  matchId: z.uuid(),
  placeName: z.string().trim().min(2, "Add where you'd like to meet.").max(120),
  placeAddress: z.string().trim().max(200).optional(),
  startsAt: iso,
  note: z.string().trim().max(300).optional(),
});

type PlanResult = { ok: true; plan: DatePlan } | { ok: false; message: string };

export async function proposeDateAction(
  input: z.input<typeof dateSchema>,
): Promise<PlanResult> {
  const p = dateSchema.safeParse(input);
  if (!p.success)
    return {
      ok: false,
      message: p.error.issues[0]?.message ?? messageErrorText("invalid_place"),
    };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("propose_date", {
    p_match_id: p.data.matchId,
    p_place_name: p.data.placeName,
    p_place_address: p.data.placeAddress || (null as unknown as string),
    p_starts_at: p.data.startsAt,
    p_note: p.data.note || (null as unknown as string),
  });
  if (error || !data)
    return { ok: false, message: fail(error?.message, "propose date").message };
  return { ok: true, plan: data as DatePlan };
}

export async function respondDateAction(
  planId: string,
  accept: boolean,
): Promise<PlanResult> {
  if (!uuid.safeParse(planId).success)
    return { ok: false, message: messageErrorText("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("respond_to_date", {
    p_plan_id: planId,
    p_accept: accept,
  });
  if (error || !data)
    return { ok: false, message: fail(error?.message, "respond date").message };
  return { ok: true, plan: data as DatePlan };
}

export async function cancelDateAction(planId: string): Promise<PlanResult> {
  if (!uuid.safeParse(planId).success)
    return { ok: false, message: messageErrorText("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancel_date", {
    p_plan_id: planId,
  });
  if (error || !data)
    return { ok: false, message: fail(error?.message, "cancel date").message };
  return { ok: true, plan: data as DatePlan };
}

export async function datePlanAction(
  matchId: string,
): Promise<DatePlan | null> {
  if (!uuid.safeParse(matchId).success) return null;
  return getDatePlan(matchId);
}

/** Private link for a trusted friend: who you're meeting, where and when (expires after the date). */
export async function shareDateAction(
  planId: string,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!uuid.safeParse(planId).success)
    return { ok: false, message: messageErrorText("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_date_share", {
    p_plan_id: planId,
  });
  if (error || !data)
    return { ok: false, message: fail(error?.message, "share date").message };
  return {
    ok: true,
    url: `${publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/d/${data}`,
  };
}

export async function stopSharingDateAction(url: string): Promise<Plain> {
  const token = url.split("/").pop() ?? "";
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token))
    return { ok: false, message: messageErrorText("not_found") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_date_share", { p_token: token });
  return error
    ? { ok: false, message: "That didn't work. Please try again." }
    : { ok: true };
}

const feedbackSchema = z.object({
  planId: z.uuid(),
  outcome: z.enum(["met", "no_show", "rescheduled", "cancelled"]),
  rating: z.enum(["great", "good", "not_for_me"]).nullable(),
  feltSafe: z.boolean().nullable(),
});

/** "Did you meet?" — private to you; helps keep Cubdles safe (no-shows, unsafe dates). */
export async function dateFeedbackAction(
  input: z.input<typeof feedbackSchema>,
): Promise<Plain> {
  const p = feedbackSchema.safeParse(input);
  if (!p.success) return { ok: false, message: "Please choose an answer." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_date_feedback", {
    p_plan_id: p.data.planId,
    p_outcome: p.data.outcome,
    p_rating: p.data.rating as "great",
    p_felt_safe: p.data.feltSafe as boolean,
  });
  if (error)
    return {
      ok: false,
      message: error.message.includes("feedback_not_open")
        ? "You can tell us once the date has happened."
        : "That didn't save. Please try again.",
    };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Comfort check
// ---------------------------------------------------------------------------
export async function saveComfortAction(
  matchId: string,
  items: string[],
): Promise<{ ok: true; state: ComfortState } | { ok: false; message: string }> {
  if (
    !uuid.safeParse(matchId).success ||
    !Array.isArray(items) ||
    !items.every((i) => typeof i === "string" && isComfortKey(i))
  )
    return { ok: false, message: messageErrorText("invalid_items") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_comfort_check", {
    p_match_id: matchId,
    p_items: items,
  });
  if (error || !data)
    return {
      ok: false,
      message: fail(error?.message, "comfort check").message,
    };
  return { ok: true, state: data as unknown as ComfortState };
}

export async function comfortAction(
  matchId: string,
): Promise<ComfortState | null> {
  if (!uuid.safeParse(matchId).success) return null;
  return getComfort(matchId);
}

/** Server-checked signed link for one attachment (live updates arrive without one). */
export async function mediaUrlAction(path: string): Promise<string | null> {
  const user = await getSessionUser();
  if (!user || typeof path !== "string" || path.length > 300) return null;
  try {
    const admin = createServiceClient();
    const { data: allowed } = await admin.rpc("chat_media_allowed", {
      p_profile: user.id,
      p_path: path,
    });
    if (!allowed) return null;
    const { data } = await admin.storage
      .from(MEDIA_BUCKET)
      .createSignedUrl(path, 3600);
    return data?.signedUrl ?? null;
  } catch (e) {
    console.error("media link failed", e instanceof Error ? e.message : e);
    return null;
  }
}
