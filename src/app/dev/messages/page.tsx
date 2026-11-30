import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MemberNavView } from "@/features/member/member-nav";
import { Chat } from "@/features/messaging/components/chat";
import { ConversationList } from "@/features/messaging/components/conversation-list";
import { MessengerShell } from "@/features/messaging/components/messenger-shell";
import { buildOpeners } from "@/features/messaging/openers";
import type {
  ConversationSummary,
  DatePlan,
  Message,
  Reaction,
} from "@/features/messaging/types";

/** DEVELOPMENT ONLY: messaging components with sample data (no real people, no network). 404 in production. */
const ME = "00000000-0000-0000-0000-00000000000a";
const THEM = "00000000-0000-0000-0000-00000000000b";
const MATCH = "00000000-0000-0000-0000-0000000000c1";

// A tiny inline picture so the photo bubble renders offline.
const SAMPLE_PHOTO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#ebc9bd"/><circle cx="400" cy="300" r="160" fill="#a04f37"/></svg>',
  );

function sample(nowMs: number): Message[] {
  const at = (minsAgo: number) =>
    new Date(nowMs - minsAgo * 60_000).toISOString();
  const rows: (Partial<Message> & { sender_id: string; mins: number })[] = [];
  const add = (sender_id: string, mins: number, m: Partial<Message>) =>
    rows.push({ sender_id, mins, ...m });
  add(THEM, 60 * 26, { body: "Hi! Your blanket-fort prompt made me laugh." });
  add(ME, 60 * 26 - 5, {
    body: "Ha, thank you. It's a serious engineering discipline.",
  });
  add(THEM, 60 * 25, { body: "Load-bearing cushions?" });
  add(ME, 60 * 24, { body: "Only the finest. How's your week going?" });
  add(THEM, 60 * 23, {
    kind: "voice",
    media_path: "sample/voice.webm",
    media: {
      duration_ms: 14_000,
      waveform: Array.from(
        { length: 48 },
        (_, i) => 0.2 + 0.7 * Math.abs(Math.sin(i / 3)),
      ),
    },
  });
  add(THEM, 50, {
    kind: "photo",
    media_path: "sample/photo.webp",
    media: { width: 800, height: 600 },
    media_url: SAMPLE_PHOTO,
    body: "Today's fort",
  });
  add(ME, 45, {
    body: "That is a work of art",
    reply_to_id: "00000000-0000-0000-0000-000000000105",
  });
  add(THEM, 40, { body: "you're ugly lol jk" });
  add(THEM, 35, {
    body: "My cousin is stuck at the airport, can you send 5000 rupees on gpay?",
  });
  add(ME, 30, { body: "Hmm, I'd rather not.", unsent_at: null });
  add(ME, 20, { body: "", unsent_at: at(19) });
  add(THEM, 12, {
    body: "Fair! Chai and a film tonight?\n\nOr a walk on Sunday?",
  });
  return rows.map((r, i) => ({
    id: `00000000-0000-0000-0000-0000000001${String(i).padStart(2, "0")}`,
    match_id: MATCH,
    sender_id: r.sender_id,
    body: r.body ?? "",
    client_id: `00000000-0000-0000-0000-0000000002${String(i).padStart(2, "0")}`,
    created_at: at(r.mins),
    kind: r.kind ?? "text",
    reply_to_id: r.reply_to_id ?? null,
    media_path: r.media_path ?? null,
    media: r.media ?? null,
    media_url: r.media_url ?? null,
    unsent_at: r.unsent_at ?? null,
  }));
}

export default function DevMessagesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={null}>
      <Preview />
    </Suspense>
  );
}

async function Preview() {
  await connection();
  const now = new Date().getTime();
  const nowIso = new Date(now).toISOString();
  const messages = sample(now);
  const base = {
    verified: false,
    muted: false,
    hidden: false,
    lastKind: "text" as const,
  };
  const list: ConversationSummary[] = [
    {
      ...base,
      matchId: MATCH,
      otherId: THEM,
      name: "Sample A",
      photoUrl: null,
      verified: true,
      matchedAt: nowIso,
      lastMessageAt: messages.at(-1)!.created_at,
      preview: messages.at(-1)!.body,
      lastMine: false,
      unread: 1,
    },
    {
      ...base,
      matchId: "x1",
      otherId: "y1",
      name: "Sample B",
      photoUrl: null,
      matchedAt: nowIso,
      lastMessageAt: nowIso,
      preview: "Are you free on Sunday?",
      lastMine: true,
      unread: 0,
      muted: true,
    },
    {
      ...base,
      matchId: "x2",
      otherId: "y2",
      name: "Sample C",
      photoUrl: null,
      matchedAt: nowIso,
      lastMessageAt: null,
      preview: null,
      lastMine: false,
      unread: 0,
      lastKind: null,
    },
    {
      ...base,
      matchId: "x3",
      otherId: "y3",
      name: "Sample D",
      photoUrl: null,
      matchedAt: nowIso,
      lastMessageAt: nowIso,
      preview: "Voice note",
      lastMine: false,
      unread: 0,
      hidden: true,
      lastKind: "voice",
    },
  ];
  const reactions: Reaction[] = [
    { message_id: messages[2].id, profile_id: ME, emoji: "😂" },
    { message_id: messages[5].id, profile_id: ME, emoji: "🤗" },
  ];
  const plan: DatePlan = {
    id: "00000000-0000-0000-0000-0000000003aa",
    match_id: MATCH,
    proposed_by: THEM,
    place_name: "Blue Tokai, Bandra",
    place_address: "Pali Hill",
    starts_at: new Date(now + 3 * 86_400_000).toISOString(),
    note: "Coffee and a walk?",
    status: "proposed",
    responded_by: null,
    responded_at: null,
    created_at: nowIso,
  };
  return (
    <div className="min-h-dvh">
      <MemberNavView pathname="/app/matches" unread={1} />
      <main className="md:pl-60">
        <MessengerShell
          mode="chat"
          list={
            <ConversationList
              items={list}
              nowIso={nowIso}
              timeZone="Asia/Kolkata"
              activeId={MATCH}
            />
          }
          aside={
            <p className="text-sm text-mocha">
              Their profile appears here on wide screens.
            </p>
          }
        >
          <Chat
            matchId={MATCH}
            meId={ME}
            other={{
              id: THEM,
              name: "Sample A",
              photoUrl: null,
              age: 29,
              verified: true,
            }}
            initialMessages={messages}
            initialHasMore
            initialSeenAt={messages.at(-1)!.created_at}
            initialLastReadAt={messages.at(-2)!.created_at}
            initialReactions={reactions}
            initialState={{
              photos_unlocked: true,
              my_messages: 5,
              their_messages: 7,
              muted_until: null,
              hidden: false,
            }}
            initialPlan={plan}
            initialComfort={{ mine: null, other_answered: true, mutual: null }}
            openers={buildOpeners({
              display_name: "Sample A",
              prompts: [],
              interests: ["Baking"],
              affection: null,
            })}
            timeZone="Asia/Kolkata"
            nowIso={nowIso}
            live={false}
          />
        </MessengerShell>
      </main>
    </div>
  );
}
