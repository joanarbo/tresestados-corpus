/*
 * i18n dictionary for microcopy shared across ES and EN surfaces.
 * Keys are intentionally short and semantic. Add new strings here
 * before referencing them in components.
 */

export type Locale = "es" | "en";

export const defaultLocale: Locale = "es";

export const localeLabels: Record<Locale, string> = {
  es: "Español",
  en: "English",
};

export const ui = {
  es: {
    "nav.editorial": "Editorial",
    "nav.estados": "Estados",
    "nav.catalogo": "Catálogo",
    "nav.manifiesto": "Manifiesto",
    "nav.colofon": "Colofón",
    "nav.estado1.full": "Estado 1 · Clásico",
    "nav.estado2.full": "Estado 2 · Agéntico",
    "nav.estado3.full": "Estado 3 · Plástico",
    "nav.compendio": "Compendio",
    "nav.cambios": "Cambios",
    "lang.switch": "Cambiar a inglés",
    "lang.other": "English",
    "lang.current": "Español",
    "crumb.portada": "Portada",
    "crumb.privacidad": "Privacidad",
    "crumb.cambios": "Cambios",
    "crumb.compendio": "Compendio",
    "crumb.componente": "Compendio · Componente",
    "crumb.tecnica": "Compendio · Técnica",
    "crumb.caso": "Compendio · Caso",
    "crumb.glosario": "Compendio · Glosario",
    "crumb.receta": "Compendio · Receta",
    "breadcrumb.prefix": "▸",
    "footer.aqui": "donde vive el método",
    "footer.instituto": "donde el método se practica con otras manos",
    "footer.joan": "donde pienso en primera persona",
    "footer.triangulacion": "Triangulación",
    "footer.operativo": "Operativo",
    "footer.este-sitio": "Este sitio",
    "meta.publicado": "Publicado",
    "meta.lectura": "Lectura",
    "action.leer-manifiesto": "Leer el manifiesto",
    "action.explorar-compendio": "Explorar el Compendio",
    "action.proponer-correccion": "Proponer corrección",
    "action.siguiente-paso": "Siguiente paso sugerido",
    "rss.title": "Tres Estados del Design System · corpus",
    "rss.description":
      "Manifiesto y corpus canónico sobre los tres estados del design system: clásico, agéntico y plástico. Editado por Joan Arbó.",
  },
  en: {
    "nav.editorial": "Editorial",
    "nav.estados": "States",
    "nav.catalogo": "Catalogue",
    "nav.manifiesto": "Manifesto",
    "nav.colofon": "Colophon",
    "nav.estado1.full": "State 1 · Classical",
    "nav.estado2.full": "State 2 · Agentic",
    "nav.estado3.full": "State 3 · Plastic",
    "nav.compendio": "Compendium",
    "nav.cambios": "Changes",
    "lang.switch": "Switch to Spanish",
    "lang.other": "Español",
    "lang.current": "English",
    "crumb.portada": "Home",
    "crumb.privacidad": "Privacy",
    "crumb.cambios": "Changes",
    "crumb.compendio": "Compendium",
    "crumb.componente": "Compendium · Component",
    "crumb.tecnica": "Compendium · Technique",
    "crumb.caso": "Compendium · Case study",
    "crumb.glosario": "Compendium · Glossary",
    "crumb.receta": "Compendium · Recipe",
    "breadcrumb.prefix": "▸",
    "footer.aqui": "where the method lives",
    "footer.instituto": "where the method is practised with other hands",
    "footer.joan": "where I think in first person",
    "footer.triangulacion": "Triangulation",
    "footer.operativo": "Operational",
    "footer.este-sitio": "This site",
    "meta.publicado": "Published",
    "meta.lectura": "Reading",
    "action.leer-manifiesto": "Read the manifesto",
    "action.explorar-compendio": "Explore the Compendium",
    "action.proponer-correccion": "Suggest a correction",
    "action.siguiente-paso": "Suggested next step",
    "rss.title": "Three States of the Design System · corpus",
    "rss.description":
      "Manifesto and canonical corpus on the three states of the design system: classical, agentic, and plastic. Edited by Joan Arbó.",
  },
} as const;

export type UIKey = keyof (typeof ui)["es"];

export function t(locale: Locale, key: UIKey): string {
  return ui[locale][key] ?? ui.es[key];
}

export function getLocaleFromPath(pathname: string): Locale {
  if (pathname === "/en" || pathname.startsWith("/en/")) return "en";
  return "es";
}

/*
 * Map a given pathname in any locale to the equivalent in the target locale.
 * For Fase 1 only core pages have EN versions; others fall back to the ES
 * route and the language switcher exposes that in the caption.
 */

const bilingualPaths: Record<string, { es: string; en: string }> = {
  "/": { es: "/", en: "/en" },
  "/manifiesto": { es: "/manifiesto", en: "/en/manifesto" },
  "/estados/estado-1": { es: "/estados/estado-1", en: "/en/states/state-1" },
  "/estados/estado-2": { es: "/estados/estado-2", en: "/en/states/state-2" },
  "/estados/estado-3": { es: "/estados/estado-3", en: "/en/states/state-3" },
  "/colofon": { es: "/colofon", en: "/en/colophon" },
  "/cambios": { es: "/cambios", en: "/en/changes" },
  "/privacidad": { es: "/privacidad", en: "/en/privacy" },
  "/componer": { es: "/componer", en: "/en/compose" },
};

export function toLocalePath(currentPath: string, targetLocale: Locale): string | null {
  const clean = currentPath.replace(/\/$/, "") || "/";
  for (const key of Object.keys(bilingualPaths)) {
    const pair = bilingualPaths[key];
    if (pair.es === clean || pair.en === clean) {
      return pair[targetLocale];
    }
  }
  return null;
}

export function hasEnglishVersion(currentPath: string): boolean {
  return toLocalePath(currentPath, "en") !== null;
}
