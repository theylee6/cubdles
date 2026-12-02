"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setContactStatusAction, setMemberStatusAction } from "../actions";

/** Suspend / ban / restore with a required reason. */
export function MemberStatusForm({
  memberId,
  status,
}: {
  memberId: string;
  status: string;
}) {
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function run(next: "active" | "suspended" | "banned") {
    start(async () => {
      const r = await setMemberStatusAction(memberId, next, reason);
      setMsg(r.message ?? null);
      if (r.ok) setReason("");
    });
  }
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="reason" className="text-sm font-medium">
        Reason (shown in the audit log)
      </label>
      <textarea
        id="reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        maxLength={300}
        className="rounded-2xl bg-cream px-4 py-2 text-[15px] ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
      />
      <div className="flex flex-wrap gap-2">
        {status !== "active" ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => run("active")}
          >
            Restore
          </Button>
        ) : null}
        {status !== "suspended" ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => run("suspended")}
          >
            Suspend
          </Button>
        ) : null}
        {status !== "banned" ? (
          <Button size="sm" disabled={pending} onClick={() => run("banned")}>
            Ban
          </Button>
        ) : null}
      </div>
      {msg ? (
        <p role="status" className="text-sm text-mocha">
          {msg}
        </p>
      ) : null}
    </div>
  );
}

export function ContactStatusButtons({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const set = (s: "open" | "closed" | "new") =>
    start(async () => {
      const r = await setContactStatusAction(id, s);
      if (r.ok) setDone(s);
    });
  const current = done ?? status;
  return (
    <div className="flex gap-2">
      {current !== "open" ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => set("open")}
        >
          Mark in progress
        </Button>
      ) : null}
      {current !== "closed" ? (
        <Button size="sm" disabled={pending} onClick={() => set("closed")}>
          Close
        </Button>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => set("new")}
        >
          Reopen
        </Button>
      )}
    </div>
  );
}
