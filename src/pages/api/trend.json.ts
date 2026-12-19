import type { APIRoute } from "astro";
import { trend } from "@/lib/data";

export const GET: APIRoute = () => Response.json({ scope: "Slovenija", points: trend });
