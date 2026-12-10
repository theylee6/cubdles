"use client";

import { useActionState } from "react";
import { Captcha } from "@/components/captcha";
import { Button } from "@/components/ui/button";
import {
  changeEmailAction,
  changePasswordAction,
  type AccountChangeState,
} from "@/lib/auth/actions";

const field =
  "min-h-11 rounded-2xl bg-cream px-4 text-[15px] ring-1 ring-oat outline-none focus:ring-2 focus:ring-clay";

function Status({ state }: { state: AccountChangeState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm text-alert">
        {state.error}
      </p>
    );
  if (state.ok)
    return (
      <p role="status" className="text-sm text-cocoa">
        {state.message}
      </p>
    );
  return null;
}

/** Change email and password (Settings → Account). */
export function AccountSecurity({ email }: { email: string | null }) {
  const [pw, pwAction, pwPending] = useActionState(changePasswordAction, {});
  const [em, emAction, emPending] = useActionState(changeEmailAction, {});
  return (
    <div className="flex flex-col gap-6">
      <form action={emAction} className="flex flex-col gap-2">
        <label htmlFor="new-email" className="text-sm font-medium">
          Email address{" "}
          <span className="font-normal text-mocha">
            (now {email ?? "not set"})
          </span>
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="new-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="New email"
            className={`${field} flex-1`}
          />
          <Button type="submit" variant="secondary" disabled={emPending}>
            {emPending ? "Sending…" : "Change email"}
          </Button>
        </div>
        <Status state={em} />
      </form>
      <form action={pwAction} className="flex flex-col gap-2">
        <p className="text-sm font-medium">Password</p>
        <label className="sr-only" htmlFor="current-password">
          Current password
        </label>
        <input
          id="current-password"
          name="current"
          type="password"
          autoComplete="current-password"
          required
          placeholder="Current password"
          className={field}
        />
        <label className="sr-only" htmlFor="new-password">
          New password
        </label>
        <input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          placeholder="New password (10+ characters, a letter and a number)"
          className={field}
        />
        <label className="sr-only" htmlFor="confirm-password">
          Confirm new password
        </label>
        <input
          id="confirm-password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          placeholder="Confirm new password"
          className={field}
        />
        <Captcha resetKey={pw} />
        <Button
          type="submit"
          variant="secondary"
          disabled={pwPending}
          className="self-start"
        >
          {pwPending ? "Changing…" : "Change password"}
        </Button>
        <Status state={pw} />
      </form>
    </div>
  );
}
