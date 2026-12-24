"use client";

import { useState, useEffect, useCallback } from "react";

export type ThemeMode = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

export interface AccentColor {
  id: string;
  name: string;
  nameEn: string;
  value: string;
}

export const ACCENT_COLORS: AccentColor[] = [
  { id: "ochre", name: "Sinema Altını", nameEn: "Cinema Ochre", value: "#e29a48" },
  { id: "emerald", name: "Zümrüt", nameEn: "Emerald", value: "#10b981" },
  { id: "indigo", name: "Çivit", nameEn: "Indigo", value: "#6366f1" },
  { id: "rose", name: "Gül", nameEn: "Rose", value: "#f43f5e" },
  { id: "cyan", name: "Açık Mavi", nameEn: "Cyan", value: "#06b6d4" },
  { id: "purple", name: "Mor", nameEn: "Purple", value: "#a855f7" },
];

const THEME_SYNC_EVENT = "backstory-theme-change";

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [226, 154, 72];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function contrastRatio(
  c1: [number, number, number],
  c2: [number, number, number],
): number {
  const l1 = relativeLuminance(c1[0], c1[1], c1[2]);
  const l2 = relativeLuminance(c2[0], c2[1], c2[2]);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h >= 0 && h < 60) {
    rp = c;
    gp = x;
  } else if (h >= 60 && h < 120) {
    rp = x;
    gp = c;
  } else if (h >= 120 && h < 180) {
    gp = c;
    bp = x;
  } else if (h >= 180 && h < 240) {
    gp = x;
    bp = c;
  } else if (h >= 240 && h < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return [(rp + m) * 255, (gp + m) * 255, (bp + m) * 255];
}

export function getContrastColor(hex: string): string {
  const rgb = parseHex(hex);
  const darkRatio = contrastRatio(rgb, [9, 9, 11]);
  const lightRatio = contrastRatio(rgb, [255, 255, 255]);
  return darkRatio >= lightRatio ? "#09090b" : "#ffffff";
}

function getAccessibleAccentText(hex: string, resolved: ResolvedTheme): string {
  const rgb = parseHex(hex);
  // Check against the most constraining neutral surface for the active theme
  const surface: [number, number, number] =
    resolved === "light" ? [241, 245, 249] : [35, 35, 40];
  if (contrastRatio(rgb, surface) >= 5.5) return hex;

  const [h, s, initialL] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  let l = initialL;
  const step = resolved === "light" ? -0.02 : 0.02;
  for (let i = 0; i < 45; i++) {
    l = Math.max(0.08, Math.min(0.92, l + step));
    const candidate = hslToRgb(h, Math.min(1, s * 1.05), l);
    if (contrastRatio(candidate, surface) >= 5.5) {
      return rgbToHex(candidate[0], candidate[1], candidate[2]);
    }
  }
  return resolved === "light" ? "#7c4206" : "#f3be78";
}

const LOGO_FILM_COLOR = "#f4f4f5";
const LOGO_DETAIL_COLOR = "#111113";

function generateComplementaryColor(
  hex: string,
  resolved: ResolvedTheme,
): string {
  const rgb = parseHex(hex);
  const [h] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const targetHue = (h + 140) % 360;
  const s = resolved === "light" ? 0.72 : 0.8;
  const l = resolved === "light" ? 0.34 : 0.5;
  const [r, g, b] = hslToRgb(targetHue, s, l);
  return rgbToHex(r, g, b);
}

function resolveThemeMode(mode: ThemeMode): ResolvedTheme {
  if (mode !== "system") return mode;
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyTheme(newMode: ThemeMode, newAccentHex: string) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  const resolved = resolveThemeMode(newMode);

  root.setAttribute("data-theme", resolved);
  root.classList.toggle("dark", resolved === "dark");

  const accentText = getAccessibleAccentText(newAccentHex, resolved);
  const completedColor = generateComplementaryColor(newAccentHex, resolved);

  root.style.setProperty("--app-accent", newAccentHex);
  root.style.setProperty(
    "--app-accent-foreground",
    getContrastColor(newAccentHex),
  );
  root.style.setProperty("--app-accent-text", accentText);
  root.style.setProperty("--logo-letter", newAccentHex);
  root.style.setProperty("--logo-film", LOGO_FILM_COLOR);
  root.style.setProperty("--logo-detail", LOGO_DETAIL_COLOR);
  root.style.setProperty("--app-completed", completedColor);
  root.style.setProperty(
    "--app-completed-foreground",
    getContrastColor(completedColor),
  );
}

function getInitialMode(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  const rawMode = localStorage.getItem("backstory-theme-mode");
  return rawMode === "dark" || rawMode === "light" || rawMode === "system"
    ? rawMode
    : "dark";
}

function getInitialAccent(): string {
  if (typeof window === "undefined") return "#e29a48";
  const rawAccent = localStorage.getItem("backstory-accent-color");
  return rawAccent && /^#[0-9a-fA-F]{6}$/.test(rawAccent)
    ? rawAccent
    : "#e29a48";
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(() => getInitialMode());
  const [accent, setAccent] = useState<string>(() => getInitialAccent());
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true,
  );

  const resolvedMode: ResolvedTheme =
    mode === "system" ? (systemDark ? "dark" : "light") : mode;

  useEffect(() => {
    applyTheme(mode, accent);

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      setSystemDark(mediaQuery.matches);
      if (mode === "system") {
        applyTheme("system", accent);
      }
    };
    mediaQuery.addEventListener("change", handleMediaChange);

    const handleSync = () => {
      setMode(getInitialMode());
      setAccent(getInitialAccent());
    };
    window.addEventListener(THEME_SYNC_EVENT, handleSync);
    window.addEventListener("storage", handleSync);

    return () => {
      mediaQuery.removeEventListener("change", handleMediaChange);
      window.removeEventListener(THEME_SYNC_EVENT, handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [mode, accent]);

  const updateMode = useCallback(
    (newMode: ThemeMode) => {
      setMode(newMode);
      if (typeof window !== "undefined") {
        localStorage.setItem("backstory-theme-mode", newMode);
        applyTheme(newMode, accent);
        window.dispatchEvent(new Event(THEME_SYNC_EVENT));
      }
    },
    [accent],
  );

  const updateAccent = useCallback(
    (newAccentHex: string) => {
      setAccent(newAccentHex);
      if (typeof window !== "undefined") {
        localStorage.setItem("backstory-accent-color", newAccentHex);
        applyTheme(mode, newAccentHex);
        window.dispatchEvent(new Event(THEME_SYNC_EVENT));
      }
    },
    [mode],
  );

  return { mode, resolvedMode, accent, updateMode, updateAccent, ACCENT_COLORS };
}
