/** Small shared helpers for the pricing charts (all rendered at build time). */
import { pricing, type PricingRow } from "@/lib/data";

export const median = (values: number[]) => {
  if (!values.length) return 0;
  const a = [...values].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

export const r2 = (n: number) => Math.round(n * 100) / 100;
export const pct = (n: number, of: number) => `${r2((n / of) * 100)}%`;

export const range = (from: number, to: number, step: number) => {
  const out: number[] = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(v);
  return out;
};

const cheapest = pricing.map((p) => p.min);
const toneLo = Math.min(...cheapest);
const toneHi = Math.max(...cheapest);

/** Green (cheap) → terracotta (dear), keyed to the spread of cheapest rooms. */
export const tone = (v: number) => {
  const t = Math.max(0, Math.min(100, ((v - toneLo) / (toneHi - toneLo || 1)) * 100));
  return `color-mix(in oklch, var(--free), var(--wait) ${Math.round(t)}%)`;
};

/** Value for `data-price-mark`: the slugs a mark stands for, so filters can dim it. */
export const markOf = (homes: PricingRow[]) => `|${homes.map((h) => h.slug).join("|")}|`;

/**
 * The charts are drawn once (no per-breakpoint copies): the SVG has no viewBox, so
 * text stays at its real pixel size, and x positions are percentages of the plot width.
 * Marks that need path data sit in a nested `PLOT` svg stretched to the plot box.
 */
export const xAt = (lo: number, hi: number) => (v: number) => pct(v - lo, hi - lo);

/** Path-space x for the stretched nested svg (viewBox width `PLOT`). */
export const PLOT = 1000;
export const xPath = (lo: number, hi: number) => (v: number) => r2(((v - lo) / (hi - lo)) * PLOT);

/** Every other axis tick is hidden on phones, where the plot is narrow. */
export const sparse = (i: number) => (i % 2 ? "max-sm:hidden" : undefined);

export type RoomCategory = "shared" | "double" | "single" | "apartment";

export const ROOM_CATEGORIES: { id: RoomCategory; label: string }[] = [
  { id: "shared", label: "Tri- in večposteljna" },
  { id: "double", label: "Dvoposteljna" },
  { id: "single", label: "Enoposteljna" },
  { id: "apartment", label: "Apartma" },
];

/** Best-effort grouping of free-text room names from the price lists. */
export const roomCategory = (roomType: string): RoomCategory | null => {
  const t = roomType.toLocaleLowerCase("sl-SI");
  if (/apartma|garsonjer|suite/.test(t)) return "apartment";
  if (/eno\s*-?\s*posteljn|enoposteljn|1-posteljn/.test(t)) return "single";
  if (/dvo\s*-?\s*posteljn|dvoposteljn|2-posteljn/.test(t)) return "double";
  if (/tri|štiri|stiri|pet|več|vec|[3-6]-posteljn/.test(t)) return "shared";
  return null;
};
