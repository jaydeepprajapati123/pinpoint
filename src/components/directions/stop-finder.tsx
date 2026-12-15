"use client";

import {
  Banknote,
  BedDouble,
  Coffee,
  Fuel,
  LoaderCircle,
  Pill,
  Plus,
  PlugZap,
  RefreshCw,
  Search,
  Toilet,
  Utensils,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { StopFinderState } from "@pinpoint/core/use-stop-finder";
import { formatDistance } from "@pinpoint/core/directions";
import { STOP_CATEGORIES, STOP_CATEGORY_META, type StopCategory } from "@pinpoint/core/stops/categories";
import { formatDetour, stopTargetOptions } from "@pinpoint/core/stops/client";
import type { StopSuggestion } from "@pinpoint/core/stops/types";
import { cn } from "@/lib/utils";

export const CATEGORY_ICON: Record<StopCategory, LucideIcon> = {
  food: Utensils,
  coffee: Coffee,
  fuel: Fuel,
  ev: PlugZap,
  hotel: BedDouble,
  restroom: Toilet,
  atm: Banknote,
  pharmacy: Pill,
};

export function StopFinder({
  state,
  at,
  durationS,
  canAdd,
  addingId,
  onPickCategory,
  onSetAt,
  onRetry,
  onClear,
  onFocus,
  onAdd,
}: {
  state: StopFinderState;
  at: "halfway" | number;
  durationS: number;
  /** False once the route has the maximum number of stops. */
  canAdd: boolean;
  addingId: string | null;
  onPickCategory: (category: StopCategory) => void;
  onSetAt: (at: "halfway" | number) => void;
  onRetry: () => void;
  onClear: () => void;
  onFocus: (suggestion: StopSuggestion) => void;
  onAdd: (suggestion: StopSuggestion, category: StopCategory) => void;
}) {
  const [open, setOpen] = useState(state.status !== "idle");
  const options = stopTargetOptions(durationS);
  const category = state.status === "idle" ? null : state.category;

  if (!open) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="self-start"
        disabled={!canAdd}
      >
        <Search /> {canAdd ? "Find a stop on the way" : "Stop limit reached"}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 border-t pt-3" aria-label="Find a stop">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Find a stop on the way</h3>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => {
            onClear();
            setOpen(false);
          }}
          aria-label="Close stop search"
        >
          <X />
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind of stop">
        {STOP_CATEGORIES.map((c) => {
          const Icon = CATEGORY_ICON[c];
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => onPickCategory(c)}
              className={cn(
                "flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                category === c && "border-foreground bg-foreground text-background hover:bg-foreground/90",
              )}
            >
              <Icon className="size-3.5" aria-hidden /> {STOP_CATEGORY_META[c].label}
            </button>
          );
        })}
      </div>

      {options.length > 1 && (
        <div
          className="flex flex-wrap items-center gap-1 text-xs"
          role="radiogroup"
          aria-label="Where on the route"
        >
          <span className="mr-1 text-muted-foreground">Around:</span>
          {options.map((o) => (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={at === o.value}
              onClick={() => onSetAt(o.value)}
              className={cn(
                "rounded-md px-2 py-0.5 text-muted-foreground hover:bg-muted",
                at === o.value && "bg-muted font-medium text-foreground",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      {state.status === "idle" && (
        <p className="text-xs text-muted-foreground">
          Pick what you need; we&apos;ll find the places with the smallest detour.
        </p>
      )}

      {state.status === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Searching OpenStreetMap… this can take up to 20 seconds.
        </p>
      )}

      {state.status === "error" && (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-sm text-destructive">{state.message}</p>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw /> Try again
          </Button>
        </div>
      )}

      {state.status === "ready" && state.result.suggestions.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No {STOP_CATEGORY_META[state.category].label.toLowerCase()} found near that part of the route. Try
          another spot or category.
        </p>
      )}

      {state.status === "ready" && state.result.suggestions.length > 0 && (
        <>
          <ol className="flex flex-col gap-1">
            {state.result.suggestions.map((s, i) => (
              <li key={s.id} className="flex items-start gap-2 rounded-lg p-1.5 hover:bg-muted">
                <button
                  type="button"
                  onClick={() => onFocus(s)}
                  className="flex min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline-none"
                  title="Show on the map"
                >
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[11px] font-semibold text-white">
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm leading-snug font-medium break-words">{s.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatDetour(s.detourS)} · {formatDistance(s.distanceFromTargetM)} from that spot
                      {s.detail && ` · ${s.detail}`}
                    </span>
                    {s.openingHours && (
                      <span className="block truncate text-xs text-muted-foreground" title={s.openingHours}>
                        Hours: {s.openingHours}
                      </span>
                    )}
                  </span>
                </button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={!canAdd || addingId !== null}
                  onClick={() => onAdd(s, state.category)}
                  aria-label={`Add ${s.name} as a stop`}
                >
                  {addingId === s.id ? <LoaderCircle className="animate-spin" /> : <Plus />} Add
                </Button>
              </li>
            ))}
          </ol>
          <p className="text-[11px] text-muted-foreground">
            Places © OpenStreetMap contributors. Detour = extra time compared with the route without the stop.
          </p>
        </>
      )}
    </div>
  );
}
