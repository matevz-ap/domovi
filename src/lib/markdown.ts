/**
 * Plain-text / Markdown renderings of the site data, for AI agents and search crawlers.
 * Served at /llms.txt, /llms-full.txt, /index.md and /dom/<slug>.md.
 */
import {
  extractedAt,
  facilities,
  facilityHistory,
  fmt,
  fmtEur,
  fmtPct,
  headline,
  legend,
  pricing,
  pricingByFacility,
  pricingGaps,
  pricingZsv,
  ZSV_NOTE,
  SPECIAL_NOTE,
  regionStats,
  reportDate,
  reportIsoDate,
  source,
  type FacilityRow,
  type PricingRow,
} from "./data";

export const SITE = "https://domovi.mapsoft.net";

const cell = (v: unknown) => String(v ?? "—").replace(/\|/g, "\\|").replace(/\n/g, " ");
export const mdTable = (head: string[], rows: unknown[][]) =>
  [
    `| ${head.map(cell).join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
  ].join("\n");

const num = (n: number | string | null | undefined) =>
  typeof n === "number"
    ? fmt(n)
    : n == null || n === ""
      ? "—"
      : /^\d+$/.test(String(n).trim())
        ? fmt(Number(n))
        : String(n);

/** "2026-12-19" → "19. 12. 2026" */
export const slDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${Number(d)}. ${Number(m)}. ${y}`;
};
const eur2 = (n: number) => fmtEur(n, 2);

export const facilityUrl = (f: FacilityRow) => `${SITE}/dom/${f.slug}/`;
export const facilityMdUrl = (f: FacilityRow) => `${SITE}/dom/${f.slug}.md`;

const typeText = (f: FacilityRow) => legend?.[f.type] ?? f.type;

/** One-sentence plain summary of a facility; reused in HTML so pages and Markdown say the same thing. */
export const facilitySentence = (f: FacilityRow) => {
  const parts = [`Na dan ${slDate(reportIsoDate)} ima ${f.name} (regija ${f.region}) ${fmt(f.capacity)} mest`];
  parts.push(
    f.freeSpots === null
      ? "podatka o prostih mestih ni"
      : f.freeSpots === 0
        ? "nobenega prostega mesta"
        : `${fmt(f.freeSpots)} ${f.freeSpots === 1 ? "prosto mesto" : "prostih mest"}`,
  );
  let s = parts.join(", ");
  if (typeof f.activeApplications === "number") {
    s += ` in ${fmt(f.activeApplications)} aktivnih prošenj`;
    if (f.pressure !== null) s += ` (${f.pressure.toLocaleString("sl-SI", { maximumFractionDigits: 1 })} prošnje na posteljo)`;
  }
  return s + ".";
};

const priceSentence = (p: PricingRow | undefined) =>
  p?.isZsv
    ? `Cena po starem sistemu, ki že vključuje oskrbo (${p.care_level ?? "najnižja kategorija"}), je od ${fmtEur(p.min)} do ${fmtEur(p.max)} na mesec (cenik velja od ${p.effective_date ? slDate(p.effective_date) : "—"}). ${ZSV_NOTE}`
    : p
    ? `Mesečna cena oskrbe (nastanitev in prehrana) je od ${fmtEur(p.min)} do ${fmtEur(p.max)}, glede na tip sobe (cenik velja od ${p.effective_date ? slDate(p.effective_date) : "—"}).`
    : "Cenik tega doma ni na voljo v naši zbirki.";

const sourceBlock = () =>
  [
    `- Datum podatkov: ${reportDate} (${reportIsoDate})`,
    `- Zadnja posodobitev: ${extractedAt}`,
    `- Vir podatkov o kapacitetah: ${source}`,
    `- Spletna stran: ${SITE}/`,
  ].join("\n");

/* ---------- pieces ---------- */

const headlineMd = () =>
  [
    "## Povzetek za Slovenijo",
    "",
    mdTable(
      ["Kazalnik", "Vrednost"],
      [
        ["Domovi (brez posebnih zavodov)", fmt(headline.facilityCount)],
        ["Vseh postelj", fmt(headline.capacity)],
        ["Prostih mest", fmt(headline.freeSpots)],
        ["Zasedenost", fmtPct(headline.occupancy)],
        ["Aktivne prošnje", fmt(headline.activeApplications)],
        ["Aktivni prosilci (posamezne osebe)", fmt(headline.activeApplicants)],
        ["Prošenj na prosilca", headline.applicationsPerApplicant.toLocaleString("sl-SI", { maximumFractionDigits: 1 })],
        ["Aktivnih prosilcev na prosto mesto", fmt(headline.applicantsPerSpot)],
        ["Sprememba aktivnih prošenj v zadnjih 30 dneh", fmt(headline.month.activeApplications)],
      ],
    ),
    "",
    "Opomba: en prosilec lahko odda prošnjo v več domov, zato je prošenj več kot prosilcev.",
    `Opomba: ${SPECIAL_NOTE} Aktivni prosilci so uradna številka in vključujejo tudi prosilce za posebne zavode.`,
  ].join("\n");

const freeMd = () => {
  const rows = facilities
    .filter((f) => (f.freeSpots ?? 0) > 0)
    .sort((a, b) => (b.freeSpots ?? 0) - (a.freeSpots ?? 0));
  return [
    "## Domovi s prostimi mesti",
    "",
    rows.length
      ? mdTable(
          ["Dom", "Regija", "Prosta mesta", "Postelje"],
          rows.map((f) => [`[${f.name}](${facilityUrl(f)})`, f.region, num(f.freeSpots), num(f.capacity)]),
        )
      : "Trenutno noben dom ne poroča prostih mest.",
  ].join("\n");
};

const regionsMd = () =>
  [
    "## Regije",
    "",
    "Razvrščeno po številu aktivnih prošenj na posteljo (višje = daljša čakalna vrsta).",
    "",
    mdTable(
      ["Regija", "Domovi", "Postelje", "Prosto", "Aktivne prošnje", "Prošnje na posteljo"],
      regionStats.map((r) => [
        r.name,
        r.facilityCount,
        fmt(r.capacity),
        fmt(r.freeSpots),
        fmt(r.active),
        r.pressure.toLocaleString("sl-SI", { maximumFractionDigits: 1 }),
      ]),
    ),
  ].join("\n");

const facilitiesMd = () => {
  const byRegion = [...regionStats].sort((a, b) => a.name.localeCompare(b.name, "sl"));
  return [
    "## Vsi domovi po regijah",
    "",
    `Vrsta: ${Object.entries(legend ?? {}).map(([k, v]) => `${k} = ${v}`).join("; ")}.`,
    "Cena od = najcenejša soba na mesec (nastanitev in prehrana). * = cena po starem sistemu, ki že vključuje oskrbo (posebni zavod zunaj dolgotrajne oskrbe).",
    "",
    ...byRegion.flatMap((r) => [
      `### ${r.name}`,
      "",
      mdTable(
        ["Dom", "Vrsta", "Postelje", "Prosto", "Aktivne prošnje", "Cena od"],
        facilities
          .filter((f) => f.region === r.name)
          .map((f) => {
            const p = pricingByFacility.get(f.key);
            return [
              `[${f.name}](${facilityUrl(f)})`,
              f.type,
              num(f.capacity),
              num(f.freeSpots),
              num(f.activeApplications),
              p ? `${fmtEur(p.min)}${p.isZsv ? "*" : ""}` : "—",
            ];
          }),
      ),
      "",
    ]),
  ].join("\n");
};

const pricingSummaryMd = () =>
  [
    "## Cene",
    "",
    `Cenike imamo za ${pricing.length} domov. Mesečna cena oskrbe se giblje od ${fmtEur(Math.min(...pricing.map((p) => p.min)))} do ${fmtEur(Math.max(...pricing.map((p) => p.max)))}.`,
    "Cene so za nastanitev in prehrano po zakonu o dolgotrajni oskrbi, povzete iz uradnih cenikov domov.",
    "",
    mdTable(
      ["Dom", "Kraj", "Od / mesec", "Do / mesec", "Cenik velja od"],
      pricing.map((p) => [p.name, p.address.city, fmtEur(p.min), fmtEur(p.max), p.effective_date ?? "—"]),
    ),
  ].join("\n");

const pricingFullMd = () =>
  [
    "## Ceniki po domovih",
    "",
    ...pricing.flatMap((p) => [
      `### ${p.name} (${p.address.city})`,
      "",
      `Cenik velja od: ${p.effective_date ?? "—"}${p.sourceUrl ? ` · Vir: ${p.sourceUrl}` : ""}`,
      "",
      mdTable(
        ["Tip sobe", "Na dan", "Na mesec"],
        p.room_pricing.map((r) => [r.room_type, eur2(r.daily_rate), eur2(r.monthly_rate)]),
      ),
      "",
    ]),
    ...(pricingZsv.length
      ? [
          "## Ceniki po starem sistemu",
          "",
          ZSV_NOTE,
          "",
          ...pricingZsv.flatMap((p) => [
            `### ${p.name} (${p.address.city})`,
            "",
            `Cenik velja od: ${p.effective_date ?? "—"} · Kategorija: ${p.care_level ?? "—"}${p.sourceUrl ? ` · Vir: ${p.sourceUrl}` : ""}`,
            "",
            mdTable(
              ["Tip sobe", "Na dan", "Na mesec"],
              p.room_pricing.map((r) => [r.room_type, eur2(r.daily_rate), eur2(r.monthly_rate)]),
            ),
            "",
          ]),
        ]
      : []),
    pricingGaps.length ? "### Domovi brez objavljenega cenika dolgotrajne oskrbe" : "",
    "",
    ...pricingGaps.map((g) => `- ${g.name}${g.regions.length ? ` (${g.regions.join(", ")})` : ""}${g.url ? ` — ${g.url}` : ""}`),
  ].join("\n");

export const faq = () => [
  {
    q: "Koliko prostih mest je v domovih za starejše v Sloveniji?",
    a: `Na dan ${reportDate} je v ${fmt(headline.facilityCount)} domovih in zavodih skupaj ${fmt(headline.capacity)} postelj, prostih pa je ${fmt(headline.freeSpots)} (zasedenost ${fmtPct(headline.occupancy)}). Posebni zavodi za odrasle s posebnimi potrebami niso všteti.`,
  },
  {
    q: "Koliko ljudi čaka na dom za starejše?",
    a: `Aktivnih prosilcev je ${fmt(headline.activeApplicants)}, ki so oddali ${fmt(headline.activeApplications)} aktivnih prošenj. En prosilec pogosto odda prošnjo v več domov. Na eno prosto mesto pride približno ${fmt(headline.applicantsPerSpot)} aktivnih prosilcev.`,
  },
  {
    q: "Koliko stane dom za starejše?",
    a: `Mesečna cena nastanitve in prehrane je v domovih, za katere imamo cenik, od ${fmtEur(Math.min(...pricing.map((p) => p.min)))} do ${fmtEur(Math.max(...pricing.map((p) => p.max)))}, odvisno od doma in tipa sobe. Najcenejše so večposteljne sobe, najdražje enoposteljne sobe in apartmaji.`,
  },
  {
    q: "Kje je čakalna vrsta najdaljša?",
    a: `Največ aktivnih prošenj na posteljo ima regija ${regionStats[0].name} (${regionStats[0].pressure.toLocaleString("sl-SI", { maximumFractionDigits: 1 })} prošnje na posteljo), najmanj pa ${regionStats[regionStats.length - 1].name} (${regionStats[regionStats.length - 1].pressure.toLocaleString("sl-SI", { maximumFractionDigits: 1 })}).`,
  },
  {
    q: "Kaj pomeni aktivna prošnja?",
    a: "Aktivna prošnja je prošnja osebe, ki želi biti sprejeta takoj, ko se sprosti mesto. Vse vložene prošnje vključujejo tudi tiste, ki so oddane le »za vsak primer«.",
  },
  {
    q: "Od kod so podatki in kako pogosto se posodabljajo?",
    a: `Podatki o kapacitetah in prošnjah so iz dnevnega uradnega pregleda (${source}) in se samodejno posodabljajo vsak dan. Cene so povzete iz cenikov, ki jih domovi objavljajo na svojih spletnih straneh.`,
  },
];

const faqMd = () =>
  ["## Pogosta vprašanja", "", ...faq().flatMap(({ q, a }) => [`### ${q}`, "", a, ""])].join("\n");

const dataLinks = () =>
  [
    "## Strojno berljivi podatki",
    "",
    `- [Trenutno stanje vseh domov (JSON)](${SITE}/api/latest.json)`,
    `- [Ceniki (JSON)](${SITE}/api/pricing.json)`,
    `- [Dnevni trend za Slovenijo (JSON)](${SITE}/api/trend.json)`,
    `- [Celoten pregled v Markdownu](${SITE}/index.md)`,
    `- [Vse v eni datoteki](${SITE}/llms-full.txt)`,
  ].join("\n");

/* ---------- documents ---------- */

const intro = () =>
  [
    "# Domovi za starejše v Sloveniji — prosta mesta, čakalne vrste in cene",
    "",
    "> Neodvisen dnevni pregled zasedenosti, prostih mest, čakalnih vrst in cen vseh domov za starejše ter posebnih socialnovarstvenih zavodov v Sloveniji.",
    "",
    sourceBlock(),
  ].join("\n");

export const indexMarkdown = () =>
  [intro(), headlineMd(), freeMd(), regionsMd(), facilitiesMd(), pricingSummaryMd(), faqMd(), dataLinks()].join("\n\n") + "\n";

export const llmsFull = () =>
  [intro(), headlineMd(), freeMd(), regionsMd(), facilitiesMd(), pricingFullMd(), faqMd(), dataLinks()].join("\n\n") + "\n";

export const llmsTxt = () =>
  [
    "# Domovi za starejše v Sloveniji",
    "",
    `> Neodvisen dnevni pregled prostih mest, čakalnih vrst in cen ${fmt(headline.facilityCount)} domov za starejše v Sloveniji. Podatki z dne ${reportDate}: ${fmt(headline.capacity)} postelj, ${fmt(headline.freeSpots)} prostih, ${fmt(headline.activeApplicants)} aktivnih prosilcev.`,
    "",
    "Podatki o kapacitetah se vsak dan samodejno prenesejo iz uradnega pregleda prošenj in prostih mest; cene so povzete iz cenikov domov. Vsebina je v slovenščini. Vsak dom ima svojo stran (HTML in Markdown).",
    "",
    "## Pregled",
    "",
    `- [Celoten pregled (Markdown)](${SITE}/index.md): povzetek, prosta mesta, regije, vsi domovi, cene, pogosta vprašanja`,
    `- [Vse v eni datoteki](${SITE}/llms-full.txt): kot zgoraj, z vsemi ceniki po tipih sob`,
    "",
    "## Podatki (JSON)",
    "",
    `- [latest.json](${SITE}/api/latest.json): trenutno stanje vseh domov (kapaciteta, prosta mesta, prošnje, cena od)`,
    `- [pricing.json](${SITE}/api/pricing.json): ceniki po domovih in tipih sob`,
    `- [trend.json](${SITE}/api/trend.json): dnevni trend prostih mest in aktivnih prošenj za Slovenijo`,
    "",
    "## Domovi",
    "",
    ...[...facilities]
      .sort((a, b) => a.name.localeCompare(b.name, "sl"))
      .map((f) => `- [${f.name}](${facilityMdUrl(f)}): ${f.region}, ${fmt(f.capacity)} postelj, prosto ${num(f.freeSpots)}`),
    "",
  ].join("\n");

export const facilityMarkdown = (f: FacilityRow) => {
  const p = pricingByFacility.get(f.key);
  const history = facilityHistory(f, 30);
  const first = history[0];
  const changeLine =
    first && typeof first.activeApplications === "number" && typeof f.activeApplications === "number"
      ? `Od ${first.date} se je število aktivnih prošenj spremenilo za ${fmt(f.activeApplications - first.activeApplications)}.`
      : "";
  return (
    [
      `# ${f.name}`,
      "",
      `> ${facilitySentence(f)} ${priceSentence(p)}`,
      "",
      mdTable(
        ["Podatek", "Vrednost"],
        [
          ["Regija", f.region],
          ["Vrsta", typeText(f)],
          ["Postelje (kapaciteta)", num(f.capacity)],
          ["Prosta mesta", num(f.freeSpots)],
          ["Aktivne prošnje", num(f.activeApplications)],
          ["Vse vložene prošnje", num(f.registeredApplications)],
          ["Aktivne prošnje na posteljo", f.pressure === null ? "—" : f.pressure.toLocaleString("sl-SI", { maximumFractionDigits: 2 })],
        ],
      ),
      "",
      changeLine,
      "",
      ...(p
        ? [
            "## Cenik",
            "",
            `Cenik velja od: ${p.effective_date ?? "—"}${p.sourceUrl ? ` · Vir: ${p.sourceUrl}` : ""}`,
            "",
            mdTable(
              ["Tip sobe", "Na dan", "Na mesec"],
              p.room_pricing.map((r) => [r.room_type, eur2(r.daily_rate), eur2(r.monthly_rate)]),
            ),
            "",
          ]
        : []),
      ...(history.length > 1
        ? [
            "## Zadnjih 30 dni",
            "",
            mdTable(
              ["Datum", "Prosto", "Aktivne prošnje"],
              [...history].reverse().map((h) => [h.date, num(h.freeSpots), num(h.activeApplications)]),
            ),
            "",
          ]
        : []),
      "## Vir",
      "",
      sourceBlock(),
      `- Stran doma: ${facilityUrl(f)}`,
      "",
    ]
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
  );
};
