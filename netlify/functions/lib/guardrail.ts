/*
 * guardrail.ts · validación runtime del HTML generado.
 *
 * El modelo ha recibido la paleta canónica en el prompt y se le ha
 * prohibido inventar colores. Aquí comprobamos que lo ha cumplido.
 * Si detectamos un valor de color fuera del corpus, convertimos la
 * respuesta en un `refused` sintético — el guardrail es parte de la
 * demostración, no un chequeo silencioso.
 *
 * Además, eliminamos cualquier <script> o <style> global que se haya
 * colado: el HTML se va a inyectar en un iframe srcdoc pero preferimos
 * no confiar.
 */

export interface GuardrailReport {
  ok: boolean;
  cleaned_html: string;
  refusal?: {
    reason: "fuera_de_paleta" | "fuera_de_alcance";
    explanation: string;
    offending_values: string[];
  };
}

/**
 * Colores considerados "neutrales" que no requieren estar en el corpus:
 * blancos, negros, transparentes, currentColor. Útil para bordes y
 * tipografía por defecto.
 */
const NEUTRAL_COLORS = new Set([
  "transparent",
  "currentcolor",
  "inherit",
  "unset",
  "initial",
  "none",
  "#000",
  "#000000",
  "#fff",
  "#ffffff",
  "black",
  "white",
]);

/** Extrae valores de propiedades de color de un fragmento HTML inline-styled. */
export function extractColorValues(html: string): string[] {
  const values: string[] = [];
  const styleRe = /style\s*=\s*"([^"]*)"/gi;
  const colorPropRe = /\b(?:color|background(?:-color)?|border(?:-[a-z]+)?-color|fill|stroke|outline-color|box-shadow|text-shadow)\s*:\s*([^;"]+)/gi;

  for (const styleMatch of html.matchAll(styleRe)) {
    const styles = styleMatch[1];
    for (const propMatch of styles.matchAll(colorPropRe)) {
      values.push(propMatch[1].trim());
    }
  }
  return values;
}

/**
 * Normaliza un valor: lower-case, strip !important, trim.
 * Expande valores compuestos (box-shadow / border shorthand) extrayendo
 * los trozos que parezcan color.
 */
function normalizeValues(raw: string): string[] {
  const s = raw.toLowerCase().replace(/!important/g, "").trim();
  // Atajo: si el valor contiene funciones/hex/nombres de color,
  // los extraemos uno a uno.
  const parts: string[] = [];
  // hex
  for (const m of s.matchAll(/#[0-9a-f]{3,8}\b/g)) parts.push(m[0]);
  // rgb/rgba/hsl/hsla/oklch/color-mix
  for (const m of s.matchAll(
    /\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lch|lab|color|color-mix)\([^)]*\)/g
  ))
    parts.push(m[0]);
  // var() tokens
  for (const m of s.matchAll(/var\(\s*(--[a-z0-9-]+)[^)]*\)/g))
    parts.push(m[1]);
  // named colors — heurística mínima
  if (parts.length === 0) parts.push(s);
  return parts;
}

/**
 * Un valor es válido si:
 *   - es neutral (transparent, currentColor, black, white…)
 *   - referencia un token var(--foo) que aparezca en `allowedTokens`
 *   - es un color-mix(...) que SOLO contiene tokens válidos
 *   - es un literal hex/rgb/oklch listado explícitamente en `allowedLiterals`
 *
 * Nota: `allowedLiterals` incluye todos los valores literales encontrados
 * en los chunks del corpus (ej. "oklch(0.53 0.18 26)") — así el modelo
 * puede reutilizar los mismos valores documentados en las fichas sin
 * necesidad de envolverlos en var().
 */
function isValidColorValue(
  value: string,
  allowedTokens: Set<string>,
  allowedLiterals: Set<string>
): boolean {
  const v = value.trim();
  if (NEUTRAL_COLORS.has(v)) return true;

  // bare token (normalizeValues extrae `--foo` sin el wrapper var())
  if (/^--[a-z0-9-]+$/.test(v)) return allowedTokens.has(v);

  // var(--token)
  const varMatch = v.match(/^var\(\s*(--[a-z0-9-]+)/);
  if (varMatch) return allowedTokens.has(varMatch[1]);

  // color-mix recursivo
  if (v.startsWith("color-mix(")) {
    const inner = v.slice("color-mix(".length, v.lastIndexOf(")"));
    // extrae los sub-valores: saltamos "in oklch" y porcentajes
    const subs: string[] = [];
    for (const m of inner.matchAll(/var\(\s*(--[a-z0-9-]+)[^)]*\)/g))
      subs.push(m[0]);
    for (const m of inner.matchAll(/#[0-9a-f]{3,8}\b/g)) subs.push(m[0]);
    for (const m of inner.matchAll(
      /\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lch|lab)\([^)]*\)/g
    ))
      subs.push(m[0]);
    if (subs.length === 0) return true; // sólo literales neutros → ok
    return subs.every((s) =>
      isValidColorValue(s, allowedTokens, allowedLiterals)
    );
  }

  // literal exacto conocido
  if (allowedLiterals.has(v)) return true;

  // Nombres de color CSS (red, blue, fuchsia…) — prohibidos salvo
  // neutrales ya descartados arriba.
  if (/^[a-z][a-z0-9-]*$/.test(v)) return false;

  return false;
}

export function validateHtmlPalette(
  html: string,
  allowedTokensList: string[],
  allowedLiteralsList: string[]
): GuardrailReport {
  // Strip <script>, <link>, <style> — el HTML se inyecta en iframe srcdoc
  // pero hacemos defense-in-depth.
  const cleaned = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<link\b[^>]*\/?>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, "") // strip handlers inline onclick=…
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, "");

  const allowedTokens = new Set(allowedTokensList.map((t) => t.toLowerCase()));
  const allowedLiterals = new Set(
    allowedLiteralsList.map((t) => t.toLowerCase().trim())
  );

  const rawValues = extractColorValues(cleaned);
  const offending: string[] = [];

  for (const raw of rawValues) {
    const parts = normalizeValues(raw);
    for (const p of parts) {
      if (!isValidColorValue(p, allowedTokens, allowedLiterals)) {
        offending.push(p);
      }
    }
  }

  if (offending.length > 0) {
    return {
      ok: false,
      cleaned_html: cleaned,
      refusal: {
        reason: "fuera_de_paleta",
        explanation: `El modelo intentó usar colores fuera del corpus: ${[...new Set(offending)].join(", ")}. El design system rechaza la pieza para proteger la coherencia cromática.`,
        offending_values: [...new Set(offending)],
      },
    };
  }

  return { ok: true, cleaned_html: cleaned };
}
