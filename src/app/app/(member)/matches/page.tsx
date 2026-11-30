import { Suspense } from "react";
import { PageSkeleton } from "@/features/member/page-header";
import { ConversationList } from "@/features/messaging/components/conversation-list";
import { LiveRefresh } from "@/features/messaging/components/live-refresh";
import { MessengerShell } from "@/features/messaging/components/messenger-shell";
import { getConversations, getMemberTimeZone } from "@/features/messaging/data";
import { requireActiveMember } from "@/lib/auth/member";

export const metadata = { title: "Matches" };

export default function MatchesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Matches />
    </Suspense>
  );
}

async function Matches() {
  const me = await requireActiveMember("/app/matches");
  const [items, timeZone] = await Promise.all([
    getConversations(),
    getMemberTimeZone(me.id),
  ]);
  return (
    <>
      <MessengerShell
        mode="list"
        list={
          <ConversationList
            items={items}
            nowIso={new Date().toISOString()}
            timeZone={timeZone}
          />
        }
      />
      <LiveRefresh />
    </>
  );
}
