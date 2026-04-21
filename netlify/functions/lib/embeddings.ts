/*
 * embeddings.ts · cliente Voyage-3 + utilidades de similitud.
 *
 * El modelo es voyage-3 (1024 dims). inputType distingue query/document
 * — Voyage los embeddea en el mismo espacio pero con prompts distintos
 * para optimizar la asimetría query↔doc.
 *
 * Usamos fetch directo en lugar del SDK voyageai para evitar un bug
 * de resolución ESM con esbuild (falta de extensiones .js en subpaths
 * internos del paquete).
 */

export type InputType = "query" | "document";

export const EMBEDDING_MODEL = "voyage-3";
export const EMBEDDING_DIMS = 1024;
const VOYAGE_ENDPOINT = "https://api.voyageai.com/v1/embeddings";

interface VoyageResponse {
  data?: Array<{ embedding?: number[] }>;
  error?: { message?: string };
}

function getKey(): string {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) {
    throw new Error(
      "VOYAGE_API_KEY missing. Set it in .env (local) or Netlify env vars (prod)."
    );
  }
  return apiKey;
}

async function voyageEmbed(
  input: string[],
  inputType: InputType
): Promise<number[][]> {
  const res = await fetch(VOYAGE_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input,
      model: EMBEDDING_MODEL,
      input_type: inputType,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Voyage API ${res.status}: ${body}`);
  }
  const data = (await res.json()) as VoyageResponse;
  if (!data.data) throw new Error("Voyage returned no data");
  return data.data.map((d) => {
    if (!d.embedding) throw new Error("Voyage returned empty embedding");
    return d.embedding;
  });
}

export async function embedOne(
  input: string,
  inputType: InputType
): Promise<number[]> {
  const [vec] = await voyageEmbed([input], inputType);
  if (!vec) throw new Error("Voyage returned empty embedding");
  return vec;
}

export async function embedMany(
  inputs: string[],
  inputType: InputType
): Promise<number[][]> {
  // Voyage acepta batches; 32 es cómodo bajo el rate-limit por defecto.
  const BATCH = 32;
  const out: number[][] = [];
  for (let i = 0; i < inputs.length; i += BATCH) {
    const slice = inputs.slice(i, i + BATCH);
    const vectors = await voyageEmbed(slice, inputType);
    for (const vec of vectors) out.push(vec);
  }
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Vector length mismatch: ${a.length} vs ${b.length}`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface ScoredItem<T> {
  item: T;
  score: number;
}

/**
 * Top-k por similitud coseno sobre un array en memoria.
 * Con 60-120 chunks esto es O(n·d) pero n es pequeño — no merece árbol.
 */
export function topK<T extends { embedding: number[] }>(
  query: number[],
  items: T[],
  k: number,
  minScore = 0
): ScoredItem<T>[] {
  const scored: ScoredItem<T>[] = [];
  for (const item of items) {
    const score = cosineSimilarity(query, item.embedding);
    if (score >= minScore) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}
