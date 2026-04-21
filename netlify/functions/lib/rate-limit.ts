/*
 * rate-limit.ts · LRU en memoria por IP.
 *
 * Límite por defecto: 15 peticiones / 60 s por IP. Suficiente para un
 * sitio editorial; evita quemar tokens Voyage + Claude si alguien se
 * aburre. Un cold-start borra el estado — aceptable.
 *
 * Para tráfico mayor habría que migrar a Upstash Redis o similar, pero
 * eso sale del alcance declarado del Estado 3 en vivo.
 */

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 15;
const MAX_KEYS = 2048; // protege contra llenado de memoria por IP spoof.

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: number;
}

export function rateLimit(ip: string): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(ip);

  if (!existing || existing.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    pruneIfNeeded();
    return { ok: true, remaining: MAX_REQUESTS - 1, resetAt: now + WINDOW_MS };
  }

  if (existing.count >= MAX_REQUESTS) {
    return { ok: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    ok: true,
    remaining: MAX_REQUESTS - existing.count,
    resetAt: existing.resetAt,
  };
}

function pruneIfNeeded() {
  if (buckets.size < MAX_KEYS) return;
  const now = Date.now();
  for (const [ip, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(ip);
  }
}

/** Extrae la IP del cliente desde headers Netlify/proxy. */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  const xnf = req.headers.get("x-nf-client-connection-ip");
  if (xnf) return xnf.trim();
  return "unknown";
}
