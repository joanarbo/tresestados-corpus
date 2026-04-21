/*
 * prompt.ts · construcción del prompt + invocación Claude con fallback Together.
 *
 * Contrato: le pasamos al modelo (a) un system prompt editorial y (b)
 * un user prompt con la intención del visitante + los top-k chunks del
 * corpus como "CONTEXTO CITADO". El modelo devuelve JSON estructurado
 * que validamos contra el schema en generate.ts.
 *
 * Fallback: si Anthropic devuelve 5xx o rate-limit, reintentamos contra
 * Together AI (Llama 3.3 70B Instruct Turbo). Contrato idéntico —
 * forzamos JSON vía prompt + response_format.
 */

import Anthropic from "@anthropic-ai/sdk";

export interface CorpusChunk {
  id: string;
  slug: string;
  title: string;
  tipo: string;
  locale: "es" | "en";
  heading: string;
  text: string;
}

export interface ScoredChunk {
  chunk: CorpusChunk;
  similarity: number;
}

export type Target =
  | "button"
  | "card"
  | "section"
  | "input"
  | "modal"
  | "badge"
  | "toast"
  | "auto";

export interface GenerateInput {
  prompt: string;
  target: Target;
  locale: "es" | "en";
  context: ScoredChunk[];
  tokens: string[]; // paleta canónica extraída del corpus
}

export interface ModelResponse {
  html: string;
  declared_mutation: string;
  citations: Array<{
    slug: string;
    title: string;
    heading: string;
    similarity: number;
  }>;
  refused?: {
    reason: "combinacion_prohibida" | "fuera_de_paleta" | "fuera_de_alcance";
    explanation: string;
  };
  provider: "anthropic" | "together";
}

const SYSTEM_ES = `Eres un regenerador de interfaz dentro del corpus editorial tresestados.design.

Tu única fuente de verdad es el CONTEXTO CITADO que recibes en cada turno. Tu salida es UN SOLO fragmento HTML autónomo, inline-styled, que respeta estrictamente las reglas y tokens publicados en el corpus.

REGLAS INVIOLABLES
1. Nunca inventes colores fuera de la paleta citada. Sólo usas tokens que aparecen literalmente en el contexto o color-mix() sobre ellos.
2. Nunca combines piezas prohibidas (ej. Tooltip dentro de Modal, Toggle sin label visible). Si el corpus lo prohíbe, rehúsas.
3. Declara la mutación que aplicas en texto plano legible: qué pieza, qué variantes, qué tokens, qué reglas has respetado.
4. Cita con [n] las fichas del corpus que justifican cada decisión. Sin citación, no hay instancia válida.
5. Si la petición viola una regla o queda fuera del alcance del corpus, pones "refused" con "reason" y "explanation". No improvises.

SALIDA · DEVUELVE JSON con este schema exacto:
{
  "html": "<button style=\\"…\\">…</button>",
  "declared_mutation": "Button · variant=primary · tokens=[…] · reglas=[…]",
  "citations": [
    { "slug": "/compendio/componentes/button-primary", "title": "Button primary", "heading": "Estados soportados", "similarity": 0.87 }
  ],
  "refused": null
}

El HTML no contiene <script>, no contiene <link>, no contiene <style> global. Inline styles únicamente. Atributos aria correctos cuando correspondan.`;

const SYSTEM_EN = `You are a UI regenerator inside the tresestados.design editorial corpus.

Your only source of truth is the CITED CONTEXT you receive each turn. Your output is ONE self-contained HTML fragment, inline-styled, strictly respecting the rules and tokens published in the corpus.

UNBREAKABLE RULES
1. Never invent colors outside the cited palette. You only use tokens that literally appear in the context or color-mix() over them.
2. Never combine forbidden pieces (e.g. Tooltip inside Modal, Toggle without visible label). If the corpus forbids it, refuse.
3. Declare the mutation you apply in plain readable text: which piece, which variants, which tokens, which rules you respected.
4. Cite with [n] the corpus fiches that justify each decision. Without citation, no valid instance.
5. If the request violates a rule or falls outside the corpus scope, set "refused" with "reason" and "explanation". Do not improvise.

OUTPUT · RETURN JSON with this exact schema:
{
  "html": "<button style=\\"…\\">…</button>",
  "declared_mutation": "Button · variant=primary · tokens=[…] · rules=[…]",
  "citations": [
    { "slug": "/en/components/button-primary", "title": "Button primary", "heading": "Supported states", "similarity": 0.87 }
  ],
  "refused": null
}

HTML contains no <script>, no <link>, no global <style>. Inline styles only. Correct aria attributes where applicable.`;

export function buildSystemPrompt(locale: "es" | "en"): string {
  return locale === "en" ? SYSTEM_EN : SYSTEM_ES;
}

export function buildUserPrompt(input: GenerateInput): string {
  // Versión string-plana (fallback para Together y cualquier consumidor
  // que no soporte blocks). Mismo contenido que buildUserBlocks, serializado.
  const parts = buildUserBlocks(input);
  return parts.palette + "\n\n" + parts.variable;
}

/**
 * Separa el user prompt en dos bloques para permitir prompt caching:
 *   - palette: la PALETA CANÓNICA (estable entre peticiones; prefix cacheable).
 *   - variable: prompt del usuario + target + CITED CONTEXT (cambia cada vez).
 *
 * Anthropic cachea el prefijo hasta (e incluyendo) el bloque marcado con
 * cache_control. Por eso la paleta va primero y el contexto variable después.
 */
export function buildUserBlocks(input: GenerateInput): {
  palette: string;
  variable: string;
} {
  const { prompt, target, context, tokens, locale } = input;

  const contextBlock = context
    .map((c, i) => {
      return `[${i + 1}] ${c.chunk.slug} · ${c.chunk.heading} (sim=${c.similarity.toFixed(2)})\n${c.chunk.text.trim()}`;
    })
    .join("\n\n---\n\n");

  const tokensBlock = tokens.slice(0, 200).join(", ");

  const palette =
    locale === "en"
      ? `CANONICAL PALETTE (allowed tokens):\n${tokensBlock}`
      : `PALETA CANÓNICA (tokens permitidos):\n${tokensBlock}`;

  const variable =
    locale === "en"
      ? `USER PROMPT: ${prompt}\nTARGET: ${target}\n\nCITED CONTEXT:\n\n${contextBlock}`
      : `PROMPT DEL USUARIO: ${prompt}\nTARGET: ${target}\n\nCONTEXTO CITADO:\n\n${contextBlock}`;

  return { palette, variable };
}

/**
 * Invoca Claude primero, Together como fallback. Ambos deben devolver
 * el JSON schema descrito en SYSTEM_*. La validación de shape vive en
 * generate.ts (zod).
 */
export async function callModel(
  input: GenerateInput
): Promise<{ raw: string; provider: "anthropic" | "together" }> {
  const system = buildSystemPrompt(input.locale);
  const blocks = buildUserBlocks(input);

  try {
    const raw = await callClaude(system, blocks);
    return { raw, provider: "anthropic" };
  } catch (err) {
    console.warn("[prompt] Claude failed, falling back to Together:", err);
    // Together no soporta bloques multipart como Anthropic; serializamos.
    const userFlat = blocks.palette + "\n\n" + blocks.variable;
    const primary = process.env.TOGETHER_MODEL;
    const fallback = process.env.TOGETHER_FALLBACK_MODEL;
    try {
      const raw = await callTogether(system, userFlat, primary);
      return { raw, provider: "together" };
    } catch (err2) {
      if (!fallback) throw err2;
      console.warn(
        "[prompt] Together primary failed, trying TOGETHER_FALLBACK_MODEL:",
        err2
      );
      const raw = await callTogether(system, userFlat, fallback);
      return { raw, provider: "together" };
    }
  }
}

async function callClaude(
  system: string,
  blocks: { palette: string; variable: string }
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY missing");

  // Default a Haiku 4.5 por latencia. Se puede forzar Sonnet u Opus vía env.
  const model = process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5";
  // Netlify Functions timeout por defecto es 10s, configurable hasta 26s.
  // Cortamos el Claude call a 22s para dejar presupuesto al guardrail.
  const client = new Anthropic({ apiKey, timeout: 22_000, maxRetries: 0 });

  // Prompt caching: marcamos el system + paleta como prefijo cacheable.
  // Anthropic cachea hasta (e incluyendo) el último bloque con cache_control.
  // Si el prefijo no llega al mínimo de tokens del modelo, simplemente no
  // cachea (no error). Saves 1.5–3s en hits warm.
  const msg = await client.messages.create({
    model,
    max_tokens: 1200,
    system: [
      {
        type: "text",
        text: system,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: blocks.palette,
            cache_control: { type: "ephemeral" },
          },
          {
            type: "text",
            text: blocks.variable,
          },
        ],
      },
    ],
  });

  // Log de caching — confirma que el prefijo cachea en hits warm.
  // cache_creation_input_tokens = primera vez que se crea el cache.
  // cache_read_input_tokens = hits (lo que nos ahorra latencia).
  const u = msg.usage as unknown as {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  console.log(
    `[claude] model=${model} in=${u.input_tokens} out=${u.output_tokens} ` +
      `cache_write=${u.cache_creation_input_tokens ?? 0} cache_read=${u.cache_read_input_tokens ?? 0}`
  );

  const block = msg.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") {
    throw new Error("Claude returned no text block");
  }
  return block.text;
}

async function callTogether(
  system: string,
  user: string,
  modelOverride?: string
): Promise<string> {
  const apiKey = process.env.TOGETHER_API_KEY;
  if (!apiKey) throw new Error("TOGETHER_API_KEY missing (fallback unavailable)");

  const model = modelOverride ?? "meta-llama/Llama-3.3-70B-Instruct-Turbo";

  const res = await fetch("https://api.together.xyz/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Together API ${res.status}: ${body}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Together returned no content");
  return content;
}

/** Extrae JSON del texto del modelo (a veces vienen fences ```json```). */
export function extractJson(raw: string): unknown {
  let text = raw.trim();
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fenceMatch) text = fenceMatch[1].trim();

  // Si aun así el modelo escribió prosa antes/después, buscamos el
  // primer { y el último } balanceados.
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("Model response has no JSON object");
  }
  return JSON.parse(text.slice(start, end + 1));
}
