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
 * Drawing widths per breakpoint, close to the real rendered width so SVG text stays ~10–11px.
 * `wide` charts span the full card row on desktop; the others sit in a 2-column grid.
 */
export const layouts = (wide = false) => [
  { cls: "hidden lg:block", w: wide ? 1100 : 540 },
  { cls: "hidden sm:block lg:hidden", w: 680 },
  { cls: "sm:hidden", w: 340 },
];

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
