export type MessageKind = "text" | "voice" | "photo" | "gif";

export type VoiceMedia = { duration_ms: number; waveform: number[] };
export type PhotoMedia = { width: number; height: number };
export type GifMedia = {
  url: string;
  width: number;
  height: number;
  title?: string;
};

export type Message = {
  id: string;
  match_id: string;
  sender_id: string;
  body: string;
  client_id: string;
  created_at: string;
  kind: MessageKind;
  reply_to_id: string | null;
  media_path: string | null;
  media: VoiceMedia | PhotoMedia | GifMedia | Record<string, unknown> | null;
  unsent_at: string | null;
  /** Short-lived signed link for voice/photo, added on the server. */
  media_url?: string | null;
};

/** A message as the chat screen holds it: confirmed by the server, or still on its way. */
export type ChatMessage = Message & {
  status: "sent" | "sending" | "failed";
  /** Local file preview while uploading. */
  local_url?: string | null;
};

export type Reaction = {
  message_id: string;
  profile_id: string;
  emoji: string;
};

export const REACTIONS = ["❤️", "🤗", "😂", "😮", "🥺", "🔥", "👍"] as const;
export type ReactionEmoji = (typeof REACTIONS)[number];

export type ConversationSummary = {
  matchId: string;
  otherId: string;
  name: string;
  photoUrl: string | null;
  verified: boolean;
  matchedAt: string;
  lastMessageAt: string | null;
  preview: string | null;
  lastMine: boolean;
  lastKind: MessageKind | null;
  unread: number;
  muted: boolean;
  hidden: boolean;
};

export type ChatState = {
  photos_unlocked: boolean;
  my_messages: number;
  their_messages: number;
  muted_until: string | null;
  hidden: boolean;
};

export type DatePlan = {
  id: string;
  match_id: string;
  proposed_by: string;
  place_name: string;
  place_address: string | null;
  starts_at: string;
  note: string | null;
  status: "proposed" | "confirmed" | "declined" | "cancelled";
  responded_by: string | null;
  responded_at: string | null;
  created_at: string;
};

export type DateFeedback = {
  outcome: "met" | "no_show" | "rescheduled" | "cancelled";
  rating: "great" | "good" | "not_for_me" | null;
  felt_safe: boolean | null;
};

export type ComfortState = {
  mine: string[] | null;
  other_answered: boolean;
  mutual: string[] | null;
};

export type SendResult =
  { ok: true; message: Message } | { ok: false; code: string; message: string };

export const MESSAGE_COLUMNS =
  "id, match_id, sender_id, body, client_id, created_at, kind, reply_to_id, media_path, media, unsent_at" as const;
