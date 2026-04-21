import rss from "@astrojs/rss";
import { corpus } from "../content/corpus";
import type { APIContext } from "astro";

export async function GET(context: APIContext) {
  const site = context.site?.toString() ?? "https://tresestados.design";

  const items = corpus
    .filter((entry) => entry.status === "published" && entry.path)
    .map((entry) => {
      const link = entry.path!;
      const pubDate = parseDate(entry.date);
      return {
        title: `Nº ${entry.cat} · ${entry.title}`,
        link,
        pubDate,
        description: entry.title,
      };
    });

  return rss({
    title: "Tres Estados del Design System · corpus",
    description:
      "Manifiesto y corpus canónico sobre los tres estados del design system: clásico, agéntico y plástico. Editado por Joan Arbó.",
    site,
    items,
    trailingSlash: false,
    customData: `<language>es</language><docs>https://www.rssboard.org/rss-specification</docs>`,
  });
}

function parseDate(raw?: string): Date {
  if (!raw) return new Date("2026-05-01");
  if (raw.match(/^\d{4}-\d{2}$/)) return new Date(`${raw}-01`);
  if (raw.match(/^\d{4}-Q[1-4]$/)) {
    const [year, q] = raw.split("-Q");
    const month = (parseInt(q, 10) - 1) * 3 + 1;
    return new Date(`${year}-${String(month).padStart(2, "0")}-01`);
  }
  if (raw.match(/^\d{4}-\d{2}-\d{2}$/)) return new Date(raw);
  return new Date("2026-05-01");
}
