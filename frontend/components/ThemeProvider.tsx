"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type Theme = "light" | "dark";

const STORAGE_KEY = "theme";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggle: () => void;
  ready: boolean;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function persist(t: Theme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, t);
  } catch {
    // ignore persistence failures
  }
  document.documentElement.dataset.theme = t;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let initial: Theme = "light";
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "dark" || stored === "light") {
        initial = stored;
      } else if (document.documentElement.dataset.theme === "dark") {
        initial = "dark";
      }
    } catch {
      // localStorage unavailable; fall back to default.
    }
    setThemeState(initial);
    document.documentElement.dataset.theme = initial;
    setReady(true);
  }, []);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    persist(t);
  }, []);

  const toggle = useCallback(() => {
    setThemeState((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      persist(next);
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggle, ready }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}

// Recharts writes colors as literal SVG attributes, which do not follow CSS
// variables. Charts read this palette and switch hex values per theme.
export interface ChartColors {
  grid: string;
  axis: string;
  line: string;
  dotBg: string;
  cursor: string;
  pie: string[];
}

const LIGHT_CHART: ChartColors = {
  grid: "#e6ddcd",
  axis: "#8a8171",
  line: "#0f5c46",
  dotBg: "#fffdf8",
  cursor: "#d8cdb8",
  // Distinct hue per entry — no two share a family: green, gold, purple, coral,
  // blue, pink, cyan, lime.
  pie: [
    "#0f5c46",
    "#c69749",
    "#7d5a8c",
    "#c0603a",
    "#4a7fa5",
    "#b1628f",
    "#2f8f9e",
    "#9aa03f",
  ],
};

const DARK_CHART: ChartColors = {
  grid: "#2e2b22",
  axis: "#a49c88",
  line: "#35b98a",
  dotBg: "#1c1b16",
  cursor: "#3b3729",
  // Distinct hue per entry — no two share a family: green, gold, purple, coral,
  // blue, pink, cyan, lime.
  pie: [
    "#35b98a",
    "#d4a24a",
    "#9a7cb0",
    "#e07a5f",
    "#6f9fc4",
    "#d888b6",
    "#4bc3d6",
    "#c3cf5e",
  ],
};

export function useChartColors(): ChartColors {
  const { theme } = useTheme();
  return theme === "dark" ? DARK_CHART : LIGHT_CHART;
}
