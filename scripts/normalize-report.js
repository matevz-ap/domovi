// Turns the model's extraction into the flat shape the site expects, and rejects
// output that would break the build.
//
// The report lists some homes as a parent row plus sub-unit rows ("4/1 - Enota Tabor").
// Sometimes the model keeps that hierarchy and sometimes it flattens it, so we always
// flatten here:
//   - sub-units report their own waiting lists: emit one row per unit,
//     named "<parent> - <unit>" with id 4.1, 4.2, ... and no parent row
//   - only the parent reports a waiting list: emit the parent row alone
import fs from "fs";
import { fileURLToPath } from "url";

const SUB_ID = /^(\d+)\s*[/.]\s*(\d+)$/;
const SEAT_SUFFIX = /[\s,–-]+sedež zavoda\s*$/i;

const hasLetter = (s) => /\p{L}/u.test(s ?? "");
const cleanName = (s) =>
  String(s ?? "")
    .replace(/^[\s\-–]+/, "")
    .replace(SEAT_SUFFIX, "")
    .trim();
const isUnitStub = (s) => /^\s*[-–]/.test(s ?? "") || !hasLetter(cleanName(s));
const hasData = (f) => f.registeredApplications != null || f.activeApplications != null;

/** Returns [parentId, unitNo] for a sub-unit row, or null for a top-level row. */
const subId = (f) => {
  const m = String(f.id).match(SUB_ID);
  if (m && (typeof f.id === "string" || !Number.isInteger(f.id))) return [Number(m[1]), Number(m[2])];
  return null;
};

function flattenRegion(facilities) {
  // One group per top-level row; unit rows attach to the latest group with their parent id.
  // Top-level ids can repeat (the model sometimes gives every unit the parent's plain id),
  // so each top-level row gets its own group rather than overwriting an earlier one.
  const groups = [];
  const latest = new Map();
  let last = null;

  for (const f of facilities) {
    let sid = subId(f);
    // A unit row whose id lost its "/n" part but whose name still starts with a dash.
    if (!sid && /^\s*[-–]/.test(f.name ?? "") && last) sid = [last.id, last.subs.length + 1];
    if (sid) {
      const [p, n] = sid;
      let g = latest.get(p);
      if (!g) {
        g = { id: p, parent: null, subs: [] };
        groups.push(g);
        latest.set(p, g);
      }
      g.subs.push({ ...f, _n: n });
    } else {
      last = { id: Number(f.id), parent: f, subs: [] };
      groups.push(last);
      latest.set(last.id, last);
    }
  }

  const out = [];
  for (const { id, parent, subs } of groups) {
    const parentName = parent ? cleanName(parent.name) : "";
    const type = parent?.type ?? subs.find((u) => u.type)?.type ?? null;

    const parentHasData = parent != null && hasData(parent);
    const subsHaveData = subs.some(hasData);
    // Drop whichever level carries only capacities, so beds are not counted twice.
    const keepParent = parent != null && (parentHasData || !subsHaveData);
    const keepSubs = subs.length > 0 && (subsHaveData || parent == null);

    if (keepParent) out.push({ ...parent, type, id, name: parentName });
    if (keepSubs) {
      for (const { _n, ...u } of subs) {
        const unit = cleanName(u.name);
        // "- Enota Tabor" is only meaningful under its parent; already-flat names stay as they are.
        const name = isUnitStub(u.name) ? [parentName, unit].filter(hasLetter).join(" - ") : unit;
        out.push({ ...u, type: u.type ?? type, id: Number(`${id}.${_n}`), name });
      }
    }
  }
  return out;
}

export function normalizeReport(report) {
  const regions = report?.data?.regions;
  if (!Array.isArray(regions)) return report;
  return {
    ...report,
    data: {
      ...report.data,
      regions: regions.map((r) => ({ ...r, facilities: flattenRegion(r.facilities ?? []) })),
    },
  };
}

/** Throws with every problem found, so a bad extraction never gets committed. */
export function validateReport(report) {
  const problems = [];
  const d = report?.data;
  if (!d) throw new Error("Report has no data");
  if (!Array.isArray(d.regions) || d.regions.length < 5) problems.push(`only ${d.regions?.length ?? 0} regions`);
  if (typeof d.grandTotals?.allApplications?.freeSpots !== "number") problems.push("missing grandTotals");

  for (const r of d.regions ?? []) {
    if (!r.facilities?.length) problems.push(`${r.name}: no facilities`);
    const seen = new Set();
    for (const f of r.facilities ?? []) {
      const where = `${r.name} #${f.id}`;
      if (!hasLetter(f.name)) problems.push(`${where}: missing name (${JSON.stringify(f.name)})`);
      if (typeof f.capacity !== "number") problems.push(`${where}: capacity is not a number`);
      if (seen.has(f.name)) problems.push(`${where}: duplicate name ${JSON.stringify(f.name)}`);
      seen.add(f.name);
    }
    for (const f of r.facilities ?? []) {
      if (!["J", "Z", "P"].includes(f.type)) console.warn(`Warning: ${r.name} #${f.id} has type ${JSON.stringify(f.type)}`);
    }
    const expected = r.totals?.totalApplications?.capacity;
    const sum = (r.facilities ?? []).reduce((a, f) => a + (f.capacity || 0), 0);
    if (typeof expected === "number" && sum !== expected) {
      // Model misreads happen; report it but don't block the day's data on it.
      console.warn(`Warning: ${r.name} capacities sum to ${sum}, report total is ${expected}`);
    }
  }
  if (problems.length) throw new Error(`Extraction failed validation:\n  - ${problems.join("\n  - ")}`);
}

// CLI: node scripts/normalize-report.js src/data/2026-12-22.json  (rewrites the file in place)
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of process.argv.slice(2)) {
    const report = normalizeReport(JSON.parse(fs.readFileSync(file, "utf-8")));
    validateReport(report);
    fs.writeFileSync(file, JSON.stringify(report, null, 2));
    console.log("Normalized", file);
  }
}
