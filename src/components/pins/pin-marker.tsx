import { Lock } from "lucide-react";
import type { Pin } from "@pinpoint/core/pins";
import { cn } from "@/lib/utils";
import { PinIcon } from "./pin-icon";

/** Teardrop pin; anchor it at the bottom so the tip marks the spot. */
export function PinMarker({ pin, selected }: { pin: Pin; selected: boolean }) {
  const isPrivate = pin.visibility === "private";
  return (
    <span className={cn("relative flex flex-col items-center drop-shadow-md transition-transform", selected && "scale-115")}>
      <span
        className={cn(
          "flex size-8 rotate-45 items-center justify-center rounded-full rounded-br-none border-2 border-white",
          isPrivate && "border-dashed",
        )}
        style={{ backgroundColor: pin.color }}
      >
        <PinIcon icon={pin.icon} className="size-4 -rotate-45 text-white" />
      </span>
      {isPrivate && (
        <span className="absolute -top-1 -right-1.5 flex size-4 items-center justify-center rounded-full bg-foreground text-background">
          <Lock className="size-2.5" aria-hidden />
        </span>
      )}
      {/* Room for the tip below the rotated square. */}
      <span className="h-1.5" />
    </span>
  );
}
