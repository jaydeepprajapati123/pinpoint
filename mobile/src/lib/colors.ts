/** For someone whose profile hasn't loaded. */
export const FALLBACK_COLOR = "#64748b";

/**
 * The colours from global.css that are also needed outside class names: icons and the bottom sheet
 * take colour values. A test keeps the two in step.
 */
export const THEME = {
  light: {
    card: "rgb(255 255 255)",
    foreground: "rgb(17 22 31)",
    primary: "rgb(0 116 242)",
    "primary-foreground": "rgb(252 252 252)",
    "muted-foreground": "rgb(98 105 117)",
    destructive: "rgb(231 0 11)",
    stale: "rgb(161 165 171)",
  },
  dark: {
    card: "rgb(23 27 33)",
    foreground: "rgb(243 245 248)",
    primary: "rgb(83 160 255)",
    "primary-foreground": "rgb(8 13 22)",
    "muted-foreground": "rgb(159 165 174)",
    destructive: "rgb(255 100 103)",
    stale: "rgb(109 114 121)",
  },
} as const;

export type ThemeColor = keyof (typeof THEME)["light"];
