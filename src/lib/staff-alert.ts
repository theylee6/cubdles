import "server-only";
import { after } from "next/server";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";

export type StaffAlert = {
  /** Short subject, e.g. "Urgent report: offline safety". No member names or message text. */
  subject: string;
  /** Plain lines for the body. Keep personal details out: staff open the admin page for those. */
  lines: string[];
  /** Admin path to open, e.g. "/admin/reports". */
  path: string;
};

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Emails the support inbox after the response is sent, so the member never waits on it.
 * Does nothing when email or a support address isn't configured; failures are logged, never shown.
 */
export function alertStaff(alert: StaffAlert): void {
  const to = publicEnv.NEXT_PUBLIC_SUPPORT_EMAIL;
  if (!to || !isEmailConfigured()) return;
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}${alert.path}`;
  after(async () => {
    try {
      await sendEmail({
        to,
        subject: `[Cubdles staff] ${alert.subject}`,
        text: [...alert.lines, "", `Open: ${url}`].join("\n"),
        html: `${alert.lines.map((l) => `<p>${escape(l)}</p>`).join("")}<p><a href="${escape(url)}">Open in Cubdles admin</a></p>`,
      });
    } catch (e) {
      console.error(
        "staff alert failed",
        e instanceof Error ? e.message.slice(0, 120) : "unknown",
      );
    }
  });
}
