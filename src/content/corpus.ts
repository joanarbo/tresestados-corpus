/*
 * corpus.ts — fuente canónica del inventario de tresestados.design.
 * Cada pieza lleva un número de catálogo único (Guillamet-style).
 * El CorpusNavigator lee este array para mostrar el estado del corpus.
 *
 * Reglas de numeración:
 *   000–099  ensayos y secciones editoriales
 *   100–199  fichas de Bullipedia (Fase 2+)
 *   Ø01–Øxx  vídeos y referencias audiovisuales
 *   Figures usan números dentro de 000–099 como metadato.
 */

export type CorpusStatus = "published" | "planned" | "draft";
export type CorpusPhase = 0 | 0.5 | 0.6 | 1 | 2 | 3 | 4;

export interface CorpusEntry {
  cat: string;
  title: string;
  status: CorpusStatus;
  phase: CorpusPhase;
  path?: string;
  date?: string;
  kind: "ensayo" | "ficha" | "video" | "figura" | "seccion";
}

export const corpus: CorpusEntry[] = [
  {
    cat: "001",
    title: "Manifiesto",
    kind: "ensayo",
    status: "published",
    phase: 0,
    path: "/manifiesto",
    date: "2026-05",
  },
  {
    cat: "002",
    title: "Estado 1 · Clásico",
    kind: "ensayo",
    status: "published",
    phase: 0,
    path: "/estados/estado-1",
    date: "2026-05",
  },
  {
    cat: "003",
    title: "Estado 2 · Agéntico",
    kind: "ensayo",
    status: "published",
    phase: 0,
    path: "/estados/estado-2",
    date: "2026-05",
  },
  {
    cat: "004",
    title: "Estado 3 · Plástico",
    kind: "ensayo",
    status: "published",
    phase: 0,
    path: "/estados/estado-3",
    date: "2026-05",
  },
  {
    cat: "099",
    title: "Colofón",
    kind: "seccion",
    status: "published",
    phase: 0,
    path: "/colofon",
    date: "2026-05",
  },

  // Fase 1
  {
    cat: "005",
    title: "Bullipedia · Tokens",
    kind: "ficha",
    status: "planned",
    phase: 2,
    date: "2026-Q4",
  },
  {
    cat: "006",
    title: "Bullipedia · Componentes",
    kind: "ficha",
    status: "planned",
    phase: 2,
    date: "2026-Q4",
  },
  {
    cat: "007",
    title: "Bullipedia · Técnicas · RAG con chunking coherente",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/tecnicas/rag-chunking-coherente",
    date: "2026-Q4",
  },
  {
    cat: "008",
    title: "Método · Seis pasos SAPIENS",
    kind: "seccion",
    status: "planned",
    phase: 2,
    date: "2026-Q4",
  },
  {
    cat: "009",
    title: "Genealogías · color.primary",
    kind: "ficha",
    status: "planned",
    phase: 2,
    date: "2027-Q1",
  },
  {
    cat: "010",
    title: "Recetas agénticas · Paralelismo con contextos aislados",
    kind: "seccion",
    status: "published",
    phase: 2,
    path: "/recetas-agenticas/paralelismo-contextos-aislados",
    date: "2026-Q4",
  },
  {
    cat: "011",
    title: "Biblioteca · Powers of Ten",
    kind: "seccion",
    status: "planned",
    phase: 3,
    date: "2027-Q2",
  },
  {
    cat: "013",
    title: "Biblioteca · Entrevistas advisory",
    kind: "seccion",
    status: "planned",
    phase: 3,
    date: "2027-Q2",
  },
  {
    cat: "014",
    title: "Diálogo · agente Claude + MCP",
    kind: "seccion",
    status: "planned",
    phase: 3,
    date: "2027-Q2",
  },
  {
    cat: "015",
    title: "Versión EN · en.tresestados.design",
    kind: "seccion",
    status: "planned",
    phase: 4,
    date: "2027-Q3",
  },

  // Casos documentados (nueva familia)
  {
    cat: "030",
    title: "Casos · Rescate de un negocio de contenido",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/casos/rescate-negocio-contenido",
    date: "2026-Q4",
  },
  {
    cat: "031",
    title: "Casos · Catálogo abierto",
    kind: "ficha",
    status: "planned",
    phase: 2,
    date: "pendiente",
  },

  // Glosario editorial (nueva familia)
  {
    cat: "032",
    title: "Glosario · Soberanía del dato y memoria externa",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/glosario/soberania-dato-memoria-externa",
    date: "2026-Q3",
  },

  // Bullipedia · Componentes (primera tanda de 11)
  {
    cat: "0247",
    title: "Button · variant=primary",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/button-primary",
    date: "2026-05",
  },
  {
    cat: "0248",
    title: "Input · type=text",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/input-text",
    date: "2026-05",
  },
  {
    cat: "0249",
    title: "Select · single value",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/select",
    date: "2026-05",
  },
  {
    cat: "0250",
    title: "Checkbox",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/checkbox",
    date: "2026-05",
  },
  {
    cat: "0251",
    title: "Radio · grupo de opción única",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/radio",
    date: "2026-05",
  },
  {
    cat: "0252",
    title: "Toggle · switch on/off",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/toggle",
    date: "2026-05",
  },
  {
    cat: "0253",
    title: "Modal · diálogo bloqueante",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/modal",
    date: "2026-05",
  },
  {
    cat: "0254",
    title: "Card · contenedor agrupador",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/card",
    date: "2026-05",
  },
  {
    cat: "0255",
    title: "Badge · etiqueta de estado",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/badge",
    date: "2026-05",
  },
  {
    cat: "0256",
    title: "Tooltip · ayuda contextual diferida",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/tooltip",
    date: "2026-05",
  },
  {
    cat: "0257",
    title: "Toast · notificación efímera",
    kind: "ficha",
    status: "published",
    phase: 2,
    path: "/bullipedia/componentes/toast",
    date: "2026-05",
  },

  // Estado 3 · demos deterministas (Fase 0 parcial)
  {
    cat: "016",
    title: "Demo · Cromatismo temporal",
    kind: "ficha",
    status: "published",
    phase: 0.6,
    path: "/estados/estado-3#demo-cromatismo",
    date: "2026-05",
  },
  {
    cat: "017",
    title: "Demo · Densidad editorial adaptativa",
    kind: "ficha",
    status: "published",
    phase: 0.6,
    path: "/estados/estado-3#demo-densidad",
    date: "2026-05",
  },
  {
    cat: "018",
    title: "Demo · Ejemplo geográfico según zona horaria",
    kind: "ficha",
    status: "published",
    phase: 0.6,
    path: "/estados/estado-3#demo-geo",
    date: "2026-05",
  },
  {
    cat: "019",
    title: "Demo · Camino de lectura con memoria local",
    kind: "ficha",
    status: "published",
    phase: 0.6,
    path: "/estados/estado-3#demo-camino",
    date: "2026-05",
  },
  {
    cat: "020",
    title: "Demo · Contador de mutaciones declaradas",
    kind: "ficha",
    status: "published",
    phase: 0.6,
    path: "/estados/estado-3#demo-contador",
    date: "2026-05",
  },

  // Figures publicadas (dentro de ensayos)
  {
    cat: "047",
    title: "Minard · Carte figurative 1869",
    kind: "figura",
    status: "published",
    phase: 0,
    path: "/manifiesto#figura-047",
  },
  {
    cat: "048",
    title: "Mendeléyev · tabla 1869",
    kind: "figura",
    status: "published",
    phase: 0,
    path: "/manifiesto#figura-048",
  },
  {
    cat: "012",
    title: "Unigrid · homenaje editorial",
    kind: "figura",
    status: "published",
    phase: 0,
    path: "/estados/estado-1#figura-012",
  },

  // Vídeos de referencia
  {
    cat: "Ø07",
    title: "Powers of Ten · Eames (1977)",
    kind: "video",
    status: "published",
    phase: 0.5,
    path: "/colofon#video-07",
  },
  {
    cat: "Ø08",
    title: "Agentic Design Systems · Frost",
    kind: "video",
    status: "draft",
    phase: 0.5,
    path: "/colofon#video-08",
  },
  {
    cat: "Ø09",
    title: "Data-ink ratio · Tufte",
    kind: "video",
    status: "draft",
    phase: 0.5,
    path: "/colofon#video-09",
  },
  {
    cat: "Ø10",
    title: "Cooking as an art form · Adrià",
    kind: "video",
    status: "draft",
    phase: 0.5,
    path: "/colofon#video-10",
  },
];

export const corpusStats = {
  total: corpus.length,
  published: corpus.filter((e) => e.status === "published").length,
  planned: corpus.filter((e) => e.status === "planned").length,
  draft: corpus.filter((e) => e.status === "draft").length,
};
