import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://tresestados.design",
  trailingSlash: "never",
  i18n: {
    defaultLocale: "es",
    locales: ["es", "en"],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  integrations: [
    mdx(),
    sitemap({
      i18n: { defaultLocale: "es", locales: { es: "es-ES", en: "en-GB" } },
      changefreq: "monthly",
      priority: 0.7,
      lastmod: new Date(),
    }),
  ],
  build: {
    format: "file",
  },
});
