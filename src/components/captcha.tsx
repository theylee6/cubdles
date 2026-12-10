"use client";

import { useEffect, useRef, useState } from "react";
import { publicEnv } from "@/lib/env";

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile_load_failed"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Cloudflare Turnstile bot check for auth forms. Renders nothing unless NEXT_PUBLIC_TURNSTILE_SITE_KEY
 * is set. Puts the token in a hidden "captchaToken" field; pass a new `resetKey` after each submit
 * (tokens are single use).
 */
export function Captcha({ resetKey }: { resetKey?: unknown }) {
  const siteKey = publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!siteKey || !box.current) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        widget.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          theme: "light",
          callback: (t: string) => setToken(t),
          "expired-callback": () => setToken(""),
          "error-callback": () => setToken(""),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (widget.current && resetKey !== undefined) {
      window.turnstile?.reset(widget.current);
      setToken("");
    }
  }, [resetKey]);

  if (!siteKey) return null;
  return (
    <div className="flex flex-col gap-1">
      <div ref={box} />
      <input type="hidden" name="captchaToken" value={token} />
      {failed ? (
        <p role="alert" className="text-sm text-alert">
          The security check didn&rsquo;t load. Check your connection and reload
          the page.
        </p>
      ) : null}
    </div>
  );
}
