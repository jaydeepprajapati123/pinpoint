"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setTheme, useTheme, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";

const ORDER: ThemeChoice[] = ["system", "light", "dark"];
export const THEME_META: Record<ThemeChoice, { label: string; Icon: typeof Sun }> = {
  system: { label: "System", Icon: Monitor },
  light: { label: "Light", Icon: Sun },
  dark: { label: "Dark", Icon: Moon },
};

/** Icon button that cycles System → Light → Dark. */
export function ThemeToggle({ className }: { className?: string }) {
  const { choice } = useTheme();
  const next = ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length];
  const { Icon, label } = THEME_META[choice];
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={cn("rounded-full", className)}
      onClick={() => setTheme(next)}
      aria-label={`Appearance: ${label}. Switch to ${THEME_META[next].label.toLowerCase()}`}
      title={`Appearance: ${label}`}
    >
      <Icon />
    </Button>
  );
}

/** Three-way picker for menus and settings. */
export function ThemePicker() {
  const { choice } = useTheme();
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label="Appearance">
      {ORDER.map((c) => {
        const { Icon, label } = THEME_META[c];
        const selected = c === choice;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setTheme(c)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              selected ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
