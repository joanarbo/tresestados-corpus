#!/usr/bin/env node
/*
 * indexnow.mjs · ping IndexNow (Bing + Yandex + Seznam + Naver) con las
 * URLs del sitemap recién buildeado.
 *
 * IndexNow es un protocolo push: en vez de esperar que el bot vuelva,
 * avisas tú a los motores. Misma key para todos los endpoints. La clave
 * de verificación vive en `public/<key>.txt` — se sirve tal cual desde
 * la raíz del dominio.
 *
 * Se lanza en `postbuild`. Si falla o la env var no está, sale en silencio
 * (no queremos reventar deploys por un ping que puede reintentarse).
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

const KEY = process.env.INDEXNOW_KEY ?? "13014efe0fad4d4f80ad4f03fe7c720a";
const HOST = process.env.SITE_HOST ?? "tresestados.design";
const ORIGIN = `https://${HOST}`;
const KEY_LOCATION = `${ORIGIN}/${KEY}.txt`;
const ENDPOINT = "https://api.indexnow.org/IndexNow";

// Skip salvo que estemos en un contexto de producción real. Netlify setea
// CONTEXT=production | deploy-preview | branch-deploy. En local la var
// no existe → salta. Para forzar pruebas locales: INDEXNOW_FORCE=1.
const ctx = process.env.CONTEXT;
if (process.env.INDEXNOW_SKIP === "1") {
  console.log("[indexnow] skipped (INDEXNOW_SKIP=1)");
  process.exit(0);
}
if (ctx !== "production" && process.env.INDEXNOW_FORCE !== "1") {
  console.log(
    `[indexnow] skipped (CONTEXT=${ctx ?? "undefined"}; usa INDEXNOW_FORCE=1 para forzar)`
  );
  process.exit(0);
}

// Check that the key file lives at public/<key>.txt — IndexNow requiere
// que la clave sea recuperable desde el dominio.
const keyFile = resolve(root, "public", `${KEY}.txt`);
if (!existsSync(keyFile)) {
  console.warn(
    `[indexnow] key file missing at public/${KEY}.txt — IndexNow rechazará.`
  );
  process.exit(0);
}

// Parse dist/sitemap-0.xml. Astro+@astrojs/sitemap genera un
// sitemap-index.xml que apunta a sitemap-0.xml con todos los <loc>.
const sitemapPath = resolve(root, "dist", "sitemap-0.xml");
if (!existsSync(sitemapPath)) {
  console.warn(
    "[indexnow] dist/sitemap-0.xml no existe — lanza `npm run build` antes."
  );
  process.exit(0);
}
const sitemap = readFileSync(sitemapPath, "utf8");
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => m[1].trim())
  .filter((u) => u.startsWith(ORIGIN));

if (urls.length === 0) {
  console.warn("[indexnow] sin URLs que notificar (¿dominio mal configurado?)");
  process.exit(0);
}

console.log(`[indexnow] notificando ${urls.length} URLs a ${ENDPOINT}`);

const payload = {
  host: HOST,
  key: KEY,
  keyLocation: KEY_LOCATION,
  urlList: urls,
};

try {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const bodyText = await res.text();
  // IndexNow devuelve 200 (aceptado), 202 (en cola), 400 (payload malo),
  // 403 (key no verificable), 422 (URLs no válidas), 429 (rate-limit).
  if (res.ok || res.status === 202) {
    console.log(`[indexnow] ok · status=${res.status}`);
  } else {
    console.warn(
      `[indexnow] respuesta no-OK · status=${res.status} · body=${bodyText.slice(0, 300)}`
    );
  }
} catch (err) {
  console.warn("[indexnow] fallo de red:", err?.message ?? err);
  // No reventamos el build.
}
