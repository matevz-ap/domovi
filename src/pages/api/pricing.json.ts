import type { APIRoute } from "astro";
import { pricing, pricingGaps, pricingZsv, ZSV_NOTE } from "@/lib/data";

export const GET: APIRoute = () =>
  Response.json({
    currency: "EUR",
    note: "Nastanitev in prehrana po zakonu o dolgotrajni oskrbi, iz uradnih cenikov domov.",
    homes: pricing.map((p) => ({
      slug: p.slug,
      name: p.name,
      city: p.address.city,
      regions: p.regions,
      effectiveDate: p.effective_date,
      monthlyFrom: p.min,
      monthlyTo: p.max,
      absenceDeductionDaily: p.absence_deduction_daily,
      rooms: p.room_pricing.map((r) => ({ type: r.room_type, daily: r.daily_rate, monthly: r.monthly_rate })),
      source: p.sourceUrl,
      pricingPage: p.pricing_page,
    })),
    oldSystem: {
      note: ZSV_NOTE,
      homes: pricingZsv.map((p) => ({
        slug: p.slug,
        name: p.name,
        city: p.address.city,
        regions: p.regions,
        effectiveDate: p.effective_date,
        careLevel: p.care_level ?? null,
        monthlyFrom: p.min,
        monthlyTo: p.max,
        rooms: p.room_pricing.map((r) => ({ type: r.room_type, daily: r.daily_rate, monthly: r.monthly_rate })),
        source: p.sourceUrl,
        pricingPage: p.pricing_page,
      })),
    },
    withoutPriceList: pricingGaps,
  });
