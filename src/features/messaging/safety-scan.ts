/**
 * Light, private, on-device checks that power "Are you sure?" (before you send) and
 * "Does this bother you?" / scam alerts (on messages you receive). Nothing is blocked or
 * reported automatically: members stay in control. Pure functions, unit-tested.
 */

export type ContactKind =
  "phone" | "email" | "social" | "payment" | "money_request";

export type ScanResult = {
  /** Insulting, harassing or sexually explicit wording. */
  harmful: boolean;
  /** Signs of moving off Cubdles or asking for money (common in romance scams). */
  contact: ContactKind[];
};

// Words and phrases that commonly appear in abusive or unsolicited sexual messages (English + common
// Hinglish). Kept deliberately short and specific to avoid flagging ordinary affectionate talk.
const HARMFUL: RegExp[] = [
  /\b(bitch|slut|whore|cunt|retard|tranny|faggot|nigg(?:er|a))\w*/i,
  /\b(fuck\s*(you|off|u)|f\s*off|stfu|kill\s+(yo)?urself|kys)\b/i,
  /\b(send|show)\s+(me\s+)?(nudes?|pics?\s+of\s+your\s+(body|boobs|chest))\b/i,
  /\b(nudes?|dick\s*pics?|boobs|tits)\b/i,
  /\b(you('re| are)\s+(ugly|fat|worthless|disgusting|stupid))\b/i,
  /\b(randi|chutiya|madarchod|behenchod|bhosdi\w*|gaand\w*|harami)\b/i,
];

const PHONE = /(?:\+?\d[\s-]?){10,13}\b/;
const EMAIL = /\b[\w.+-]+@[\w-]+\.[\w.]{2,}\b/i;
const SOCIAL =
  /\b(whats\s?app|telegram|snap(chat)?|insta(gram)?|signal|wechat|kik|line\s+id|my\s+(number|insta|handle|id)\s+is|dm\s+me\s+on|add\s+me\s+on)\b/i;
// UPI ids look like name@bank (e.g. @okaxis, @ybl, @paytm), plus common payment apps.
const PAYMENT =
  /\b[\w.-]{2,}@(ok(axis|hdfcbank|icici|sbi)|ybl|ibl|axl|paytm|apl|upi|kotak|icici|sbi|hdfcbank|axisbank|freecharge)\b|\b(gpay|google\s+pay|phone\s?pe|paytm|upi|venmo|cash\s?app|paypal|zelle|western\s+union|gift\s+cards?|crypto|bitcoin|usdt|binance)\b/i;
const MONEY =
  /\b(send|lend|transfer|need|borrow|loan|wire|pay)\b[^.?!\n]{0,40}\b(money|rs\.?|rupees|₹|\$|dollars|amount|cash|fees?|emi|recharge)\b|\b(invest(ment)?|trading\s+(app|platform)|guaranteed\s+returns?|double\s+your\s+money)\b|\b(hospital|emergency|stuck\s+at\s+(the\s+)?airport|customs)\b[^.?!\n]{0,40}\b(money|pay|fees?)\b/i;

export function scanMessage(text: string): ScanResult {
  const t = text.normalize("NFKC");
  const contact: ContactKind[] = [];
  if (PHONE.test(t)) contact.push("phone");
  if (EMAIL.test(t) && !PAYMENT.test(t)) contact.push("email");
  if (SOCIAL.test(t)) contact.push("social");
  if (PAYMENT.test(t)) contact.push("payment");
  if (MONEY.test(t)) contact.push("money_request");
  return { harmful: HARMFUL.some((r) => r.test(t)), contact };
}

/** What to tell the receiver when a message looks like it moves off Cubdles or involves money. */
export function contactAlertText(
  kinds: ContactKind[],
  name: string,
): string | null {
  if (kinds.includes("money_request") || kinds.includes("payment"))
    return `Never send money, UPI payments, gift cards or crypto to someone you haven't met, however urgent ${name}'s story sounds. This is the most common dating scam.`;
  if (kinds.length)
    return `Take your time before moving to another app. Keeping chats on Cubdles means you can always report and block if something feels off.`;
  return null;
}
