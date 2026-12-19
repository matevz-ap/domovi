// @ts-check
import { defineConfig, fontProviders } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";

/** @type {NonNullable<NonNullable<import("astro").AstroUserConfig["experimental"]>["fonts"]>} */
const FONTS = [
  {
    provider: fontProviders.google(),
    name: "Inter",
    cssVariable: "--font-sans",
    weights: ["100 900"],
    subsets: ["latin", "latin-ext"],
  },
  {
    provider: fontProviders.google(),
    name: "Fraunces",
    cssVariable: "--font-display-family",
    weights: ["300 800"],
    styles: ["normal", "italic"],
    subsets: ["latin", "latin-ext"],
  },
  {
    provider: fontProviders.google(),
    name: "JetBrains Mono",
    cssVariable: "--font-mono-family",
    weights: ["400 700"],
    subsets: ["latin", "latin-ext"],
  },
];

export default defineConfig({
  site: "https://domovi.mapsoft.net",
  integrations: [sitemap()],
  experimental: {
    fonts: FONTS,
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
