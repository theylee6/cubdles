"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { alertStaff } from "@/lib/staff-alert";
import { createClient } from "@/lib/supabase/server";

export type AppealState = { ok?: boolean; error?: string };

const schema = z
  .string()
  .trim()
  .min(10, "Tell us a little more (at least 10 characters).")
  .max(2000, "Please keep it under 2,000 characters.");

const ERRORS: Record<string, string> = {
  too_short: "Tell us a little more (at least 10 characters).",
  too_long: "Please keep it under 2,000 characters.",
  already_open: "We already have your appeal. We'll reply by email.",
  not_restricted: "Your account isn't on hold, so there's nothing to appeal.",
  rate_limited: "Please wait a while before sending another message.",
};

/** A suspended or banned member asks for a decision to be reviewed. Goes to the support inbox. */
export async function submitAppealAction(
  _prev: AppealState,
  formData: FormData,
): Promise<AppealState> {
  const parsed = schema.safeParse(formData.get("message") ?? "");
  if (!parsed.success)
    return {
      error: parsed.error.issues[0]?.message ?? "Please check the form.",
    };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_appeal", {
    p_message: parsed.data,
  });
  if (error) {
    const key = Object.keys(ERRORS).find((k) => error.message.includes(k));
    if (!key) console.error("submit_appeal failed", error.code);
    return { error: key ? ERRORS[key] : "That didn't send. Please try again." };
  }
  alertStaff({
    subject: "New appeal",
    lines: [
      "A suspended or banned member has appealed.",
      "Acknowledge within 24 hours and decide within 15 days.",
    ],
    path: "/admin/support",
  });
  revalidatePath("/app/account-status");
  return { ok: true };
}
