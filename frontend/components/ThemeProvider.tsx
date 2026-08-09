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
  pie: [
    "#0f5c46",
    "#2f9e8f",
    "#c69749",
    "#c0603a",
    "#7d5a8c",
    "#4a7fa5",
    "#8aa06b",
    "#b0812f",
  ],
};

const DARK_CHART: ChartColors = {
  grid: "#2e2b22",
  axis: "#a49c88",
  line: "#35b98a",
  dotBg: "#1c1b16",
  cursor: "#3b3729",
  pie: [
    "#35b98a",
    "#4fb0a3",
    "#d4a24a",
    "#e07a5f",
    "#9a7cb0",
    "#6f9fc4",
    "#9db97e",
    "#c8933a",
  ],
};

export function useChartColors(): ChartColors {
  const { theme } = useTheme();
  return theme === "dark" ? DARK_CHART : LIGHT_CHART;
}
