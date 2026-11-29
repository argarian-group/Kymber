import { t } from "@/lib/i18n";
export const themes = [
  { id: "pine", label: t("Pine"), sunken: "#062621", canvas: "#0a302a", raised: "#114239" },
  { id: "midnight", label: t("Midnight"), sunken: "#0b1424", canvas: "#111c30", raised: "#1a2842" },
  { id: "graphite", label: t("Graphite"), sunken: "#131517", canvas: "#1a1d20", raised: "#25292d" },
  { id: "carbon", label: t("Carbon"), sunken: "#050506", canvas: "#0b0c0d", raised: "#16181a" },
] as const;

export const accents = [
  { id: "seafoam", label: t("Seafoam"), color: "#47cbb7" },
  { id: "sky", label: t("Sky"), color: "#5cc4f2" },
  { id: "violet", label: t("Violet"), color: "#b49cf7" },
  { id: "amber", label: t("Amber"), color: "#f2c14e" },
  { id: "rose", label: t("Rose"), color: "#f28fb0" },
] as const;

export const densities = [
  { id: "comfortable", label: t("Comfortable"), description: t("More room between rows.") },
  { id: "compact", label: t("Compact"), description: t("More content on screen.") },
] as const;

export type Appearance = {
  theme: (typeof themes)[number]["id"];
  accent: (typeof accents)[number]["id"] | "custom";
  customAccent: string;
  density: (typeof densities)[number]["id"];
};

export const defaultAppearance: Appearance = { theme: "graphite", accent: "seafoam", customAccent: "#47cbb7", density: "comfortable" };

const hexColor = /^#[0-9a-f]{6}$/i;

const storageKey = "kymber.appearance";

export function readAppearance(): Appearance {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    return {
      theme: themes.find(({ id }) => id === stored?.theme)?.id ?? defaultAppearance.theme,
      accent: stored?.accent === "custom" ? "custom" : (accents.find(({ id }) => id === stored?.accent)?.id ?? defaultAppearance.accent),
      customAccent: hexColor.test(stored?.customAccent) ? stored.customAccent : defaultAppearance.customAccent,
      density: densities.find(({ id }) => id === stored?.density)?.id ?? defaultAppearance.density,
    };
  } catch {
    return defaultAppearance;
  }
}

export function applyAppearance(appearance: Appearance) {
  const root = document.documentElement;
  root.dataset.theme = appearance.theme;
  root.dataset.accent = appearance.accent;
  root.dataset.density = appearance.density;
  for (const name of ["--color-seafoam", "--color-jade", "--color-pine", "--color-on-accent"]) root.style.removeProperty(name);
  if (appearance.accent === "custom") {
    const color = appearance.customAccent;
    root.style.setProperty("--color-seafoam", color);
    root.style.setProperty("--color-jade", `color-mix(in oklab, ${color} 82%, black)`);
    root.style.setProperty("--color-pine", `color-mix(in oklab, ${color} 62%, black)`);
    if (luminance(color) < 0.18) root.style.setProperty("--color-on-accent", "#ffffff");
  }
  const canvas = themes.find(({ id }) => id === appearance.theme)?.canvas;
  if (canvas) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", canvas);
}

export function saveAppearance(appearance: Appearance) {
  applyAppearance(appearance);
  try {
    localStorage.setItem(storageKey, JSON.stringify(appearance));
  } catch {
    return;
  }
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
