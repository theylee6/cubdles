import { describe, expect, it } from "vitest";
import { fraudBanEmail, matchEmail, messageEmail } from "@/features/notifications/templates";

describe("email templates", () => {
  it("match email names the match and offers an unsubscribe link", () => {
    const e = matchEmail({ recipient: "Wen", other: "Xav", url: "https://cubdles.com/app/matches/1", unsubscribeUrl: "https://cubdles.com/unsubscribe?x" });
    expect(e.subject).toBe("You matched with Xav on Cubdles");
    expect(e.html).toContain("https://cubdles.com/unsubscribe?x");
    expect(e.text).toContain("Turn off match emails");
  });
  it("message emails never include message content", () => {
    const e = messageEmail({ recipient: "Wen", other: "Xav", url: "u", unsubscribeUrl: "x" });
    expect(e.subject).toBe("Xav sent you a message");
    expect(e.text).not.toMatch(/said|wrote:/);
  });
  it("escapes names in HTML", () => {
    const e = matchEmail({ recipient: "<b>", other: "<script>alert(1)</script>", url: "u", unsubscribeUrl: "x" });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
  });
  it("fraud-ban email carries every item 15 U.S.C. 45g requires", () => {
    const e = fraudBanEmail({
      recipient: "Rhea",
      bannedName: "Sam",
      lastContact: "2026-11-20T10:00:00Z",
      timeZone: "Asia/Kolkata",
      safetyUrl: "https://cubdles.com/safety",
      ftcUrl: "https://consumer.ftc.gov/articles/what-know-about-romance-scams",
      contact: "help@cubdles.com",
    });
    expect(e.text).toContain("Sam"); // who
    expect(e.text).toMatch(/20 November 2026 at 15:30/); // when, in the member's time zone
    expect(e.text).toMatch(/false identity/i);
    expect(e.text).toMatch(/never send money/i);
    expect(e.text).toContain("consumer.ftc.gov");
    expect(e.text).toContain("help@cubdles.com");
  });
});

describe("push payloads", () => {
  it("never include message content and deep-link to the chat", async () => {
    const { pushPayload } = await import("@/features/notifications/templates");
    const p = pushPayload({ kind: "message", other_name: "Xav", ref_id: "m1" });
    expect(p).toEqual({ title: "Xav", body: "Sent you a message", url: "/app/matches/m1", tag: "chat-m1" });
    expect(pushPayload({ kind: "fraud_ban", other_name: "Sam", ref_id: "n1" }).title).toMatch(/safety/i);
  });
});

describe("new notification kinds", () => {
  it("likes digests count without naming anyone", async () => {
    const { likesEmail, pushPayload } = await import("@/features/notifications/templates");
    const e = likesEmail({ recipient: "Asha", count: 3, url: "https://x/app/likes", unsubscribeUrl: "https://x/u" });
    expect(e.subject).toBe("3 people like you on Cubdles");
    expect(e.text).toContain("https://x/u");
    const one = pushPayload({ kind: "likes", other_name: "1", ref_id: "r" });
    expect(one.title).toBe("Someone likes you");
    expect(one.url).toBe("/app/likes");
  });
  it("date notices link to the chat and escape names", async () => {
    const { dateEmail, pushPayload } = await import("@/features/notifications/templates");
    const e = dateEmail({ kind: "date_proposed", recipient: "A", other: "<b>Sam</b>", url: "https://x/app/matches/m", unsubscribeUrl: "https://x/u" });
    expect(e.subject).toBe("<b>Sam</b> suggested a date");
    expect(e.html).not.toContain("<b>Sam</b>");
    expect(pushPayload({ kind: "date_confirmed", other_name: "Sam", ref_id: "m" }).url).toBe("/app/matches/m");
  });
  it("photo review notices explain what happened", async () => {
    const { photoReviewEmail, pushPayload } = await import("@/features/notifications/templates");
    expect(photoReviewEmail({ kind: "profile_live", recipient: null, url: "u" }).subject).toBe("Your profile is live");
    expect(pushPayload({ kind: "photo_rejected", other_name: null, ref_id: "p" }).url).toBe("/app/me/edit/photos");
  });
});
