import type { APIRoute } from "astro";
import { SPECIAL_NOTE, trend } from "@/lib/data";

export const GET: APIRoute = () => Response.json({ scope: "Slovenija", note: SPECIAL_NOTE, points: trend });
