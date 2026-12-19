import type { APIRoute, GetStaticPaths } from "astro";
import { facilities, type FacilityRow } from "@/lib/data";
import { facilityMarkdown } from "@/lib/markdown";

export const getStaticPaths: GetStaticPaths = () =>
  facilities.map((f) => ({ params: { slug: f.slug }, props: { facility: f } }));

export const GET: APIRoute = ({ props }) =>
  new Response(facilityMarkdown((props as { facility: FacilityRow }).facility), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
