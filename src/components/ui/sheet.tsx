"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Modal sheet on the native <dialog> (focus trap, Esc, backdrop for free). Slides up from the
 * bottom on phones and sits centred on larger screens. Controlled: pass `open` and `onClose`.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  className,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        "mx-auto mb-0 mt-auto max-h-[88dvh] w-full max-w-full overflow-y-auto rounded-t-[var(--radius-sheet)] bg-cream p-0 text-cocoa shadow-[var(--shadow-float)] backdrop:bg-cocoa/40 backdrop:backdrop-blur-sm sm:m-auto sm:rounded-[var(--radius-sheet)]",
        wide ? "sm:w-[min(94vw,640px)]" : "sm:w-[min(94vw,460px)]",
        className,
      )}
    >
      {open ? (
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id={titleId} className="text-2xl">
                {title}
              </h2>
              {description ? (
                <div className="text-sm text-mocha">{description}</div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 -mt-1 rounded-full p-2 text-mocha hover:bg-linen"
              aria-label="Close"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

/** Small dropdown menu anchored to its trigger; closes on outside click, Escape or choosing an item. */
export function Menu({
  label,
  trigger,
  items,
  align = "end",
}: {
  label: string;
  trigger: ReactNode;
  items: {
    label: string;
    icon?: ReactNode;
    onSelect: () => void;
    tone?: "danger";
    hidden?: boolean;
  }[];
  align?: "start" | "end";
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current;
      if (!d?.open) return;
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !d.contains(e.target as Node)
      )
        d.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={ref} className="relative">
      <summary
        aria-label={label}
        className="grid size-10 cursor-pointer list-none place-items-center rounded-full text-mocha hover:bg-linen [&::-webkit-details-marker]:hidden"
      >
        {trigger}
      </summary>
      <div
        role="menu"
        className={cn(
          "absolute top-11 z-50 min-w-56 overflow-hidden rounded-2xl bg-cream py-1.5 shadow-[var(--shadow-float)] ring-1 ring-oat",
          align === "end" ? "right-0" : "left-0",
        )}
      >
        {items
          .filter((i) => !i.hidden)
          .map((i) => (
            <button
              key={i.label}
              type="button"
              role="menuitem"
              onClick={() => {
                if (ref.current) ref.current.open = false;
                i.onSelect();
              }}
              className={cn(
                "flex w-full items-center gap-3 px-4 py-2.5 text-left text-[15px] hover:bg-linen",
                i.tone === "danger" ? "text-alert" : "text-cocoa",
              )}
            >
              {i.icon}
              {i.label}
            </button>
          ))}
      </div>
    </details>
  );
}
