# tresestados.design

Manifiesto editorial de **Los Tres Estados del Design System**, por Joan Arbó. Fase 0 — shell Astro con voz editorial, sin Bullipedia todavía (por diseño).

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # genera dist/
npm run preview  # sirve dist/
```

Node ≥ 18.17.1.

## Arquitectura

| Archivo                     | Rol                                                          |
| --------------------------- | ------------------------------------------------------------ |
| `src/tokens/primitive.json` | Materia prima: escalas de color, espacio, tipografía         |
| `src/tokens/semantic.json`  | Alias con intención (`color.action.primary` → primitive)     |
| `src/styles/tokens.css`     | CSS custom properties derivadas de los JSON (handwritten)    |
| `src/styles/fonts.css`      | `@font-face` Klim + stack de fallback                        |
| `src/styles/global.css`     | Reset, baseline, tipografía fluida                           |
| `src/styles/utilities.css`  | Patrones Every Layout (measure, stack, cluster)              |
| `src/layouts/*.astro`       | BaseLayout (html, head, footer) · EssayLayout (prosa larga)  |
| `src/components/*.astro`    | Header, Footer, SkipLink, Marginalia, Hito, RutaSelector     |
| `src/pages/*`               | `/`, `/manifiesto`, `/estados/*`, `/colofon`                 |

## Tipografía

Klim Type Foundry (Söhne Breit, Founders Grotesk, Söhne Mono, Tiempos Text). Los archivos son comerciales y no están en el repo. Coloca los WOFF2 en `public/fonts/` con estos nombres:

```
public/fonts/
  soehne-breit-medium.woff2
  founders-grotesk-medium.woff2
  soehne-mono-regular.woff2
  tiempos-text-italic.woff2
```

Hasta que aparezcan, el sitio usa el stack de fallback del sistema con la misma semántica.

## Deployment

`netlify.toml` en raíz. Conectar el repo en Netlify y está; `npm run build` → `dist/`.

## Estado

Fase 0. Sin Bullipedia, sin método, sin genealogías, sin agente. La voz primero. Para el resto, ver el plan en `/root/.claude/plans/`.
