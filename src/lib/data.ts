import chartDataRaw from "../data/chart.json";
import pricingSourcesRaw from "../../scripts/pricing-sources.json";

export type FacilityType = "J" | "Z" | "P";

export interface Facility {
  id: number;
  type: FacilityType;
  name: string;
  capacity: number;
  freeSpots: number | null;
  registeredApplications: number | string | null;
  activeApplications: number | null;
}

interface Totals {
  capacity: number;
  freeSpots: number;
  registered: number;
  active: number;
}

export interface Region {
  name: string;
  facilities: Facility[];
  totals: {
    totalApplications: Totals;
    totalApplicants: { registered: number; active: number };
  };
}

interface Report {
  extractedAt: string;
  _metadata: { source: string; extractedAt: string };
  data: {
    reportDate: string;
    legend: Record<FacilityType, string>;
    regions: Region[];
    grandTotals: {
      allApplications: Totals;
      allApplicants: { registered: number; active: number };
    };
  };
}

export interface RoomPrice {
  room_type: string;
  daily_rate: number;
  monthly_rate: number;
}

export interface PricingEntry {
  slug: string;
  name: string;
  address: { city: string };
  effective_date: string;
  room_pricing: RoomPrice[];
  absence_deduction_daily: number | null;
  /** Page on the home's website that lists its price lists. */
  pricing_page: string | null;
  _metadata: { source: string | null; extractedAt: string; script: string };
}

export type PricingSourceStatus = "ok" | "missing" | "error" | "zsv-only" | "not_found" | "manual";

export interface PricingSource {
  slug: string;
  name: string;
  /** Official facility keys, "<REGION>:<id>", e.g. "CELJE:1". */
  facilities?: string[];
  website: string | null;
  pricing_page: string | null;
  pdf_url: string | null;
  effective_date: string | null;
  last_checked: string | null;
  status: PricingSourceStatus;
  notes?: string;
}

export interface TrendPoint {
  date: string;
  freeSpots: number;
  activeApplications: number;
}

/* ---------- formatting ---------- */

export const fmt = (n: number) => n.toLocaleString("sl-SI");
export const fmtPct = (n: number, digits = 1) =>
  `${n.toLocaleString("sl-SI", { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
export const fmtEur = (n: number, digits = 0) =>
  n.toLocaleString("sl-SI", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
export const fmtSigned = (n: number) =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}${fmt(Math.abs(n))}`;

const LOWER_WORDS = new Set(["na", "pri", "ob", "v"]);
export const titleCase = (s: string) =>
  s
    .toLocaleLowerCase("sl-SI")
    .split(" ")
    .map((w, i) =>
      i > 0 && LOWER_WORDS.has(w) ? w : w.charAt(0).toLocaleUpperCase("sl-SI") + w.slice(1),
    )
    .join(" ")
    // "Novo Mesto" reads oddly in Slovenian – only first word capitalised
    .replace(/^Novo Mesto$/, "Novo mesto");

export const shortDate = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${Number(d)}. ${Number(m)}.`;
};

/* ---------- loading ---------- */

const reportModules = import.meta.glob<Report>("../data/*.json", {
  eager: true,
  import: "default",
});

const reports = Object.entries(reportModules)
  .filter(([path]) => /\/\d{4}-\d{2}-\d{2}\.json$/.test(path))
  .map(([path, mod]) => ({ date: path.match(/(\d{4}-\d{2}-\d{2})\.json$/)![1], report: mod }))
  .sort((a, b) => a.date.localeCompare(b.date));

if (reports.length === 0) throw new Error("No data files found");

const latest = reports[reports.length - 1];
const previous = reports.length > 1 ? reports[reports.length - 2] : null;

export const report = latest.report;
export const reportIsoDate = latest.date;
export const { reportDate, regions, grandTotals, legend } = report.data;
export const source = report._metadata.source;
export const extractedAt = report._metadata.extractedAt;

const { allApplications, allApplicants } = grandTotals;

export const trend: TrendPoint[] = (chartDataRaw as TrendPoint[])
  .slice()
  .sort((a, b) => a.date.localeCompare(b.date));

/* ---------- headline numbers ---------- */

const prevTotals = previous?.report.data.grandTotals;

const pointDaysAgo = (days: number) => {
  const target = new Date(reportIsoDate);
  target.setDate(target.getDate() - days);
  const iso = target.toISOString().slice(0, 10);
  // last point on or before target
  return [...trend].reverse().find((p) => p.date <= iso) ?? trend[0];
};
const monthAgo = pointDaysAgo(30);

export const headline = {
  capacity: allApplications.capacity,
  freeSpots: allApplications.freeSpots,
  occupied: allApplications.capacity - allApplications.freeSpots,
  occupancy: ((allApplications.capacity - allApplications.freeSpots) / allApplications.capacity) * 100,
  activeApplications: allApplications.active,
  registeredApplications: allApplications.registered,
  activeApplicants: allApplicants.active,
  registeredApplicants: allApplicants.registered,
  applicantsPerSpot:
    allApplications.freeSpots > 0
      ? Math.round(allApplicants.active / allApplications.freeSpots)
      : allApplicants.active,
  applicationsPerApplicant: allApplications.active / allApplicants.active,
  facilityCount: regions.reduce((acc, r) => acc + r.facilities.length, 0),
  change: prevTotals
    ? {
        freeSpots: allApplications.freeSpots - prevTotals.allApplications.freeSpots,
        activeApplications: allApplications.active - prevTotals.allApplications.active,
        activeApplicants: allApplicants.active - prevTotals.allApplicants.active,
      }
    : null,
  month: {
    since: monthAgo.date,
    activeApplications: allApplications.active - monthAgo.activeApplications,
    freeSpots: allApplications.freeSpots - monthAgo.freeSpots,
  },
};

/* ---------- facilities ---------- */

export interface FacilityRow extends Facility {
  region: string;
  /** URL slug for /dom/<slug> */
  slug: string;
  /** "<REGION>:<id>" as used in scripts/pricing-sources.json */
  key: string;
  pressure: number | null; // active applications per bed
}

export const slugify = (s: string) =>
  s
    .toLocaleLowerCase("sl-SI")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const usedSlugs = new Set<string>();
const uniqueSlug = (name: string, region: string) => {
  let slug = slugify(name);
  if (usedSlugs.has(slug)) slug = `${slug}-${slugify(region)}`;
  for (let i = 2; usedSlugs.has(slug); i++) slug = `${slugify(name)}-${i}`;
  usedSlugs.add(slug);
  return slug;
};

export const facilities: FacilityRow[] = regions.flatMap((r) =>
  r.facilities.map((f) => ({
    ...f,
    region: titleCase(r.name),
    slug: uniqueSlug(f.name, r.name),
    key: `${r.name}:${f.id}`,
    pressure:
      typeof f.activeApplications === "number" && f.capacity > 0
        ? f.activeApplications / f.capacity
        : null,
  })),
);

export interface FacilityHistoryPoint {
  date: string;
  freeSpots: number | null;
  activeApplications: number | null;
}

/** Daily history for one facility, matched by name within its region (ids can shift between reports). */
export const facilityHistory = (f: FacilityRow, days = 90): FacilityHistoryPoint[] => {
  const regionName = f.key.split(":")[0];
  const points: FacilityHistoryPoint[] = [];
  for (const { date, report: r } of reports) {
    const reg = r.data.regions?.find((x) => x.name === regionName);
    const match = reg?.facilities.find((x) => x.name === f.name);
    if (match) points.push({ date, freeSpots: match.freeSpots, activeApplications: match.activeApplications });
  }
  return points.slice(-days);
};

export const facilitiesWithSpots = facilities
  .filter((f) => (f.freeSpots ?? 0) > 0)
  .sort((a, b) => (b.freeSpots ?? 0) - (a.freeSpots ?? 0));

export const typeLabel: Record<FacilityType, string> = {
  J: "Javni",
  Z: "Koncesija",
  P: "Posebni",
};

/* ---------- regions ---------- */

// per-region daily history of active applications, from every daily report
const regionHistory = new Map<string, number[]>();
for (const { report: r } of reports) {
  for (const reg of r.data.regions ?? []) {
    const arr = regionHistory.get(reg.name) ?? [];
    arr.push(reg.totals.totalApplications.active);
    regionHistory.set(reg.name, arr);
  }
}

export const regionStats = regions
  .map((r) => {
    const t = r.totals.totalApplications;
    const history = (regionHistory.get(r.name) ?? []).slice(-90);
    return {
      key: r.name,
      name: titleCase(r.name),
      capacity: t.capacity,
      freeSpots: t.freeSpots,
      active: t.active,
      applicants: r.totals.totalApplicants.active,
      occupancy: ((t.capacity - t.freeSpots) / t.capacity) * 100,
      pressure: t.active / t.capacity,
      facilityCount: r.facilities.length,
      history,
      change: history.length > 1 ? history[history.length - 1] - history[0] : 0,
    };
  })
  .sort((a, b) => b.pressure - a.pressure);

/* ---------- pricing ---------- */

const pricingModules = import.meta.glob<PricingEntry>("../data/pricing/*.json", {
  eager: true,
  import: "default",
});

const UNKNOWN = /^(neznano|unknown|n\/a)?$/i;
const isShouting = (w: string) => w.length > 2 && /\p{L}/u.test(w) && w === w.toLocaleUpperCase("sl-SI");
const KEEP_CAPS = new Set(["DEOS", "PE", "DSO", "DU", "CSO"]);
/** "DOM STAREJŠIH HRASTNIK" → "Dom starejših Hrastnik"-ish; leaves mixed case alone */
const tidyName = (s: string) => {
  const words = s.split(" ");
  if (words.every((w) => !/\p{L}/u.test(w) || isShouting(w) || w.length <= 2)) return titleCase(s);
  return words
    .map((w) => (isShouting(w) && !KEEP_CAPS.has(w.replace(/\W/g, "")) ? titleCase(w) : w))
    .join(" ");
};

const pricingSources = pricingSourcesRaw as PricingSource[];
const sourceBySlug = new Map(pricingSources.map((s) => [s.slug, s]));
const regionByKey = new Map(facilities.map((f) => [f.key, f.region]));
const typeByKey = new Map(facilities.map((f) => [f.key, f.type]));

/** Provider chains running several homes, matched by price-list slug. */
export const PRICING_CHAINS = [
  { id: "deos", name: "DEOS" },
  { id: "senecura", name: "SeneCura" },
  { id: "mavida", name: "Mavida" },
  { id: "vitadom", name: "Vitadom" },
] as const;

/** Price lists before this date are the first ones under the long-term care law. */
export const PRICING_BASELINE = "2025-12-01";

export const pricing = Object.values(pricingModules)
  // skip entries the extractor could not identify
  .filter((p) => p.room_pricing?.length && !UNKNOWN.test(p.address?.city?.trim() ?? ""))
  .map((p) => {
    const rooms = [...p.room_pricing].sort((a, b) => a.monthly_rate - b.monthly_rate);
    const source = sourceBySlug.get(p.slug);
    const facilityKeys = source?.facilities ?? [];
    const regions = [...new Set(facilityKeys.map((k) => regionByKey.get(k)).filter(Boolean))] as string[];
    return {
      ...p,
      name: tidyName(p.name),
      address: { ...p.address, city: tidyName(p.address.city) },
      room_pricing: rooms,
      min: rooms[0].monthly_rate,
      max: rooms[rooms.length - 1].monthly_rate,
      facilityKeys,
      regions,
      ownership: (() => {
        const types = facilityKeys.map((k) => typeByKey.get(k));
        return types.includes("Z") ? "Z" : types.includes("J") ? "J" : (types[0] ?? null);
      })() as FacilityType | null,
      chain: PRICING_CHAINS.find((c) => p.slug.startsWith(`${c.id}-`))?.id ?? null,
      sourceUrl: p._metadata?.source ?? source?.pdf_url ?? null,
      isNew: Boolean(p.effective_date && p.effective_date > PRICING_BASELINE),
    };
  })
  .sort((a, b) => a.min - b.min);

export type PricingRow = (typeof pricing)[number];

/** Options for the provider filter: ownership first, then chains (with counts). */
export const pricingProviders = [
  { value: "own:J", label: "Javni domovi", count: pricing.filter((p) => p.ownership === "J").length },
  { value: "own:Z", label: "Koncesionarji", count: pricing.filter((p) => p.ownership === "Z").length },
  ...PRICING_CHAINS.map((c) => ({
    value: `chain:${c.id}`,
    label: c.name,
    count: pricing.filter((p) => p.chain === c.id).length,
  })),
].filter((o) => o.count > 0);

/** Cheapest price list per official facility key. */
export const pricingByFacility = new Map<string, PricingRow>();
for (const p of pricing) {
  for (const key of p.facilityKeys) {
    if (!pricingByFacility.has(key)) pricingByFacility.set(key, p);
  }
}

/** Homes that publish no long-term care price list (only an old-system one, or nothing). */
export const pricingGaps = pricingSources
  .filter((s) => s.status === "zsv-only" || s.status === "not_found")
  .map((s) => ({
    name: s.name,
    status: s.status,
    regions: [...new Set((s.facilities ?? []).map((k) => regionByKey.get(k)).filter(Boolean))] as string[],
    url: s.pricing_page ?? s.website,
  }));

export const pricingCoverage = {
  facilities: pricingByFacility.size,
  total: facilities.length,
};

export const pricingExtent = pricing.length
  ? {
      min: Math.min(...pricing.map((p) => p.min)),
      max: Math.max(...pricing.map((p) => p.max)),
    }
  : { min: 0, max: 0 };
