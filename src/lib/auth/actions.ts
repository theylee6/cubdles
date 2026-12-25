"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { isSupabaseConfigured, publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { LIMITS, allow, clientIp } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/utils";
import { z } from "zod";
import { isWeakPassword, weakPasswordMessage } from "@/lib/auth/password-errors";
import {
  type FormState,
  fieldErrors,
  newPasswordSchema,
  passwordSchema,
  resetRequestSchema,
  signInSchema,
  signUpSchema,
} from "./schemas";

/** Turnstile token from the form, if the bot check is switched on (see components/captcha.tsx). */
function captchaToken(form: FormData): string | undefined {
  const t = form.get("captchaToken");
  return typeof t === "string" && t ? t : undefined;
}
const CAPTCHA_FAILED = "Please complete the security check, then try again.";
const isCaptchaError = (e: { message?: string } | null) =>
  !!e?.message && /captcha/i.test(e.message);

const TOO_MANY: FormState = {
  ok: false,
  message: "Too many attempts. Please wait a few minutes and try again.",
};

const NOT_CONFIGURED: FormState = {
  ok: false,
  message:
    "Accounts aren't switched on yet: this site isn't connected to its database. Please try again later.",
};

async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : publicEnv.NEXT_PUBLIC_SITE_URL;
}

export async function signUpAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: fieldErrors(parsed.error),
      values: { email: raw.email ?? "" },
    };
  }
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  if (!(await allow(LIMITS.signUpIp, await clientIp()))) return TOO_MANY;

  const supabase = await createClient();
  const origin = await siteOrigin();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/confirm?next=/app`,
      captchaToken: captchaToken(formData),
    },
  });

  if (error) {
    // Don't reveal whether an email is already registered.
    if (isWeakPassword(error)) {
      return {
        ok: false,
        errors: { password: weakPasswordMessage(error) },
        values: { email: parsed.data.email },
      };
    }
    if (error.status === 429) {
      return {
        ok: false,
        message: "Too many attempts. Please wait a minute and try again.",
      };
    }
    if (isCaptchaError(error))
      return {
        ok: false,
        message: CAPTCHA_FAILED,
        values: { email: parsed.data.email },
      };
    console.error("signUp failed", error.code, error.status);
    return {
      ok: false,
      message: "We couldn't create your account just now. Please try again.",
    };
  }

  return {
    ok: true,
    message: `We've sent a confirmation link to ${parsed.data.email}. Open it on this device to continue.`,
  };
}

export async function signInAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: fieldErrors(parsed.error),
      values: { email: raw.email ?? "" },
    };
  }
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const [ipOk, emailOk] = await Promise.all([
    allow(LIMITS.signInIp, await clientIp()),
    allow(LIMITS.signInEmail, parsed.data.email),
  ]);
  if (!ipOk || !emailOk)
    return { ...TOO_MANY, values: { email: parsed.data.email } };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    ...parsed.data,
    options: { captchaToken: captchaToken(formData) },
  });
  if (isCaptchaError(error))
    return {
      ok: false,
      message: CAPTCHA_FAILED,
      values: { email: parsed.data.email },
    };
  if (error) {
    if (error.code === "email_not_confirmed") {
      return {
        ok: false,
        message:
          "Please confirm your email first — check your inbox for our link.",
        values: { email: parsed.data.email },
      };
    }
    if (error.status === 429) {
      return {
        ok: false,
        message: "Too many attempts. Please wait a minute and try again.",
      };
    }
    return {
      ok: false,
      message: "That email and password don't match.",
      values: { email: parsed.data.email },
    };
  }

  redirect(safeNextPath(raw.next));
}

export async function oauthAction(formData: FormData): Promise<void> {
  const provider = formData.get("provider");
  if (provider !== "google" && provider !== "apple")
    redirect("/login?error=provider");
  if (!publicEnv.NEXT_PUBLIC_AUTH_PROVIDERS.includes(provider))
    redirect(`/login?error=${provider}_unavailable`);
  if (!isSupabaseConfigured()) redirect("/login?error=not_configured");

  const supabase = await createClient();
  const origin = await siteOrigin();
  const next = safeNextPath(formData.get("next"));
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data.url) redirect(`/login?error=${provider}_unavailable`);
  redirect(data.url);
}

export async function requestPasswordResetAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = resetRequestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  if (!(await allow(LIMITS.resetIp, await clientIp()))) return TOO_MANY;

  const supabase = await createClient();
  const origin = await siteOrigin();
  const { error: resetError } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    {
      redirectTo: `${origin}/auth/confirm?next=/reset-password/new`,
      captchaToken: captchaToken(formData),
    },
  );
  if (isCaptchaError(resetError)) return { ok: false, message: CAPTCHA_FAILED };
  // Same answer whether or not the account exists.
  return {
    ok: true,
    message: "If that email has an account, a reset link is on its way.",
  };
}

export async function updatePasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) {
    return {
      ok: false,
      message: "Your reset link has expired. Please request a new one.",
    };
  }
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error)
    return {
      ok: false,
      message:
        error.code === "same_password"
          ? "Please choose a new password."
          : isWeakPassword(error)
            ? weakPasswordMessage(error)
            : "We couldn't update your password. Please try again.",
    };
  redirect("/app");
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}

// ---------------------------------------------------------------------------
// Account security (signed in)
// ---------------------------------------------------------------------------
export type AccountChangeState = {
  ok?: boolean;
  error?: string;
  message?: string;
};

const changePasswordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password."),
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ["confirm"],
    message: "Those passwords don't match.",
  })
  .refine((v) => v.password !== v.current, {
    path: ["password"],
    message: "Choose a password you haven't used here.",
  });

/** Change password: confirm the current one first, so an unlocked phone isn't enough to take over an account. */
export async function changePasswordAction(
  _: AccountChangeState,
  form: FormData,
): Promise<AccountChangeState> {
  const parsed = changePasswordSchema.safeParse({
    current: form.get("current"),
    password: form.get("password"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const email = auth.user?.email;
  if (!email) return { error: "Please log in again." };
  if (!(await allow(LIMITS.accountChangeUser, auth.user!.id)))
    return { error: "Too many attempts. Please wait a while and try again." };
  const check = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.current,
    options: { captchaToken: captchaToken(form) },
  });
  if (isCaptchaError(check.error)) return { error: CAPTCHA_FAILED };
  if (check.error) return { error: "Your current password isn't right." };
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    console.error("password change failed", error.code);
    return {
      error:
        isWeakPassword(error)
          ? weakPasswordMessage(error)
          : "We couldn't change your password. Please try again.",
    };
  }
  return { ok: true, message: "Password changed." };
}

const changeEmailSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
});

/** Change email: Supabase sends a confirmation link; nothing changes until it's clicked. */
export async function changeEmailAction(
  _: AccountChangeState,
  form: FormData,
): Promise<AccountChangeState> {
  const parsed = changeEmailSchema.safeParse({
    email: String(form.get("email") ?? "")
      .trim()
      .toLowerCase(),
  });
  if (!parsed.success)
    return {
      error: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Please log in again." };
  if (auth.user.email?.toLowerCase() === parsed.data.email)
    return { error: "That's already your email." };
  if (!(await allow(LIMITS.accountChangeUser, auth.user.id)))
    return { error: "Too many attempts. Please wait a while and try again." };
  const origin = await siteOrigin();
  const { error } = await supabase.auth.updateUser(
    { email: parsed.data.email },
    { emailRedirectTo: `${origin}/auth/confirm?next=/app/settings` },
  );
  if (error) {
    console.error("email change failed", error.code);
    return {
      error:
        error.code === "email_exists"
          ? "That email is already used by another account."
          : "We couldn't start the change. Please try again.",
    };
  }
  return {
    ok: true,
    message: `Check ${parsed.data.email} (and your current inbox) for a link to confirm the change.`,
  };
}
