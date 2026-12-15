"use client";

import { Coffee, Loader2, MapPinPlus, Users, Utensils, Vote } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDistance } from "@pinpoint/core/directions";
import { friendlyError } from "@pinpoint/core/errors";
import { fetchMeetingPlaces } from "@pinpoint/core/meet/client";
import type { MeetCategory, MeetPlace } from "@pinpoint/core/meet/meet";
import { MEETUP_PLACES } from "@pinpoint/core/meet/meetup";
import { POLL_MIN_OPTIONS } from "@pinpoint/core/polls";
import { cn } from "@/lib/utils";

export type MeetPerson = { userId: string; name: string; lat: number; lng: number };

const CATEGORY_UI: Record<MeetCategory, { label: string; Icon: typeof Coffee }> = {
  coffee: { label: "Café", Icon: Coffee },
  food: { label: "Restaurant", Icon: Utensils },
};

type State =
  | { status: "idle" }
  | { status: "loading"; category: MeetCategory }
  | { status: "ready"; category: MeetCategory; places: MeetPlace[]; people: MeetPerson[] }
  | { status: "error"; category: MeetCategory; message: string };

/**
 * Suggests cafés or restaurants that keep everyone's trip (as the crow flies) about equally short, and
 * lets you put them to a vote in the room.
 */
export function MeetingPoint({
  people,
  onPin,
  onAsk,
  voteRunning,
}: {
  /** Members on the map right now, you included. */
  people: MeetPerson[];
  onPin: (place: MeetPlace, category: MeetCategory) => Promise<void>;
  /** Ask everyone to vote on these places. Undefined when voting isn't available. */
  onAsk?: (places: MeetPlace[], category: MeetCategory) => Promise<void>;
  /** One vote at a time. */
  voteRunning: boolean;
}) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [pinning, setPinning] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const search = async (category: MeetCategory) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const snapshot = people;
    setState({ status: "loading", category });
    try {
      const result = await fetchMeetingPlaces(
        { points: snapshot.map(({ lat, lng }) => ({ lat, lng })), category },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setState({ status: "ready", category, places: result.places, people: snapshot });
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setState({ status: "error", category, message: friendlyError(err) });
    }
  };

  const pin = async (place: MeetPlace, category: MeetCategory) => {
    setPinning(place.id);
    try {
      await onPin(place, category);
    } finally {
      setPinning(null);
    }
  };

  const ask = async (places: MeetPlace[], category: MeetCategory) => {
    if (!onAsk) return;
    setAsking(true);
    try {
      await onAsk(places, category);
    } finally {
      setAsking(false);
    }
  };

  const active = state.status === "idle" ? null : state.category;

  return (
    <section className="flex flex-col gap-2" aria-labelledby="meet-heading">
      <h2 id="meet-heading" className="flex items-center gap-1.5 px-1 text-[15px] font-semibold tracking-tight text-foreground">
        <Users className="size-4 text-primary" aria-hidden /> Meet in the middle
      </h2>
      <div className="flex flex-col gap-2 rounded-3xl bg-muted/60 p-3">
        <p className="text-xs text-muted-foreground">
          {people.length < 2
            ? "Once two or more people share their location, find a place between you and let everyone vote."
            : `Places that keep the longest trip short for the ${people.length} people on the map.`}
        </p>
        <div className="flex gap-1.5">
          {(Object.keys(CATEGORY_UI) as MeetCategory[]).map((c) => {
            const { label, Icon } = CATEGORY_UI[c];
            return (
              <Button
                key={c}
                size="sm"
                variant={active === c ? "default" : "outline"}
                className="rounded-full"
                onClick={() => void search(c)}
                disabled={state.status === "loading" || people.length < 2}
              >
                {state.status === "loading" && state.category === c ? <Loader2 className="animate-spin" /> : <Icon />}
                {label}
              </Button>
            );
          })}
        </div>

        {state.status === "error" && <p className="text-xs text-destructive">{state.message}</p>}
        {state.status === "ready" && state.places.length === 0 && (
          <p className="text-xs text-muted-foreground">Nothing found between you. Try the other category.</p>
        )}
        {state.status === "ready" && state.places.length > 0 && (
          <ul className="flex flex-col divide-y">
            {state.places.map((place, i) => {
              const farthest = farthestPerson(place, state.people);
              return (
                <li key={place.id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                      i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{place.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      Longest trip {formatDistance(place.maxM)}
                      {farthest && ` (${farthest})`}
                      {place.detail && ` · ${place.detail}`}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="shrink-0 rounded-full"
                    onClick={() => void pin(place, state.category)}
                    disabled={pinning !== null}
                    aria-label={`Pin ${place.name} for everyone`}
                  >
                    {pinning === place.id ? <Loader2 className="animate-spin" /> : <MapPinPlus />} Pin
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {state.status === "ready" && onAsk && state.places.length >= POLL_MIN_OPTIONS && (
          <Button
            className="h-10 rounded-full"
            onClick={() => void ask(state.places, state.category)}
            disabled={asking || voteRunning || pinning !== null}
          >
            {asking ? <Loader2 className="animate-spin" /> : <Vote />}
            {voteRunning
              ? "A meetup vote is already running"
              : `Ask everyone to vote on ${state.places.length > MEETUP_PLACES ? `the top ${MEETUP_PLACES}` : "these"}`}
          </Button>
        )}
        {state.status === "ready" && state.places.length > 0 && (
          <p className="text-[11px] text-muted-foreground">Straight-line distances · places from OpenStreetMap</p>
        )}
      </div>
    </section>
  );
}

function farthestPerson(place: MeetPlace, people: MeetPerson[]): string | null {
  const i = place.distancesM.indexOf(place.maxM);
  return people[i]?.name ?? null;
}
