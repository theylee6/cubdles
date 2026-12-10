import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/lib/supabase/database.types";

const SIGNED_TTL = 60 * 10;
type Client = Awaited<ReturnType<typeof createClient>>;

async function sign(
  supabase: Client,
  paths: string[],
  bucket = "profile-photos",
): Promise<Map<string, string>> {
  if (!paths.length) return new Map();
  const { data } = await supabase.storage
    .from(bucket)
    .createSignedUrls(paths, SIGNED_TTL);
  return new Map(
    (data ?? []).flatMap((d) =>
      d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [],
    ),
  );
}

export type QueueCounts = {
  pendingPhotos: number;
  openReports: number;
  urgentReports: number;
};

export async function getQueueCounts(): Promise<QueueCounts> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("staff_queue_counts");
  const c = z
    .object({
      pending_photos: z.number(),
      open_reports: z.number(),
      urgent_reports: z.number(),
    })
    .safeParse(data);
  return c.success
    ? {
        pendingPhotos: c.data.pending_photos,
        openReports: c.data.open_reports,
        urgentReports: c.data.urgent_reports,
      }
    : { pendingPhotos: 0, openReports: 0, urgentReports: 0 };
}

export type PendingPhoto = {
  id: string;
  profileId: string;
  name: string;
  profileStatus: string;
  uploadedAt: string;
  position: number;
  url: string | null;
};

export async function getPendingPhotos(): Promise<PendingPhoto[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("staff_pending_photos", { p_limit: 60 });
  const rows = data ?? [];
  const urls = await sign(
    supabase,
    rows.map((r) => r.storage_path),
  );
  return rows.map((r) => ({
    id: r.photo_id,
    profileId: r.profile_id,
    name: r.display_name ?? "(no name yet)",
    profileStatus: r.profile_status,
    uploadedAt: r.uploaded_at,
    position: r.photo_position,
    url: urls.get(r.storage_path) ?? null,
  }));
}

export type ReportRow = NonNullable<
  Awaited<ReturnType<typeof listReports>>
>[number];

export async function listReports(status: Enums<"report_status">) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("staff_list_reports", {
    p_status: status,
    p_limit: 200,
  });
  return data ?? [];
}

const detailSchema = z.object({
  report: z.object({
    id: z.string(),
    reason: z.string(),
    details: z.string().nullable(),
    priority: z.string(),
    status: z.string(),
    action: z.string().nullable(),
    resolution: z.string().nullable(),
    created_at: z.string(),
    reviewed_at: z.string().nullable(),
    match_id: z.string().nullable(),
    message_id: z.string().nullable(),
    reporter_id: z.string().nullable(),
    reported_id: z.string().nullable(),
  }),
  reported: z
    .object({
      id: z.string(),
      name: z.string().nullable(),
      status: z.string(),
      status_reason: z.string().nullable(),
      joined_at: z.string(),
      country_code: z.string().nullable(),
    })
    .nullable(),
  reporter: z
    .object({ id: z.string(), name: z.string().nullable(), status: z.string() })
    .nullable(),
  history: z.array(
    z.object({
      reason: z.string(),
      status: z.string(),
      created_at: z.string(),
    }),
  ),
  photos: z.array(
    z.object({ id: z.string(), path: z.string(), status: z.string() }),
  ),
  messages: z.array(
    z.object({
      id: z.string(),
      sender_id: z.string(),
      body: z.string(),
      created_at: z.string(),
      kind: z.enum(["text", "voice", "photo", "gif"]).default("text"),
      media_path: z.string().nullable().optional(),
      media: z.record(z.string(), z.unknown()).nullable().optional(),
      unsent: z.boolean().optional(),
    }),
  ),
});

export type ReportDetail = z.infer<typeof detailSchema> & {
  photoUrls: Record<string, string>;
  /** Signed links for chat attachments (voice notes, photos), keyed by storage path. */
  mediaUrls: Record<string, string>;
};

/** Full context for one report. Opening it is recorded in the audit log by the database. */
export async function getReportDetail(
  id: string,
): Promise<ReportDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_report_detail", {
    p_report: id,
  });
  if (error) return null;
  const parsed = detailSchema.safeParse(data);
  if (!parsed.success) {
    console.error(
      "staff_report_detail: unexpected shape",
      parsed.error.issues[0]?.path,
    );
    return null;
  }
  const urls = await sign(
    supabase,
    parsed.data.photos.map((p) => p.path),
  );
  const media = await sign(
    supabase,
    parsed.data.messages.flatMap((m) => (m.media_path ? [m.media_path] : [])),
    "chat-media",
  );
  return {
    ...parsed.data,
    photoUrls: Object.fromEntries(urls),
    mediaUrls: Object.fromEntries(media),
  };
}

export type PendingVerification = {
  id: string;
  profileId: string;
  name: string;
  pose: string;
  selfieUrl: string | null;
  photoUrls: string[];
  submittedAt: string;
};

export async function getPendingVerifications(): Promise<
  PendingVerification[]
> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("staff_pending_verifications", {
    p_limit: 50,
  });
  const rows = data ?? [];
  const selfiePaths = rows.flatMap((r) =>
    r.selfie_path ? [r.selfie_path] : [],
  );
  const { data: selfies } = selfiePaths.length
    ? await supabase.storage
        .from("verification-selfies")
        .createSignedUrls(selfiePaths, SIGNED_TTL)
    : { data: [] };
  const selfieUrls = new Map(
    (selfies ?? []).flatMap((d) =>
      d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [],
    ),
  );
  const photoUrls = await sign(
    supabase,
    rows.flatMap((r) => r.photo_paths ?? []),
  );
  return rows.map((r) => ({
    id: r.request_id,
    profileId: r.profile_id,
    name: r.display_name ?? "(no name)",
    pose: r.pose,
    selfieUrl: r.selfie_path ? (selfieUrls.get(r.selfie_path) ?? null) : null,
    photoUrls: (r.photo_paths ?? []).flatMap((p) =>
      photoUrls.get(p) ? [photoUrls.get(p)!] : [],
    ),
    submittedAt: r.submitted_at,
  }));
}

// ---------------------------------------------------------------------------
// Members, watchlist, support inbox
// ---------------------------------------------------------------------------
export type MemberRow = {
  id: string;
  display_name: string | null;
  email: string | null;
  status: string;
  status_reason: string | null;
  created_at: string;
  last_active_at: string | null;
  verified: boolean;
  approved_photos: number;
  open_reports: number;
};

export async function searchMembers(query: string): Promise<MemberRow[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("staff_search_members", {
    p_query: q,
    p_limit: 50,
  });
  return (data ?? []) as MemberRow[];
}

export type Signal = { code: string; weight: number; count: number };

export const SIGNAL_LABELS: Record<string, string> = {
  open_reports: "Open reports",
  blocked_by_many: "Blocked by 3+ people in 30 days",
  contact_or_money_pattern: "Phone/UPI/money talk in 3+ chats this week",
  no_show_reports: "2+ dates said they didn't show",
  felt_unsafe_after_date: "A date said they didn't feel safe",
  like_flood_24h: "80+ likes in 24 hours",
  new_account_high_activity: "New account with heavy liking",
};

export type MemberDetail = {
  id: string;
  name: string | null;
  email: string | null;
  status: string;
  status_reason: string | null;
  created_at: string;
  last_active_at: string | null;
  verified: boolean;
  country_code: string | null;
  city: string | null;
  intention: string | null;
  email_confirmed: boolean;
  photos: { id: string; path: string; status: string }[];
  reports: { id: string; reason: string; status: string; created_at: string }[];
  reports_made: number;
  blocked_by: number;
  matches: number;
  messages_7d: number;
  likes_24h: number;
  signals: Signal[];
  history: {
    action: string;
    after: Record<string, unknown> | null;
    created_at: string;
  }[];
  photoUrls: Record<string, string>;
};

/** Opening a member's record is audited by the database. */
export async function getMemberDetail(
  id: string,
): Promise<MemberDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_member_detail", {
    p_id: id,
  });
  if (error || !data) return null;
  const d = data as unknown as Omit<MemberDetail, "photoUrls">;
  const urls = await sign(
    supabase,
    d.photos.map((p) => p.path),
  );
  return { ...d, photoUrls: Object.fromEntries(urls) };
}

export type WatchRow = {
  id: string;
  display_name: string | null;
  status: string;
  created_at: string;
  score: number;
  signals: Signal[];
};

export async function getWatchlist(): Promise<WatchRow[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("staff_watchlist", { p_limit: 100 });
  return (data ?? []) as unknown as WatchRow[];
}

export type ContactRow = {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: string;
  user_id: string | null;
  created_at: string;
};

export async function getContactMessages(
  status: "new" | "open" | "closed",
): Promise<ContactRow[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("staff_contact_messages", {
    p_status: status,
    p_limit: 200,
  });
  if (error) return null;
  return (data ?? []) as ContactRow[];
}
