import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ProfileView } from "@/features/discovery/components/profile-view";
import { PageSkeleton } from "@/features/member/page-header";
import { Chat } from "@/features/messaging/components/chat";
import { ConversationList } from "@/features/messaging/components/conversation-list";
import { MessengerShell } from "@/features/messaging/components/messenger-shell";
import {
  getConversation,
  getConversations,
  getMemberTimeZone,
} from "@/features/messaging/data";
import { buildOpeners } from "@/features/messaging/openers";
import { requireActiveMember } from "@/lib/auth/member";
import { serverEnv } from "@/lib/env.server";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Messages" };

export default function ConversationPage({
  params,
}: PageProps<"/app/matches/[matchId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Conversation params={params} />
    </Suspense>
  );
}

async function Conversation({
  params,
}: {
  params: PageProps<"/app/matches/[matchId]">["params"];
}) {
  const { matchId } = await params;
  if (!z.uuid().safeParse(matchId).success) notFound();
  const me = await requireActiveMember(`/app/matches/${matchId}`);
  const supabase = await createClient();
  const [conversation, timeZone, list, { data: privacy }] = await Promise.all([
    getConversation(matchId, me.id),
    getMemberTimeZone(me.id),
    getConversations(),
    supabase
      .from("privacy_settings")
      .select("show_online_status")
      .eq("profile_id", me.id)
      .maybeSingle(),
  ]);
  // Ended, blocked, or not yours: all look the same.
  if (!conversation) notFound();
  const { other } = conversation;
  const nowIso = new Date().toISOString();

  return (
    <MessengerShell
      mode="chat"
      list={
        <ConversationList
          items={list}
          nowIso={nowIso}
          timeZone={timeZone}
          activeId={matchId}
        />
      }
      aside={<ProfileView card={other} />}
    >
      <Chat
        key={matchId}
        matchId={matchId}
        meId={me.id}
        other={{
          id: other.id,
          name: other.display_name ?? "Your match",
          photoUrl: other.photos[0]?.url ?? null,
          age: other.age,
          verified: Boolean(other.verified),
        }}
        initialMessages={conversation.messages}
        initialHasMore={conversation.hasMore}
        initialSeenAt={conversation.seenAt}
        initialLastReadAt={conversation.lastReadAt}
        initialReactions={conversation.reactions}
        initialState={conversation.state}
        initialPlan={conversation.plan}
        initialComfort={conversation.comfort}
        initialPlanFeedback={conversation.planFeedback}
        openers={conversation.messages.length ? [] : buildOpeners(other)}
        gifsEnabled={Boolean(serverEnv.GIPHY_API_KEY)}
        timeZone={timeZone}
        nowIso={nowIso}
        shareOnline={privacy?.show_online_status ?? true}
      />
    </MessengerShell>
  );
}
