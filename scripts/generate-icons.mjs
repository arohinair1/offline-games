import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const iconsDir = resolve(root, "public/icons");

/** Mark sits inside the maskable safe zone (center ~60%). */
const artwork = `
<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="#4540b8"/>
  <path d="M256 168 L348 300 H164 Z" fill="none" stroke="#f6f7ff" stroke-width="22" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M188 332 H324" stroke="#d9dcff" stroke-width="14" stroke-linecap="round"/>
</svg>`;

async function png(size) {
  return sharp(Buffer.from(artwork)).resize(size, size).png().toBuffer();
}

await mkdir(iconsDir, { recursive: true });
await sharp(await png(192)).toFile(resolve(iconsDir, "icon-192.png"));
await sharp(await png(512)).toFile(resolve(iconsDir, "icon-512.png"));
await sharp(await png(512)).toFile(resolve(iconsDir, "icon-maskable-512.png"));
await sharp(await png(180)).toFile(resolve(iconsDir, "apple-touch-icon.png"));
console.log("Wrote public/icons");
