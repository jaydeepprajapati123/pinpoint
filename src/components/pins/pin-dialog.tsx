"use client";

import { Globe, Lock } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@pinpoint/core/errors";
import {
  PIN_COLORS,
  PIN_ICONS,
  PIN_ICON_LABELS,
  PIN_MESSAGE_MAX,
  PIN_TITLE_MAX,
  pinFormSchema,
  type Pin,
  type PinFields,
} from "@pinpoint/core/pins";
import { cn } from "@/lib/utils";
import { PinIcon } from "./pin-icon";

export type PinDialogTarget =
  | { mode: "create"; at: { lat: number; lng: number } }
  | { mode: "edit"; pin: Pin };

const DEFAULTS: PinFields = { title: "", message: "", icon: "pin", color: PIN_COLORS[0], visibility: "private" };

/** Create or edit a pin. Mount with a `key` per target so the form starts fresh each time. */
export function PinDialog({
  target,
  onClose,
  onSubmit,
}: {
  target: PinDialogTarget;
  onClose: () => void;
  onSubmit: (fields: PinFields) => Promise<void>;
}) {
  const initial: PinFields =
    target.mode === "edit"
      ? {
          title: target.pin.title,
          message: target.pin.message,
          icon: target.pin.icon,
          color: target.pin.color,
          visibility: target.pin.visibility,
        }
      : DEFAULTS;

  const [fields, setFields] = useState<PinFields>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const ids = { title: useId(), message: useId() };
  const set = <K extends keyof PinFields>(key: K, value: PinFields[K]) => setFields((f) => ({ ...f, [key]: value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = pinFormSchema.safeParse(fields);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form");
    setPending(true);
    setError(null);
    try {
      await onSubmit(parsed.data);
      onClose();
    } catch (err) {
      setError(friendlyError(err));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{target.mode === "create" ? "Add a pin" : "Edit pin"}</DialogTitle>
            <DialogDescription>
              {fields.visibility === "room"
                ? "Everyone in this room will see this pin."
                : "Only you will see this pin."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.title}>Title</Label>
            <Input
              id={ids.title}
              value={fields.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="Meet here"
              maxLength={PIN_TITLE_MAX}
              autoFocus
              aria-invalid={Boolean(error) && !fields.title.trim()}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.message}>
              Message <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id={ids.message}
              value={fields.message}
              onChange={(e) => set("message", e.target.value)}
              placeholder="Parking is around the back. Lunch at 1."
              maxLength={PIN_MESSAGE_MAX}
              rows={3}
            />
          </div>

          <Choice label="Icon">
            {PIN_ICONS.map((icon) => (
              <Swatch
                key={icon}
                selected={fields.icon === icon}
                onSelect={() => set("icon", icon)}
                label={PIN_ICON_LABELS[icon]}
              >
                <PinIcon icon={icon} className="size-4" />
              </Swatch>
            ))}
          </Choice>

          <Choice label="Color">
            {PIN_COLORS.map((color) => (
              <Swatch key={color} selected={fields.color === color} onSelect={() => set("color", color)} label={color}>
                <span className="size-5 rounded-full" style={{ backgroundColor: color }} />
              </Swatch>
            ))}
          </Choice>

          <Choice label="Who can see it">
            <VisibilityOption
              selected={fields.visibility === "private"}
              onSelect={() => set("visibility", "private")}
              icon={<Lock className="size-4" aria-hidden />}
              title="Only me"
            />
            <VisibilityOption
              selected={fields.visibility === "room"}
              onSelect={() => set("visibility", "room")}
              icon={<Globe className="size-4" aria-hidden />}
              title="Everyone in the room"
            />
          </Choice>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : target.mode === "create" ? "Add pin" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5" role="radiogroup" aria-label={label}>
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Swatch({
  selected,
  onSelect,
  label,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={onSelect}
      className={cn(
        "flex size-9 items-center justify-center rounded-lg border text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        selected && "border-foreground bg-muted text-foreground ring-1 ring-foreground",
      )}
    >
      {children}
    </button>
  );
}

function VisibilityOption({
  selected,
  onSelect,
  icon,
  title,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: ReactNode;
  title: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex flex-1 items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        selected && "border-foreground bg-muted ring-1 ring-foreground",
      )}
    >
      {icon}
      {title}
    </button>
  );
}
