import fs from "fs";
import path from "path";
import os from "os";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OPENROUTER_API_KEY = process.env.OPEN_ROUTER;
const MODEL = process.env.MODEL || "meta/muse-ember-1.1";
const PROMPT = fs.readFileSync(path.join(__dirname, "pricing-prompt.txt"), "utf-8");
const SOURCES_PATH = path.join(__dirname, "pricing-sources.json");
const SOURCES = JSON.parse(fs.readFileSync(SOURCES_PATH, "utf-8"));

if (!OPENROUTER_API_KEY) {
  console.error("Error: OPEN_ROUTER environment variable is required");
  process.exit(1);
}

const SCHEMA = {
  type: "object",
  properties: {
    name: {
      type: "string",
      description: "Full official name of the facility",
    },
    address: {
      type: "object",
      properties: {
        street: { type: "string", description: "The name of the street" },
        number: { type: "string", description: "The building or house number" },
        post_code: { type: "string", description: "The postal/zip code" },
        city: { type: "string", description: "The city or settlement name" },
      },
      required: ["street", "number", "post_code", "city"],
      additionalProperties: false,
    },
    effective_date: {
      type: "string",
      description: "The date the price list becomes valid (ISO format YYYY-MM-DD)",
    },
    room_pricing: {
      type: "array",
      items: {
        type: "object",
        properties: {
          room_type: {
            type: "string",
            description: "Description of the room type and its features",
          },
          daily_rate: {
            type: "number",
            description: "The price per day in EUR",
          },
          monthly_rate: {
            type: "number",
            description: "The average monthly price (based on 30.417 days)",
          },
        },
        required: ["room_type", "daily_rate", "monthly_rate"],
        additionalProperties: false,
      },
      description: "A list of available room configurations and their total costs",
    },
    absence_deduction_daily: {
      type: ["number", "null"],
      description: "The daily credit/discount for announced absence",
    },
  },
  required: ["name", "address", "effective_date", "room_pricing", "absence_deduction_daily"],
  additionalProperties: false,
};

const CONCURRENCY = Number(process.env.CONCURRENCY || 6);
const DOWNLOAD_TIMEOUT_MS = 60_000;
const MODEL_TIMEOUT_MS = 180_000;

async function download(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Fetching ${url} failed: ${res.status}`);
  return res;
}

function htmlToText(html) {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|tr|li|h\d|table)>|<br\s*\/?>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&euro;/g, "€")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/**
 * Builds the user message for a source. format is "pdf" (default), "html" (a web page
 * with the price list), "docx", "doc" or "image". PDFs go through OCR by default ("mistral-ocr"), since
 * plain text extraction silently returns nothing for scanned or oddly encoded files.
 */
async function buildContent(source) {
  const format = source.format || "pdf";
  const instruction = { type: "text", text: "Extract the pricing data from this price list." };
  if (format === "html") {
    const res = await download(source.pdf_url);
    const text = htmlToText(await res.text()).slice(0, 60000);
    return { content: [instruction, { type: "text", text }], plugins: [] };
  }
  if (format === "docx") {
    const res = await download(source.pdf_url);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cenik-"));
    const file = path.join(dir, "cenik.docx");
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf-8" });
    fs.rmSync(dir, { recursive: true, force: true });
    const text = htmlToText(xml.replace(/<\/w:p>/g, "</p>").replace(/<\/w:tc>/g, "</td>")).slice(0, 60000);
    return { content: [instruction, { type: "text", text }], plugins: [] };
  }
  if (format === "doc") {
    // Old binary Word file: needs textutil (macOS) or antiword (Linux) on the machine.
    const res = await download(source.pdf_url);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cenik-"));
    const file = path.join(dir, "cenik.doc");
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    let text;
    try {
      text = execFileSync("textutil", ["-convert", "txt", "-stdout", file], { encoding: "utf-8" });
    } catch {
      text = execFileSync("antiword", [file], { encoding: "utf-8" });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    return { content: [instruction, { type: "text", text: text.slice(0, 60000) }], plugins: [] };
  }
  if (format === "image") {
    return {
      content: [instruction, { type: "image_url", image_url: { url: source.pdf_url } }],
      plugins: [],
    };
  }
  // Send the bytes rather than the URL: OpenRouter refuses http:// links and some sites block it.
  const pdf = Buffer.from(await (await download(source.pdf_url)).arrayBuffer());
  return {
    content: [
      instruction,
      {
        type: "file",
        file: { filename: "cenik.pdf", file_data: `data:application/pdf;base64,${pdf.toString("base64")}` },
      },
    ],
    plugins: [{ id: "file-parser", pdf: { engine: source.pdf_engine || "mistral-ocr" } }],
  };
}

async function extractPricing(source) {
  console.log("Extracting pricing from:", source.pdf_url);
  const { content: userContent, plugins } = await buildContent(source);

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "eldercare_pricing",
          schema: SCHEMA,
          strict: true,
        },
      },
      messages: [
        { role: "system", content: PROMPT },
        { role: "user", content: userContent },
      ],
      plugins,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter API error: ${response.status} - ${errorText}`);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("No content in OpenRouter response");
  }

  // Parse JSON from response
  let parsed;
  if (typeof content === "string") {
    // Handle markdown code blocks
    let jsonStr = content;
    const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }
    parsed = JSON.parse(jsonStr);
  } else {
    parsed = content;
  }

  return parsed;
}

/**
 * Usage:
 *   node scripts/extract-pricing-data.js             all sources with status ok/missing/error
 *   node scripts/extract-pricing-data.js --missing   only sources with status "missing" or "error"
 *   node scripts/extract-pricing-data.js <slug>...   only the given sources
 */
function selectSources(args) {
  const slugs = args.filter((a) => !a.startsWith("--"));
  if (slugs.length) {
    const unknown = slugs.filter((slug) => !SOURCES.some((s) => s.slug === slug));
    if (unknown.length) {
      console.error("Unknown slug(s):", unknown.join(", "));
      process.exit(1);
    }
    return SOURCES.filter((s) => slugs.includes(s.slug));
  }
  // "zsv-only" and "not_found" entries have no long-term care price list to extract.
  const runnable = SOURCES.filter(
    (s) => ["ok", "missing", "error"].includes(s.status) && s.pdf_url,
  );
  if (args.includes("--missing")) {
    return runnable.filter((s) => s.status === "missing" || s.status === "error");
  }
  return runnable;
}

async function processSource(source, pricingDir) {
  try {
    const { name: _extractedName, ...pricing } = await extractPricing(source);
    // The document may show a head office address (e.g. SeneCura); the source's city wins.
    if (source.city) pricing.address.city = source.city;

    // Compute monthly prices here; models get the rounding wrong.
    pricing.room_pricing = pricing.room_pricing.map((room) => ({
      ...room,
      monthly_rate: Math.round(room.daily_rate * 30.417 * 100) / 100,
    }));
    if (!pricing.room_pricing.length) {
      throw new Error("No room prices found in the document");
    }

    const output = {
      slug: source.slug,
      name: source.name,
      ...pricing,
      pricing_page: source.pricing_page,
      _metadata: {
        source: source.pdf_url,
        extractedAt: new Date().toISOString(),
        script: "extract-pricing-data.js",
      },
    };

    const outputPath = path.join(pricingDir, `${source.slug}.json`);
    fs.writeFileSync(outputPath, JSON.stringify(output, null, 2) + "\n");
    console.log("Saved:", outputPath);

    source.status = "ok";
    source.effective_date = pricing.effective_date;
  } catch (error) {
    console.error(`Error extracting ${source.slug} (${source.pdf_url}):`, error.message);
    source.status = "error";
  }
  // Save progress after every source, so an interrupted run keeps what it did.
  fs.writeFileSync(SOURCES_PATH, JSON.stringify(SOURCES, null, 2) + "\n");
}

async function main() {
  const pricingDir = path.join(__dirname, "..", "src", "data", "pricing");
  fs.mkdirSync(pricingDir, { recursive: true });

  const queue = selectSources(process.argv.slice(2));
  console.log(`Extracting ${queue.length} source(s) with ${MODEL}, ${CONCURRENCY} at a time`);
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) await processSource(queue.shift(), pricingDir);
  });
  await Promise.all(workers);

  const counts = SOURCES.reduce((acc, s) => ({ ...acc, [s.status]: (acc[s.status] || 0) + 1 }), {});
  console.log("Pricing extraction complete!", counts);
}

main();
