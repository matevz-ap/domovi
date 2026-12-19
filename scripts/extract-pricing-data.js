import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OPENROUTER_API_KEY = process.env.OPEN_ROUTER;
const MODEL = process.env.MODEL || "anthropic/claude-sonnet-4";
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
      },
      description: "A list of available room configurations and their total costs",
    },
    absence_deduction_daily: {
      type: "number",
      description: "The daily credit/discount for announced absence",
    },
  },
  required: ["name", "address", "effective_date", "room_pricing", "absence_deduction_daily"],
};

async function extractPricingFromPdf(fileUrl, pdfEngine = "pdf-text") {
  console.log("Extracting pricing from:", fileUrl);

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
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
        {
          role: "user",
          content: [
            { type: "text", text: "Extract the pricing data from this PDF." },
            {
              type: "file",
              file: {
                filename: "cenik.pdf",
                file_data: fileUrl,
              },
            },
          ],
        },
      ],
      plugins: [
        // Scanned PDFs need "mistral-ocr"; set pdf_engine on the source entry.
        { id: "file-parser", pdf: { engine: pdfEngine } },
      ],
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
 *   node scripts/extract-pricing-data.js             all sources except status "manual"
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
  const runnable = SOURCES.filter((s) => s.status !== "manual" && s.pdf_url);
  if (args.includes("--missing")) {
    return runnable.filter((s) => s.status === "missing" || s.status === "error");
  }
  return runnable;
}

async function main() {
  const pricingDir = path.join(__dirname, "..", "src", "data", "pricing");
  fs.mkdirSync(pricingDir, { recursive: true });

  for (const source of selectSources(process.argv.slice(2))) {
    if (!source.pdf_url) {
      console.warn(`Skipping ${source.slug}: no pdf_url`);
      continue;
    }
    try {
      const { name: _extractedName, ...pricing } = await extractPricingFromPdf(
        source.pdf_url,
        source.pdf_engine,
      );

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
  }

  fs.writeFileSync(SOURCES_PATH, JSON.stringify(SOURCES, null, 2) + "\n");
  console.log("Pricing extraction complete!");
}

main();
