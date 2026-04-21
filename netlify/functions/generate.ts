/*
 * generate.ts · endpoint del generador fluido de tresestados.design.
 *
 * POST /.netlify/functions/generate
 *   body: { prompt: string (<=500), target?: "button"|"card"|"section"|"auto",
 *           locale?: "es"|"en" }
 *
 * Pipeline:
 *   1. Rate-limit por IP (15/min).
 *   2. Valida el body con zod.
 *   3. Carga corpus-embeddings.json + corpus-tokens.json (cache closure).
 *   4. embedOne(prompt, "query") con Voyage-3.
 *   5. topK(k=10) sobre los chunks del corpus filtrado por locale.
 *      Boost: chunks de tipo "estado" y "ficha-componente" + bonus si la
 *      familia del chunk coincide con el target pedido.
 *   6. callModel (Claude primario, Together fallback) con structured output.
 *   7. zod-valida la respuesta del modelo.
 *   8. Guardrail paleta → si detecta color fuera del corpus, convierte la
 *      respuesta en `refused`.
 *   9. Devuelve { html, declared_mutation, citations, refused?, provider, latency_ms }.
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { embedOne, topK } from "./lib/embeddings.js";
import { rateLimit, clientIp } from "./lib/rate-limit.js";
import { callModel, extractJson } from "./lib/prompt.js";
import { validateHtmlPalette } from "./lib/guardrail.js";
import type {
  CorpusChunk,
  Target,
  GenerateInput,
  ModelResponse,
} from "./lib/prompt.js";

// ---------- Schemas ----------

const RequestSchema = z.object({
  prompt: z.string().min(3).max(500),
  target: z
    .enum([
      "button",
      "card",
      "section",
      "input",
      "modal",
      "badge",
      "toast",
      "auto",
    ])
    .default("auto"),
  locale: z.enum(["es", "en"]).default("es"),
});

// Claude es volátil con el shape de `refused`: a veces lo manda como
// objeto { reason, explanation }, a veces como string libre, a veces
// omite el campo. Pre-procesamos para aplanar cualquier forma.
const RefusedSchema = z.preprocess(
  (val) => {
    if (val == null) return null;
    if (typeof val === "string") {
      return { reason: val, explanation: val };
    }
    if (typeof val === "object") {
      const o = val as Record<string, unknown>;
      return {
        reason: typeof o.reason === "string" ? o.reason : String(o.reason ?? ""),
        explanation:
          typeof o.explanation === "string"
            ? o.explanation
            : String(o.explanation ?? o.reason ?? ""),
      };
    }
    return null;
  },
  z
    .object({ reason: z.string(), explanation: z.string() })
    .nullable()
    .optional()
);

const ModelSchema = z.object({
  // Cuando el modelo rehúsa, devuelve null en html/declared_mutation.
  html: z.string().max(8192).nullable().transform((v) => v ?? ""),
  declared_mutation: z.string().max(1024).nullable().transform((v) => v ?? ""),
  citations: z
    .array(
      z.object({
        slug: z.string(),
        title: z.string(),
        heading: z.string(),
        similarity: z.number(),
      })
    )
    .max(10),
  refused: RefusedSchema,
});

/**
 * Normaliza el `reason` que devuelve el modelo al enum canónico.
 * Tolera variantes en inglés, sin acentos, con palabras en orden distinto.
 */
function normalizeRefusalReason(
  raw: string
): "combinacion_prohibida" | "fuera_de_paleta" | "fuera_de_alcance" {
  const s = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (
    s.includes("palet") ||
    s.includes("palette") ||
    s.includes("color") ||
    s.includes("token")
  ) {
    return "fuera_de_paleta";
  }
  if (
    s.includes("combinaci") ||
    s.includes("combination") ||
    s.includes("prohib") ||
    s.includes("forbidden") ||
    s.includes("tooltip") ||
    s.includes("modal")
  ) {
    return "combinacion_prohibida";
  }
  return "fuera_de_alcance";
}

// ---------- Corpus loading (cached per cold-start) ----------

interface CorpusFile {
  version: string;
  model: string;
  built_at: string;
  chunks: Array<
    CorpusChunk & {
      familia: string | null;
      numero: string | null;
      embedding: number[];
    }
  >;
}

interface TokensFile {
  tokens: string[];
  literals: string[];
}

let _corpus: CorpusFile | null = null;
let _tokens: TokensFile | null = null;

function loadCorpus(): CorpusFile {
  if (_corpus) return _corpus;
  // El JSON vive en public/ tras el build. En runtime de Netlify Functions
  // el cwd apunta a la raíz del site; intentamos varias rutas por robustez
  // local (netlify dev) y prod.
  const candidates = [
    resolve(process.cwd(), "public/corpus-embeddings.json"),
    resolve(process.cwd(), "dist/corpus-embeddings.json"),
    resolve(process.cwd(), "corpus-embeddings.json"),
  ];
  for (const path of candidates) {
    if (existsSync(path)) {
      _corpus = JSON.parse(readFileSync(path, "utf8")) as CorpusFile;
      return _corpus;
    }
  }
  throw new Error(
    "corpus-embeddings.json not found. Run `npm run embeddings` with VOYAGE_API_KEY set."
  );
}

function loadTokens(): TokensFile {
  if (_tokens) return _tokens;
  const candidates = [
    resolve(process.cwd(), "public/corpus-tokens.json"),
    resolve(process.cwd(), "dist/corpus-tokens.json"),
    resolve(process.cwd(), "corpus-tokens.json"),
  ];
  for (const path of candidates) {
    if (existsSync(path)) {
      _tokens = JSON.parse(readFileSync(path, "utf8")) as TokensFile;
      return _tokens;
    }
  }
  return { tokens: [], literals: [] };
}

// ---------- Scoring / retrieval ----------

/**
 * Mapea un target de la UI a (a) slugs que deben hacer match y (b) familias
 * editoriales afines. Para "input" cubrimos toda la familia Inputs
 * (input-text, checkbox, radio, select, toggle), no sólo input-text.
 */
const TARGET_SLUG_HINTS: Record<string, string[]> = {
  button: ["button"],
  card: ["card"],
  section: [], // section es un layout concept, no una ficha concreta
  input: ["input", "checkbox", "radio", "select", "toggle"],
  modal: ["modal"],
  badge: ["badge"],
  toast: ["toast"],
};

const TARGET_FAMILY_HINTS: Record<string, string[]> = {
  input: ["inputs", "input"],
  modal: ["overlays", "overlay"],
  badge: ["feedback", "labels"],
  toast: ["feedback"],
};

/**
 * Ajusta el score crudo con:
 *  +0.05 si el chunk es de tipo "estado" (reglas transversales).
 *  +0.04 si es ficha-componente y el slug coincide con el target.
 *  +0.03 si familia del chunk coincide con la familia implícita del target.
 *  +0.03 si el chunk contiene "mutación plástica" o "séptima regla" (Estado 3).
 */
function boostScore(
  rawScore: number,
  chunk: CorpusFile["chunks"][number],
  target: Target
): number {
  let s = rawScore;
  if (chunk.tipo === "estado") s += 0.05;

  if (target !== "auto" && chunk.tipo === "ficha-componente") {
    const slugLower = chunk.slug.toLowerCase();
    const slugHints = TARGET_SLUG_HINTS[target] ?? [target];
    if (slugHints.some((h) => slugLower.includes(h))) s += 0.04;

    const familyHints = TARGET_FAMILY_HINTS[target];
    const familia = (chunk.familia ?? "").toLowerCase();
    if (familia && familyHints?.some((h) => familia.includes(h))) {
      s += 0.03;
    }
  }

  const textLower = chunk.text.toLowerCase();
  if (
    textLower.includes("mutación plástica") ||
    textLower.includes("séptima regla") ||
    textLower.includes("plastic mutation")
  ) {
    s += 0.03;
  }
  return s;
}

// ---------- Handler ----------

export default async (req: Request) => {
  const startedAt = Date.now();

  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }
  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  // Rate limit
  const ip = clientIp(req);
  const rl = rateLimit(ip);
  if (!rl.ok) {
    return json(
      {
        error: "rate_limited",
        reset_at: new Date(rl.resetAt).toISOString(),
      },
      429
    );
  }

  // Parse + validate body
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: "invalid_request", details: parsed.error.issues }, 400);
  }
  const { prompt, target, locale } = parsed.data;

  // Load corpus
  let corpus: CorpusFile;
  try {
    corpus = loadCorpus();
  } catch (err) {
    return json(
      {
        error: "corpus_unavailable",
        message:
          err instanceof Error ? err.message : "corpus-embeddings.json missing",
      },
      503
    );
  }
  if (corpus.chunks.length === 0) {
    return json(
      {
        error: "corpus_empty",
        message:
          "El corpus está vacío. Verifica VOYAGE_API_KEY en build y relanza `npm run embeddings`.",
      },
      503
    );
  }

  const tokens = loadTokens();

  // Embed query
  let queryVec: number[];
  try {
    queryVec = await embedOne(prompt, "query");
  } catch (err) {
    console.error("[generate] embed failed", err);
    return json({ error: "embed_failed" }, 502);
  }

  // Retrieve top-k with boosting
  const filtered = corpus.chunks.filter((c) => c.locale === locale);
  const candidates = filtered.length >= 10 ? filtered : corpus.chunks;

  const scored = topK(queryVec, candidates, 30, 0.25).map((s) => ({
    item: s.item,
    score: boostScore(s.score, s.item, target),
  }));
  scored.sort((a, b) => b.score - a.score);
  const selected = scored.slice(0, 10);

  if (selected.length === 0) {
    const explanation =
      locale === "en"
        ? "The corpus does not contain enough material to answer this request. Try rephrasing toward a published piece (Button, Card, Modal…). Note: component fiches are currently Spanish-only."
        : "El corpus no contiene material suficiente para responder a esta petición. Prueba reformulando la pregunta hacia una pieza publicada (Button, Card, Modal…).";
    return json(
      {
        answer: null,
        refused: { reason: "fuera_de_alcance", explanation },
      },
      200
    );
  }

  // Call model
  const input: GenerateInput = {
    prompt,
    target,
    locale,
    context: selected.map((s) => ({
      chunk: {
        id: s.item.id,
        slug: s.item.slug,
        title: s.item.title,
        tipo: s.item.tipo,
        locale: s.item.locale,
        heading: s.item.heading,
        text: s.item.text,
      },
      similarity: s.score,
    })),
    tokens: [...tokens.tokens],
  };

  let rawOutput: string;
  let provider: "anthropic" | "together";
  try {
    const result = await callModel(input);
    rawOutput = result.raw;
    provider = result.provider;
  } catch (err) {
    console.error("[generate] model failed (both Claude and Together)", err);
    return json({ error: "model_failed" }, 502);
  }

  // Parse + validate model response
  let modelJson: unknown;
  try {
    modelJson = extractJson(rawOutput);
  } catch (err) {
    console.error("[generate] could not extract JSON", err, rawOutput);
    return json({ error: "model_invalid_json" }, 502);
  }
  const modelParsed = ModelSchema.safeParse(modelJson);
  if (!modelParsed.success) {
    console.error("[generate] model schema invalid", modelParsed.error);
    return json({ error: "model_schema_invalid" }, 502);
  }
  const model = modelParsed.data;

  // If the model already refused, pass through (normalizando el reason)
  if (model.refused) {
    return json(
      {
        html: "",
        declared_mutation: model.declared_mutation,
        citations: model.citations,
        refused: {
          reason: normalizeRefusalReason(model.refused.reason),
          explanation: model.refused.explanation,
        },
        provider,
        latency_ms: Date.now() - startedAt,
      },
      200
    );
  }

  // Guardrail paleta
  const guard = validateHtmlPalette(
    model.html,
    tokens.tokens,
    tokens.literals
  );
  if (!guard.ok && guard.refusal) {
    return json(
      {
        html: "",
        declared_mutation: model.declared_mutation,
        citations: model.citations,
        refused: {
          reason: guard.refusal.reason,
          explanation: guard.refusal.explanation,
        },
        offending_values: guard.refusal.offending_values,
        provider,
        latency_ms: Date.now() - startedAt,
      },
      200
    );
  }

  return json(
    {
      html: guard.cleaned_html,
      declared_mutation: model.declared_mutation,
      citations: model.citations,
      refused: null,
      provider,
      latency_ms: Date.now() - startedAt,
    },
    200
  );
};

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    },
  });
}

// Silences unused-import warnings for transitively referenced types.
void ({} as ModelResponse);
