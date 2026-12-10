"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { submitAppealAction, type AppealState } from "./appeal-actions";

/** "Ask us to look again" on the account-status page. */
export function AppealForm({ openSince }: { openSince: string | null }) {
  const [state, action, pending] = useActionState<AppealState, FormData>(
    submitAppealAction,
    {},
  );
  if (openSince || state.ok)
    return (
      <p role="status" className="rounded-2xl bg-linen px-4 py-3 text-sm">
        We have your appeal. A person will review it and reply by email, usually
        within 15 days.
      </p>
    );
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="appeal" className="text-sm font-medium">
        Ask us to look again
      </label>
      <textarea
        id="appeal"
        name="message"
        rows={4}
        minLength={10}
        maxLength={2000}
        required
        placeholder="What happened, and why you think we got it wrong."
        className="rounded-2xl bg-cream px-4 py-3 text-[15px] ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay"
      />
      {state.error ? (
        <p role="alert" className="text-sm text-alert">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Sending…" : "Send appeal"}
      </Button>
    </form>
  );
}
