"use client";

import { Check, Loader2, Lock, LockOpen, MapPin, Plus, Trash2, Trophy, Vote } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PinIcon } from "@/components/pins/pin-icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@pinpoint/core/errors";
import type { Pin } from "@pinpoint/core/pins";
import {
  createPoll,
  deletePoll,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_QUESTION_MAX,
  setPollClosed,
  tallyPoll,
  vote,
  withdrawVote,
  type Poll,
} from "@pinpoint/core/polls";
import { cn } from "@/lib/utils";

/** Polls over shared pins: "where shall we eat?" */
export function PollsSection({
  roomId,
  polls,
  pins,
  currentUserId,
  isOwner,
  nameOf,
  onChanged,
  onFocusPin,
}: {
  roomId: string;
  polls: Poll[];
  /** Pins you can see; only shared ones can be options. */
  pins: Pin[];
  currentUserId: string;
  isOwner: boolean;
  nameOf: (userId: string) => string;
  /** Your own change went through: reload now rather than waiting for the broadcast. */
  onChanged: () => void;
  onFocusPin: (pinId: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const shared = pins.filter((p) => p.visibility === "room");
  const pinById = new Map(pins.map((p) => [p.id, p]));
  const visible = new Set(pins.map((p) => p.id));
  // Open polls first; only the latest few closed ones.
  const open = polls.filter((p) => !p.is_closed);
  const closed = polls.filter((p) => p.is_closed).slice(0, 3);

  return (
    <section className="flex flex-col gap-2" aria-labelledby="polls-heading">
      <div className="flex items-center justify-between px-1">
        <h2 id="polls-heading" className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight text-foreground">
          <Vote className="size-4 text-primary" aria-hidden /> Polls{open.length > 0 && ` · ${open.length}`}
        </h2>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 rounded-full text-xs"
          onClick={() => setCreating(true)}
          disabled={shared.length < POLL_MIN_OPTIONS}
          title={shared.length < POLL_MIN_OPTIONS ? "Share at least two pins with the room first" : "Start a poll"}
        >
          <Plus /> New poll
        </Button>
      </div>
      {open.length + closed.length === 0 ? (
        <p className="rounded-2xl border border-dashed px-3 py-3 text-sm text-muted-foreground">
          {shared.length < POLL_MIN_OPTIONS
            ? "Share two or more pins with the room, then let everyone vote on where to go."
            : "Can't decide? Start a poll and let everyone vote for a pin."}
        </p>
      ) : (
        [...open, ...closed].map((poll) => (
          <PollCard
            key={poll.id}
            poll={poll}
            options={tallyPoll(poll, currentUserId, visible)}
            pinById={pinById}
            currentUserId={currentUserId}
            canManage={poll.owner_id === currentUserId || isOwner}
            nameOf={nameOf}
            onChanged={onChanged}
            onFocusPin={onFocusPin}
          />
        ))
      )}
      {creating && (
        <NewPollDialog
          pins={shared}
          onClose={() => setCreating(false)}
          onCreate={async (question, pinIds) => {
            await createPoll(roomId, question, pinIds);
            onChanged();
            toast.success("Poll started. Everyone in the room can vote now.");
          }}
        />
      )}
    </section>
  );
}

function PollCard({
  poll,
  options,
  pinById,
  currentUserId,
  canManage,
  nameOf,
  onChanged,
  onFocusPin,
}: {
  poll: Poll;
  options: ReturnType<typeof tallyPoll>;
  pinById: Map<string, Pin>;
  currentUserId: string;
  canManage: boolean;
  nameOf: (userId: string) => string;
  onChanged: () => void;
  onFocusPin: (pinId: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const total = options.reduce((s, o) => s + o.votes, 0);
  const winner = poll.is_closed ? options.filter((o) => o.leading) : [];

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
      onChanged();
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className={cn("flex flex-col gap-2 rounded-3xl bg-muted/60 p-3", poll.is_closed && "opacity-80")}>
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold break-words">{poll.question}</h3>
          <p className="text-xs text-muted-foreground">
            {poll.owner_id === currentUserId ? "You" : nameOf(poll.owner_id)} · {total} {total === 1 ? "vote" : "votes"}
            {poll.is_closed && " · closed"}
          </p>
        </div>
        {canManage && (
          <div className="flex shrink-0 gap-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              onClick={() => run("close", () => setPollClosed(poll.id, !poll.is_closed))}
              disabled={busy !== null}
              aria-label={poll.is_closed ? "Reopen poll" : "Close poll"}
              title={poll.is_closed ? "Reopen poll" : "Close poll"}
            >
              {poll.is_closed ? <LockOpen /> : <Lock />}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full text-destructive"
              onClick={() => run("delete", () => deletePoll(poll.id))}
              disabled={busy !== null}
              aria-label="Delete poll"
              title="Delete poll"
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </header>

      <ul className="flex flex-col gap-1.5">
        {options.map((o) => {
          const pin = pinById.get(o.pinId);
          if (!pin) return null;
          const pct = total > 0 ? Math.round((o.votes / total) * 100) : 0;
          return (
            <li key={o.pinId} className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={poll.is_closed || busy !== null}
                aria-pressed={o.mine}
                onClick={() =>
                  run(o.pinId, () =>
                    o.mine ? withdrawVote(poll.id, currentUserId) : vote(poll.id, currentUserId, o.pinId),
                  )
                }
                title={o.voters.length > 0 ? o.voters.map((id) => (id === currentUserId ? "You" : nameOf(id))).join(", ") : undefined}
                className={cn(
                  "relative flex min-h-9 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-xl border px-2.5 text-left text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-default",
                  o.mine ? "border-primary" : "hover:bg-muted",
                )}
              >
                <span
                  className={cn("absolute inset-y-0 left-0 transition-[width]", o.mine ? "bg-primary/15" : "bg-muted")}
                  style={{ width: `${pct}%` }}
                  aria-hidden
                />
                <span
                  className="relative flex size-5 shrink-0 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: pin.color }}
                >
                  <PinIcon icon={pin.icon} className="size-3" />
                </span>
                <span className="relative min-w-0 flex-1 truncate font-medium">{pin.title}</span>
                {busy === o.pinId ? (
                  <Loader2 className="relative size-3.5 animate-spin" />
                ) : (
                  <>
                    {o.mine && <Check className="relative size-3.5 text-primary" aria-label="Your vote" />}
                    {poll.is_closed && winner.some((w) => w.pinId === o.pinId) && (
                      <Trophy className="relative size-3.5 text-amber-500" aria-label="Winner" />
                    )}
                    <span className="relative text-xs text-muted-foreground tabular-nums">{o.votes}</span>
                  </>
                )}
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0 rounded-full"
                onClick={() => onFocusPin(o.pinId)}
                aria-label={`Show ${pin.title} on the map`}
                title="Show on map"
              >
                <MapPin />
              </Button>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function NewPollDialog({
  pins,
  onClose,
  onCreate,
}: {
  pins: Pin[];
  onClose: () => void;
  onCreate: (question: string, pinIds: string[]) => Promise<void>;
}) {
  const [question, setQuestion] = useState("Where shall we go?");
  const [picked, setPicked] = useState<string[]>(() => pins.slice(0, Math.min(3, pins.length)).map((p) => p.id));
  const [saving, setSaving] = useState(false);
  const valid = question.trim().length > 0 && picked.length >= POLL_MIN_OPTIONS && picked.length <= POLL_MAX_OPTIONS;

  const toggle = (id: string) =>
    setPicked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= POLL_MAX_OPTIONS ? prev : [...prev, id],
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || saving) return;
            setSaving(true);
            try {
              await onCreate(question, picked);
              onClose();
            } catch (err) {
              toast.error(friendlyError(err));
            } finally {
              setSaving(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>New poll</DialogTitle>
            <DialogDescription>
              Pick {POLL_MIN_OPTIONS}–{POLL_MAX_OPTIONS} shared pins. Everyone gets one vote and can change it until
              the poll is closed.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="poll-question">Question</Label>
            <Input
              id="poll-question"
              value={question}
              maxLength={POLL_QUESTION_MAX}
              onChange={(e) => setQuestion(e.target.value)}
              autoFocus
            />
          </div>
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-medium">
              Options <span className="font-normal text-muted-foreground">({picked.length} picked)</span>
            </legend>
            <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
              {pins.map((pin) => {
                const on = picked.includes(pin.id);
                return (
                  <li key={pin.id}>
                    <label
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-sm",
                        on ? "border-primary bg-primary/5" : "hover:bg-muted",
                        !on && picked.length >= POLL_MAX_OPTIONS && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--primary)]"
                        checked={on}
                        onChange={() => toggle(pin.id)}
                        disabled={!on && picked.length >= POLL_MAX_OPTIONS}
                      />
                      <span
                        className="flex size-5 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: pin.color }}
                      >
                        <PinIcon icon={pin.icon} className="size-3" />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{pin.title}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              {saving && <Loader2 className="animate-spin" />} Start poll
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
