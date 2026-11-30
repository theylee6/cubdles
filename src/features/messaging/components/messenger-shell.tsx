import type { ReactNode } from "react";
import { MessagesSquare } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Messenger layout. Phones: the list is a normal page and a chat is full-screen (over the tab bar).
 * Desktop: list | chat | their profile, filling the space beside the side navigation.
 */
export function MessengerShell({
  mode,
  list,
  children,
  aside,
}: {
  mode: "list" | "chat";
  list: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "bg-cream",
        mode === "chat"
          ? "fixed inset-0 z-40 md:left-60 lg:grid lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)_21rem]"
          : "-mx-4 -my-6 sm:-mx-6 lg:fixed lg:inset-0 lg:left-60 lg:z-30 lg:mx-0 lg:my-0 lg:grid lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[22rem_minmax(0,1fr)]",
      )}
    >
      <aside
        aria-label="Your matches"
        className={cn(
          "min-h-0 overflow-y-auto border-oat lg:border-r",
          mode === "chat" ? "hidden lg:block" : "block",
        )}
      >
        <h1 className="px-4 pt-5 text-3xl lg:pt-6">Matches</h1>
        {list}
      </aside>
      {mode === "chat" ? (
        <div className="flex h-dvh min-h-0 flex-col lg:h-auto">{children}</div>
      ) : (
        <div className="hidden min-h-0 flex-col items-center justify-center gap-3 p-10 text-center text-mocha lg:flex">
          <MessagesSquare className="size-10 text-oat" aria-hidden />
          <p className="font-display text-2xl text-cocoa">
            Pick a conversation
          </p>
          <p className="max-w-xs text-sm">
            Your chats open here. New matches are waiting at the top of the
            list.
          </p>
        </div>
      )}
      {aside ? (
        <aside
          aria-label="Their profile"
          className="hidden min-h-0 overflow-y-auto border-l border-oat p-4 xl:block"
        >
          {aside}
        </aside>
      ) : null}
    </div>
  );
}
