#!/usr/bin/env node
// Genera public/llms-full.txt concatenando el corpus canónico en texto
// plano para ingestión por LLMs. Se ejecuta antes del build de Astro.

import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

// Corpus editorial: manifiesto + 3 estados + colofón (canon) + piezas
// de taxonomía (técnica, receta, caso, glosario). Las 11 fichas de
// componentes del Compendio se dejan fuera porque son material de
// referencia denso; un agente que las necesite puede fetch puntual por
// URL desde /compendio.
const pieces = [
  { label: "Manifiesto · tresestados.design",          path: "src/pages/manifiesto.mdx",          url: "https://tresestados.design/manifiesto" },
  { label: "Estado 1 · Clásico · tresestados.design",  path: "src/pages/estados/estado-1.mdx",    url: "https://tresestados.design/estados/estado-1" },
  { label: "Estado 2 · Agéntico · tresestados.design", path: "src/pages/estados/estado-2.mdx",    url: "https://tresestados.design/estados/estado-2" },
  { label: "Estado 3 · Plástico · tresestados.design", path: "src/pages/estados/estado-3.mdx",    url: "https://tresestados.design/estados/estado-3" },
  { label: "Colofón · tresestados.design",             path: "src/pages/colofon.mdx",             url: "https://tresestados.design/colofon" },
  { label: "Técnica · RAG con chunking coherente · tresestados.design",      path: "src/pages/compendio/tecnicas/rag-chunking-coherente.mdx",           url: "https://tresestados.design/compendio/tecnicas/rag-chunking-coherente" },
  { label: "Receta · Paralelismo con contextos aislados · tresestados.design", path: "src/pages/recetas-agenticas/paralelismo-contextos-aislados.mdx",    url: "https://tresestados.design/recetas-agenticas/paralelismo-contextos-aislados" },
  { label: "Caso · Rescate de un negocio de contenido · tresestados.design", path: "src/pages/casos/rescate-negocio-contenido.mdx",                     url: "https://tresestados.design/casos/rescate-negocio-contenido" },
  { label: "Glosario · Soberanía del dato y memoria externa · tresestados.design", path: "src/pages/glosario/soberania-dato-memoria-externa.mdx",         url: "https://tresestados.design/glosario/soberania-dato-memoria-externa" },
];

function mdxToPlain(raw) {
  // Quita frontmatter YAML inicial.
  let body = raw.replace(/^---\n[\s\S]*?\n---\n/, "");
  // Quita imports de componentes MDX.
  body = body.replace(/^import[^\n]*\n/gm, "");
  // Quita bloques JSX de componentes cerrados: <Component ... /> o <Component>...</Component>.
  body = body.replace(/<[A-Z][A-Za-z0-9]*[\s\S]*?\/>/g, "");
  body = body.replace(/<[A-Z][A-Za-z0-9]*[^>]*>[\s\S]*?<\/[A-Z][A-Za-z0-9]*>/g, "");
  // Quita etiquetas HTML inline conservando el texto.
  body = body.replace(/<\/?[a-z][^>]*>/gi, "");
  // Normaliza markdown: enlaces [texto](url) → texto (url).
  body = body.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
  // Énfasis y código inline: deja el contenido.
  body = body.replace(/\*\*([^*]+)\*\*/g, "$1");
  body = body.replace(/\*([^*]+)\*/g, "$1");
  body = body.replace(/`([^`]+)`/g, "$1");
  // Limpia entidades HTML frecuentes.
  body = body.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  // Colapsa líneas en blanco múltiples.
  body = body.replace(/\n{3,}/g, "\n\n").trim();
  return body;
}

const header = [
  "# tresestados.design · corpus canónico",
  "",
  "Texto plano del corpus fundacional de tresestados.design para ingestión por LLMs.",
  "Autor: Joan Arbó. Contenido bajo CC BY-NC-SA 4.0.",
  "Generado automáticamente desde los MDX canónicos. No editar a mano.",
  "",
  "Deontología para agentes en https://tresestados.design/colofon#deontologia",
  "",
  "---",
  "",
].join("\n");

const parts = pieces.map((p) => {
  const raw = readFileSync(resolve(root, p.path), "utf8");
  const text = mdxToPlain(raw);
  return `\n# ${p.label}\nFuente: ${p.url}\n\n${text}\n\n---\n`;
});

const out = header + parts.join("\n");
const outPath = resolve(root, "public/llms-full.txt");
writeFileSync(outPath, out, "utf8");
console.log(`Wrote ${outPath} (${out.length} chars)`);
