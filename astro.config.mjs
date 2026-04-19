import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://tresestados.design",
  trailingSlash: "never",
  integrations: [mdx(), sitemap()],
  build: {
    format: "file",
  },
});
