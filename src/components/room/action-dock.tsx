"use client";

import { MapPinPlus, MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The room's main actions, docked at the bottom edge of the panel so they stay in thumb reach at
 * every sheet height: chat, add a pin, and SOS.
 */
export function ActionDock({
  unread,
  placing,
  onChat,
  onAddPin,
  sos,
  className,
}: {
  unread: number;
  placing: boolean;
  onChat: () => void;
  onAddPin: () => void;
  /** The SOS control (it owns its confirmation dialog). */
  sos: ReactNode;
  className?: string;
}) {
  return (
    <nav aria-label="Room actions" className={cn("flex items-center gap-2", className)}>
      <DockButton tone="primary" onClick={onChat} label={unread > 0 ? `Chat, ${unread} unread` : "Chat"}>
        <MessageCircle className="size-[18px]" aria-hidden />
        Chat
        {unread > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-foreground px-1 text-[11px] font-bold text-primary tabular-nums">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </DockButton>
      <DockButton tone="tonal" onClick={onAddPin} disabled={placing} label="Add pin">
        <MapPinPlus className="size-[18px]" aria-hidden />
        Add pin
      </DockButton>
      <span className="ml-auto">{sos}</span>
    </nav>
  );
}

function DockButton({
  tone,
  onClick,
  disabled,
  label,
  children,
}: {
  tone: "primary" | "tonal";
  onClick: () => void;
  disabled?: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "flex h-12 items-center gap-2 rounded-full px-4 text-[15px] font-semibold whitespace-nowrap transition-[transform,background-color] duration-200 ease-spring active:scale-95 disabled:opacity-50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        tone === "primary"
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : "bg-accent text-accent-foreground hover:bg-accent/80",
      )}
    >
      {children}
    </button>
  );
}
