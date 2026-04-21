#!/usr/bin/env node
// Genera los favicons PNG/ICO a partir de public/favicon.svg.
// Requiere `sharp` (devDependency). Ejecutar puntualmente cuando
// el favicon.svg cambie; los binarios se commitean al repo.

import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const pub = resolve(root, "public");
const svg = readFileSync(resolve(pub, "favicon.svg"));

// ICO de 32×32 (suficiente para navegadores modernos que caen al ICO).
const ico32 = await sharp(svg, { density: 384 })
  .resize(32, 32, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();
writeFileSync(resolve(pub, "favicon-32x32.png"), ico32);

// Apple touch icon 180×180 con fondo sólido (Apple ignora transparencia).
const apple = await sharp(svg, { density: 1024 })
  .resize(180, 180, { fit: "contain", background: { r: 253, g: 252, b: 247, alpha: 1 } })
  .flatten({ background: { r: 253, g: 252, b: 247 } })
  .png()
  .toBuffer();
writeFileSync(resolve(pub, "apple-touch-icon.png"), apple);

// ICO "real": usamos el PNG 32×32 empaquetado en estructura ICO mínima
// (header BMP/PNG ICO que todos los navegadores aceptan desde 2009).
function pngToIco(pngBuffer) {
  const size = 32;
  const ICONDIR = Buffer.alloc(6);
  ICONDIR.writeUInt16LE(0, 0);         // reserved
  ICONDIR.writeUInt16LE(1, 2);         // ICO type
  ICONDIR.writeUInt16LE(1, 4);         // images count

  const ICONDIRENTRY = Buffer.alloc(16);
  ICONDIRENTRY.writeUInt8(size, 0);    // width
  ICONDIRENTRY.writeUInt8(size, 1);    // height
  ICONDIRENTRY.writeUInt8(0, 2);       // colors
  ICONDIRENTRY.writeUInt8(0, 3);       // reserved
  ICONDIRENTRY.writeUInt16LE(1, 4);    // planes
  ICONDIRENTRY.writeUInt16LE(32, 6);   // bpp
  ICONDIRENTRY.writeUInt32LE(pngBuffer.length, 8); // image size
  ICONDIRENTRY.writeUInt32LE(22, 12);  // offset

  return Buffer.concat([ICONDIR, ICONDIRENTRY, pngBuffer]);
}
writeFileSync(resolve(pub, "favicon.ico"), pngToIco(ico32));

console.log("Wrote favicon-32x32.png, apple-touch-icon.png, favicon.ico");
