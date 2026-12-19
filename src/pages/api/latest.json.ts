import type { APIRoute } from "astro";
import { extractedAt, facilities, headline, isCounted, legend, pricingByFacility, regionStats, reportIsoDate, source, SPECIAL_NOTE } from "@/lib/data";
import { SITE } from "@/lib/markdown";

export const GET: APIRoute = () =>
  Response.json({
    reportDate: reportIsoDate,
    extractedAt,
    source,
    legend,
    totalsNote: `${SPECIAL_NOTE} activeApplicants/registeredApplicants are the official figures and include them.`,
    totals: {
      facilities: headline.facilityCount,
      capacity: headline.capacity,
      freeSpots: headline.freeSpots,
      occupancyPct: Number(headline.occupancy.toFixed(2)),
      activeApplications: headline.activeApplications,
      registeredApplications: headline.registeredApplications,
      activeApplicants: headline.activeApplicants,
      registeredApplicants: headline.registeredApplicants,
    },
    regions: regionStats.map(({ history, key, ...r }) => r),
    facilities: facilities.map((f) => {
      const p = pricingByFacility.get(f.key);
      return {
        slug: f.slug,
        name: f.name,
        region: f.region,
        type: f.type,
        countedInTotals: isCounted(f),
        capacity: f.capacity,
        freeSpots: f.freeSpots,
        activeApplications: f.activeApplications,
        registeredApplications: f.registeredApplications,
        activeApplicationsPerBed: f.pressure === null ? null : Number(f.pressure.toFixed(3)),
        monthlyPriceFrom: p?.min ?? null,
        monthlyPriceTo: p?.max ?? null,
        url: `${SITE}/dom/${f.slug}/`,
      };
    }),
  });
