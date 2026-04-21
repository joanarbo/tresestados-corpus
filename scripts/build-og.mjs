#!/usr/bin/env node
// Genera SVGs de Open Graph por página reutilizando el patrón visual
// del default.svg (cremosa, rojo acento, tipografía sobria).

import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "..", "public", "og");
mkdirSync(outDir, { recursive: true });

// `title1` y `title2` se renderizan en dos líneas; `italicLine` es la
// línea en serif itálica. `eyebrow` va en la barra superior.
const pages = [
  { file: "home.svg",       eyebrow: "MANIFIESTO EDITORIAL", title1: "Los Tres",    title2: "Estados",    italicLine: "del Design System." },
  { file: "home-en.svg",    eyebrow: "EDITORIAL MANIFESTO",  title1: "The Three",   title2: "States",     italicLine: "of the Design System." },
  { file: "manifiesto.svg", eyebrow: "N.º 001 · ENSAYO",     title1: "Manifiesto",  title2: "",           italicLine: "Rigor documental como innovación." },
  { file: "manifesto-en.svg", eyebrow: "N.º 001 · ESSAY",     title1: "Manifesto",   title2: "",           italicLine: "Documentary rigour as innovation." },
  { file: "estado-1.svg",   eyebrow: "N.º 002 · ESTADO 1",   title1: "Clásico",     title2: "",           italicLine: "El design system como inventario." },
  { file: "estado-2.svg",   eyebrow: "N.º 003 · ESTADO 2",   title1: "Agéntico",    title2: "",           italicLine: "El corpus que el agente merece." },
  { file: "estado-3.svg",   eyebrow: "N.º 004 · ESTADO 3",   title1: "Plástico",    title2: "",           italicLine: "Regeneración bajo policies." },
  { file: "state-1.svg",    eyebrow: "N.º 002 · STATE 1",    title1: "Classical",   title2: "",           italicLine: "The design system as inventory." },
  { file: "state-2.svg",    eyebrow: "N.º 003 · STATE 2",    title1: "Agentic",     title2: "",           italicLine: "The corpus the agent deserves." },
  { file: "state-3.svg",    eyebrow: "N.º 004 · STATE 3",    title1: "Plastic",     title2: "",           italicLine: "Regeneration under policies." },
  { file: "colofon.svg",    eyebrow: "N.º 099 · SECCIÓN",    title1: "Colofón",     title2: "",           italicLine: "Método, deontología, licencia." },
  { file: "colophon-en.svg", eyebrow: "N.º 099 · SECTION",    title1: "Colophon",    title2: "",           italicLine: "Method, deontology, licence." },
  { file: "compendio.svg",  eyebrow: "COMPENDIO · CATÁLOGO", title1: "Compendio",   title2: "",           italicLine: "Mapa navegable del corpus." },
];

function escape(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function render({ eyebrow, title1, title2, italicLine }) {
  const titleBlock = title2
    ? `<text x="80" y="280" fill="#1A1713" font-family="ui-sans-serif, -apple-system, sans-serif" font-size="76" font-weight="500" letter-spacing="-2">${escape(title1)}</text>
  <text x="80" y="370" fill="#C8321C" font-family="ui-sans-serif, -apple-system, sans-serif" font-size="76" font-weight="500" letter-spacing="-2">${escape(title2)}</text>
  <text x="80" y="440" fill="#5A544A" font-family="ui-serif, Georgia, serif" font-style="italic" font-size="44">${escape(italicLine)}</text>`
    : `<text x="80" y="320" fill="#1A1713" font-family="ui-sans-serif, -apple-system, sans-serif" font-size="110" font-weight="500" letter-spacing="-3">${escape(title1)}</text>
  <text x="80" y="420" fill="#5A544A" font-family="ui-serif, Georgia, serif" font-style="italic" font-size="40">${escape(italicLine)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" role="img" aria-label="${escape(title1 + (title2 ? " " + title2 : "") + " · tresestados.design")}">
  <rect width="1200" height="630" fill="#F4ECDC"/>
  <rect x="60" y="60" width="1080" height="80" fill="#1A1713"/>
  <text x="80" y="115" fill="#F4ECDC" font-family="ui-sans-serif, -apple-system, sans-serif" font-size="28" font-weight="500" letter-spacing="4">${escape(eyebrow)}</text>
  ${titleBlock}
  <g transform="translate(80 540)">
    <circle cx="0" cy="0" r="6" fill="#C8321C"/>
    <text x="20" y="6" fill="#5A544A" font-family="ui-monospace, monospace" font-size="22" letter-spacing="2">JOAN ARBÓ · 2026 · TRESESTADOS.DESIGN</text>
  </g>
</svg>
`;
}

for (const page of pages) {
  const svg = render(page);
  writeFileSync(resolve(outDir, page.file), svg, "utf8");
}
console.log(`Wrote ${pages.length} OG SVGs to ${outDir}`);
