#!/usr/bin/env node
/*
 * build-embeddings.mjs · genera public/corpus-embeddings.json
 *                       + public/corpus-tokens.json
 *
 * Pipeline:
 *   1. Inventario de src/pages/**\/*.mdx (también src/content si existe).
 *   2. Parse frontmatter + extracción de prosa limpia (strip JSX/imports).
 *   3. Chunking por H2; sub-split si el chunk supera 800 tokens aprox;
 *      merge chunks < 150 tokens con el adyacente.
 *   4. Hash por chunk → cache en .embeddings-cache/ para evitar re-embed.
 *   5. embedMany(chunks nuevos) → Voyage-3 (1024 dims).
 *   6. Escribe public/corpus-embeddings.json con todos los chunks
 *      (recuperados de cache + nuevos) en orden determinista.
 *   7. Escribe public/corpus-tokens.json con la paleta canónica
 *      extraída de los MDX (tokens var(--foo) + literales oklch/hex).
 *
 * Si VOYAGE_API_KEY no está seteada, el script avisa y sale con
 * código 0 — el sitio se sigue construyendo, pero el generador fluido
 * no tendrá corpus (la función devolverá 503 con mensaje claro).
 */

import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import matter from "gray-matter";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

// Carga .env local si existe. En Netlify las vars llegan ya seteadas por
// el entorno de build, así que este bloque es no-op en prod.
const envPath = resolve(root, ".env");
if (existsSync(envPath)) {
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!(key in process.env)) process.env[key] = value;
  }
}
const CACHE_DIR = resolve(root, ".embeddings-cache");
const OUT_EMBEDDINGS = resolve(root, "public/corpus-embeddings.json");
const OUT_TOKENS = resolve(root, "public/corpus-tokens.json");

// ---------- walk ----------

async function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = resolve(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full)));
    else if (e.isFile() && e.name.endsWith(".mdx")) out.push(full);
  }
  return out;
}

// ---------- MDX → prose ----------

/** Limpia un MDX a texto plano preservando headings con marcas "## " para luego
 *  dividir por H2. Elimina imports, JSX, fences de código. */
function mdxToProse(raw) {
  let body = raw.replace(/^---\n[\s\S]*?\n---\n/, "");
  body = body.replace(/^import[^\n]*\n/gm, "");
  body = body.replace(/<[A-Z][A-Za-z0-9]*[\s\S]*?\/>/g, "");
  body = body.replace(
    /<[A-Z][A-Za-z0-9]*[\s\S]*?>[\s\S]*?<\/[A-Z][A-Za-z0-9]*>/g,
    ""
  );
  body = body.replace(/<\/?[a-z][^>]*>/gi, "");
  body = body.replace(/```[\s\S]*?```/g, "");
  body = body.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
  body = body.replace(/\*\*([^*]+)\*\*/g, "$1");
  body = body.replace(/\*([^*]+)\*/g, "$1");
  body = body.replace(/`([^`]+)`/g, "$1");
  body = body.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  body = body.replace(/\n{3,}/g, "\n\n").trim();
  return body;
}

// ---------- chunking ----------

/** Aprox: 1 token ≈ 4 chars en español/inglés. */
function approxTokens(s) {
  return Math.ceil(s.length / 4);
}

const MAX_TOK = 800;
const MIN_TOK = 150;

/** Divide el cuerpo por ## headings. Cada chunk lleva heading como prefijo. */
function chunkByHeadings(prose, fallbackHeading) {
  const parts = prose.split(/(?=^##\s+)/m);
  /** @type {{ heading: string; text: string }[]} */
  const chunks = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const headingMatch = trimmed.match(/^##\s+(.+)/);
    const heading = headingMatch ? headingMatch[1].trim() : fallbackHeading;
    const text = trimmed.replace(/^##\s+.+\n?/, "").trim();
    if (!text) continue;
    chunks.push({ heading, text });
  }
  // Si no había ## en absoluto, toda la prosa es un único chunk.
  if (chunks.length === 0 && prose) {
    chunks.push({ heading: fallbackHeading, text: prose });
  }
  return chunks;
}

/** Sub-divide chunks grandes por párrafos, respetando max_tok. */
function splitLargeChunks(chunks) {
  const out = [];
  for (const c of chunks) {
    if (approxTokens(c.text) <= MAX_TOK) {
      out.push(c);
      continue;
    }
    const paragraphs = c.text.split(/\n{2,}/);
    let buf = "";
    let idx = 0;
    for (const p of paragraphs) {
      const next = buf ? buf + "\n\n" + p : p;
      if (approxTokens(next) > MAX_TOK && buf) {
        out.push({ heading: c.heading + (idx > 0 ? ` · parte ${idx + 1}` : ""), text: buf });
        buf = p;
        idx++;
      } else {
        buf = next;
      }
    }
    if (buf) {
      out.push({ heading: c.heading + (idx > 0 ? ` · parte ${idx + 1}` : ""), text: buf });
    }
  }
  return out;
}

/** Mezcla chunks consecutivos demasiado pequeños. */
function mergeSmallChunks(chunks) {
  const out = [];
  for (const c of chunks) {
    const prev = out[out.length - 1];
    if (prev && approxTokens(prev.text) < MIN_TOK) {
      prev.text = prev.text + "\n\n" + `(${c.heading})\n${c.text}`;
    } else {
      out.push({ ...c });
    }
  }
  return out;
}

// ---------- locale inference ----------

function inferLocale(relPath) {
  if (relPath.startsWith("src/pages/en/")) return "en";
  return "es";
}

function inferTipo(relPath) {
  if (relPath.includes("/estados/") || relPath.includes("/states/")) return "estado";
  if (relPath.includes("/compendio/componentes/")) return "ficha-componente";
  if (relPath.includes("/compendio/tecnicas/") || relPath.includes("/techniques/"))
    return "ficha-tecnica";
  if (relPath.includes("/casos/") || relPath.includes("/cases/")) return "caso";
  if (relPath.includes("/glosario/") || relPath.includes("/glossary/")) return "glosario";
  if (relPath.includes("/recetas-agenticas/") || relPath.includes("/agentic-recipes/"))
    return "receta";
  if (relPath.endsWith("manifiesto.mdx") || relPath.endsWith("manifesto.mdx"))
    return "manifiesto";
  if (relPath.endsWith("colofon.mdx") || relPath.endsWith("colophon.mdx"))
    return "colofon";
  return "otro";
}

function slugFromPath(relPath) {
  // src/pages/compendio/componentes/button-primary.mdx
  //   → /compendio/componentes/button-primary
  let s = relPath.replace(/^src\/pages/, "").replace(/\.mdx$/, "");
  s = s.replace(/\/index$/, "");
  return s;
}

// ---------- corpus-tokens ----------

/** Extrae tokens CSS (--foo) + literales de color (oklch/hex) de todos los MDX. */
function extractTokensFromText(raw, tokensSet, literalsSet) {
  for (const m of raw.matchAll(/--[a-z][a-z0-9-]+/g)) {
    tokensSet.add(m[0].toLowerCase());
  }
  for (const m of raw.matchAll(/oklch\([^)]*\)/gi)) {
    literalsSet.add(m[0].toLowerCase().replace(/\s+/g, " "));
  }
  for (const m of raw.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
    literalsSet.add(m[0].toLowerCase());
  }
}

// Añade tokens que vienen del CSS global del sitio (src/styles/**).
async function extractTokensFromStyles(tokensSet, literalsSet) {
  const stylesDir = resolve(root, "src/styles");
  if (!existsSync(stylesDir)) return;
  const files = await (async () => {
    const acc = [];
    const entries = await readdir(stylesDir, { withFileTypes: true });
    for (const e of entries) {
      if (e.isFile() && /\.(css|scss|pcss)$/.test(e.name)) {
        acc.push(resolve(stylesDir, e.name));
      }
    }
    return acc;
  })();
  for (const f of files) {
    const raw = await readFile(f, "utf8");
    extractTokensFromText(raw, tokensSet, literalsSet);
  }
}

// ---------- hashing + cache ----------

function hashChunk(chunk, locale, model) {
  return createHash("sha256")
    .update(model)
    .update("\x00")
    .update(locale)
    .update("\x00")
    .update(chunk.heading)
    .update("\x00")
    .update(chunk.text)
    .digest("hex");
}

async function readCache(hash) {
  const path = resolve(CACHE_DIR, hash + ".json");
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

async function writeCache(hash, embedding) {
  await mkdir(CACHE_DIR, { recursive: true });
  const path = resolve(CACHE_DIR, hash + ".json");
  await writeFile(path, JSON.stringify({ embedding }), "utf8");
}

// ---------- Voyage ----------

async function embedBatch(texts) {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) throw new Error("VOYAGE_API_KEY not set");
  const res = await fetch("https://api.voyageai.com/v1/embeddings", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input: texts,
      model: "voyage-3",
      input_type: "document",
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Voyage API ${res.status}: ${body}`);
  }
  const data = await res.json();
  return data.data.map((d) => d.embedding);
}

// ---------- main ----------

async function main() {
  const hasKey = !!process.env.VOYAGE_API_KEY;
  if (!hasKey) {
    console.warn(
      "[embeddings] VOYAGE_API_KEY missing — skipping embedding build. The /api/generate function will return 503 until the key is configured and the build re-runs."
    );
    // Escribimos un JSON vacío válido para que la función no crashee al leerlo.
    await writeFile(
      OUT_EMBEDDINGS,
      JSON.stringify(
        { version: "1", model: "voyage-3", built_at: new Date().toISOString(), chunks: [] },
        null,
        2
      ),
      "utf8"
    );
    await writeFile(OUT_TOKENS, JSON.stringify({ tokens: [], literals: [] }, null, 2), "utf8");
    return;
  }

  const pagesDir = resolve(root, "src/pages");
  const contentDir = resolve(root, "src/content");
  const files = [...(await walk(pagesDir)), ...(await walk(contentDir))];

  // Excluye páginas utilitarias que no aportan al corpus (privacidad,
  // cambios, 404 si existiera, feed.xml.ts, sitemap fuentes…).
  const EXCLUDE = [
    /404\.(mdx|astro)$/,
    /privacidad\.mdx$/,
    /privacy\.mdx$/,
    /cambios\.mdx$/,
    /changes\.mdx$/,
  ];
  const kept = files.filter((f) => !EXCLUDE.some((re) => re.test(f)));

  console.log(`[embeddings] Processing ${kept.length} MDX files`);

  const tokensSet = new Set();
  const literalsSet = new Set();
  await extractTokensFromStyles(tokensSet, literalsSet);

  /** @type {Array<{ chunk: {heading:string;text:string}; meta: any; hash: string }>} */
  const allChunks = [];

  for (const file of kept) {
    const raw = await readFile(file, "utf8");
    extractTokensFromText(raw, tokensSet, literalsSet);

    const { data: fm, content } = matter(raw);
    const relPath = relative(root, file);
    const locale = inferLocale(relPath);
    const tipo = inferTipo(relPath);
    const slug = slugFromPath(relPath);
    const fallbackHeading = fm.titulo || fm.title || slug;

    const prose = mdxToProse(raw);
    const pre = chunkByHeadings(prose, fallbackHeading);
    const split = splitLargeChunks(pre);
    const merged = mergeSmallChunks(split);

    merged.forEach((ch, i) => {
      const hash = hashChunk(ch, locale, "voyage-3");
      allChunks.push({
        chunk: ch,
        meta: {
          id: `${slug}#${i}`.replace(/^\//, ""),
          slug,
          title: fm.titulo || fm.title || slug,
          tipo,
          familia: fm.familia || null,
          numero: fm.numero || null,
          locale,
          chunk_index: i,
        },
        hash,
      });
    });
    // ignora `content` — ya lo procesamos vía `prose`. El unused var aquí es
    // intencional, gray-matter sigue útil para leer el frontmatter.
    void content;
  }

  console.log(`[embeddings] ${allChunks.length} chunks total`);

  // Carga de cache
  const missing = [];
  const embeddings = new Map(); // hash -> vector
  for (const c of allChunks) {
    const cached = await readCache(c.hash);
    if (cached) embeddings.set(c.hash, cached.embedding);
    else missing.push(c);
  }
  console.log(
    `[embeddings] ${allChunks.length - missing.length} cached · ${missing.length} new`
  );

  // Embed en batches de 32
  const BATCH = 32;
  for (let i = 0; i < missing.length; i += BATCH) {
    const slice = missing.slice(i, i + BATCH);
    const texts = slice.map((c) => `# ${c.chunk.heading}\n\n${c.chunk.text}`);
    console.log(
      `[embeddings] Voyage batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(missing.length / BATCH)} (${slice.length})`
    );
    const vecs = await embedBatch(texts);
    for (let j = 0; j < slice.length; j++) {
      embeddings.set(slice[j].hash, vecs[j]);
      await writeCache(slice[j].hash, vecs[j]);
    }
  }

  // Output JSON
  const chunks = allChunks.map((c) => ({
    id: c.meta.id,
    slug: c.meta.slug,
    title: c.meta.title,
    tipo: c.meta.tipo,
    familia: c.meta.familia,
    numero: c.meta.numero,
    locale: c.meta.locale,
    heading: c.chunk.heading,
    text: c.chunk.text,
    embedding: embeddings.get(c.hash),
  }));

  await writeFile(
    OUT_EMBEDDINGS,
    JSON.stringify(
      {
        version: "1",
        model: "voyage-3",
        dims: 1024,
        built_at: new Date().toISOString(),
        chunks,
      },
      null,
      0
    ),
    "utf8"
  );

  await writeFile(
    OUT_TOKENS,
    JSON.stringify(
      {
        tokens: [...tokensSet].sort(),
        literals: [...literalsSet].sort(),
      },
      null,
      2
    ),
    "utf8"
  );

  console.log(
    `[embeddings] Wrote ${chunks.length} chunks → ${relative(root, OUT_EMBEDDINGS)}`
  );
  console.log(
    `[embeddings] Wrote ${tokensSet.size} tokens + ${literalsSet.size} literals → ${relative(root, OUT_TOKENS)}`
  );
}

main().catch((err) => {
  console.error("[embeddings] FATAL", err);
  process.exit(1);
});
