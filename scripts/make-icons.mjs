// Regenerates public/icons/* from assets/brand/card-source.png (crest cropped and masked to a circle).
// Run: node scripts/make-icons.mjs
import sharp from 'sharp';

const BG = '#67a386';
const SRC = 'assets/brand/card-source.png';
const CX = 360, CY = 215, R = 150; // crest circle inside the 720x432 card image

const crest = await sharp(SRC)
  .extract({ left: CX - R, top: CY - R, width: 2 * R, height: 2 * R })
  .composite([{
    input: Buffer.from(`<svg width="${2 * R}" height="${2 * R}"><circle cx="${R}" cy="${R}" r="${R}"/></svg>`),
    blend: 'dest-in',
  }])
  .png()
  .toBuffer();

async function icon(size, fraction, out) {
  const d = Math.round(size * fraction);
  const c = await sharp(crest).resize(d, d, { kernel: 'lanczos3' }).toBuffer();
  const o = Math.round((size - d) / 2);
  await sharp({ create: { width: size, height: size, channels: 3, background: BG } })
    .composite([{ input: c, left: o, top: o }])
    .png()
    .toFile(out);
}

await icon(192, 0.86, 'public/icons/icon-192.png');
await icon(512, 0.86, 'public/icons/icon-512.png');
await icon(512, 0.6, 'public/icons/icon-maskable-512.png'); // inside the 80% maskable safe zone
await icon(180, 0.86, 'public/icons/apple-touch-icon.png');
await icon(48, 0.9, 'public/icons/favicon.png');
console.log('icons written');
