/**
 * Plain-language messages for Supabase's `weak_password` error.
 * With leaked-password protection on (Supabase Pro), `reasons` includes "pwned"
 * when the password appears in a known data breach (Have I Been Pwned).
 */
type MaybeWeak = { code?: string; reasons?: unknown } | null | undefined;

export function isWeakPassword(error: MaybeWeak): boolean {
  return error?.code === "weak_password";
}

export function weakPasswordMessage(error: MaybeWeak): string {
  const reasons = Array.isArray(error?.reasons) ? error.reasons : [];
  if (reasons.includes("pwned")) {
    return "This password has appeared in a data breach on another site. Please choose a different one.";
  }
  if (reasons.includes("length")) {
    return "That password is too short. Please choose a longer one.";
  }
  return "Choose a stronger password: mix letters, numbers and symbols.";
}
