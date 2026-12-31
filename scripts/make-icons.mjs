// Regenerates the club's brand images: the seal as SVG and PNG, the card ground, and the app icons.
// Run: node scripts/make-icons.mjs
//
// The only copy of the seal is a small raster with a glow around the dragon (assets/brand/seal-source.png). This
// traces the edge of the white artwork and redraws it as flat shapes, so it is sharp at any size and has no glow.
// The card ground is a crop of the club's card artwork (assets/brand/card-source.png) in dark greens.
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

const JADE = '#67a386';
const FOREST = '#1f4a3a';
const WHITE = '#ffffff';

// Seal geometry, in source pixels.
const SIZE = 512;
const C = 256;
const RING_R = 216.5; // middle of the white outer ring
const RING_W = 5;
const TEXT_R = 208; // lettering ends inside this
const DRAGON_R = 164; // the gap between the dragon and the lettering

// Tracing. The glow stays under EDGE; SHARPEN lifts the thin grey lines inside the dragon away from the white.
const SCALE = 4;
const EDGE = 226;
const SHARPEN = 1.6;
const TOLERANCE = 0.12;
const MIN_AREA = 5; // drops stray specks

async function traceField() {
  const n = SIZE * SCALE;
  const up = (img) => img.extractChannel('red').raw().toBuffer();
  const big = () => sharp('assets/brand/seal-source.png').removeAlpha().resize(n, n, { kernel: 'cubic' });
  const base = await up(big().blur(1.3));
  const soft = await up(big().blur(SCALE * 3));
  const v = new Float32Array(n * n);
  for (let i = 0; i < v.length; i++) v[i] = base[i] + SHARPEN * (base[i] - soft[i]) - EDGE;
  return { v, n };
}

/** Closed outlines where the field crosses zero, in source pixels, limited to a disc of radius `maxR`. */
function outlines({ v, n }, maxR) {
  const at = (x, y) => {
    const dx = (x + 0.5) / SCALE - C;
    const dy = (y + 0.5) / SCALE - C;
    return dx * dx + dy * dy > maxR * maxR ? -40 : v[y * n + x];
  };
  const point = new Map();
  const next = new Map();
  const link = (a, b) => next.set(a, b);
  const edge = (x, y, vertical) => {
    const key = (y * n + x) * 2 + (vertical ? 1 : 0);
    if (!point.has(key)) {
      const a = at(x, y);
      const b = vertical ? at(x, y + 1) : at(x + 1, y);
      const t = a / (a - b);
      point.set(key, [(x + 0.5 + (vertical ? 0 : t)) / SCALE, (y + 0.5 + (vertical ? t : 0)) / SCALE]);
    }
    return key;
  };
  const lo = Math.max(1, Math.floor((C - maxR) * SCALE) - 2);
  const hi = Math.min(n - 2, Math.ceil((C + maxR) * SCALE) + 2);
  for (let y = lo; y < hi; y++) {
    for (let x = lo; x < hi; x++) {
      const code = (at(x, y) > 0 ? 8 : 0) | (at(x + 1, y) > 0 ? 4 : 0) | (at(x + 1, y + 1) > 0 ? 2 : 0) | (at(x, y + 1) > 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = () => edge(x, y, false);
      const bottom = () => edge(x, y + 1, false);
      const left = () => edge(x, y, true);
      const right = () => edge(x + 1, y, true);
      // The white side is always on the same hand, so segments join head to tail.
      if (code === 8) link(left(), top());
      else if (code === 4) link(top(), right());
      else if (code === 12) link(left(), right());
      else if (code === 2) link(right(), bottom());
      else if (code === 6) link(top(), bottom());
      else if (code === 14) link(left(), bottom());
      else if (code === 1) link(bottom(), left());
      else if (code === 9) link(bottom(), top());
      else if (code === 13) link(bottom(), right());
      else if (code === 3) link(right(), left());
      else if (code === 11) link(right(), top());
      else if (code === 7) link(top(), left());
      else if (code === 10) { link(left(), top()); link(right(), bottom()); }
      else if (code === 5) { link(top(), right()); link(bottom(), left()); }
    }
  }
  const loops = [];
  while (next.size) {
    const [start] = next.keys();
    const loop = [];
    for (let k = start; next.has(k); ) {
      const to = next.get(k);
      next.delete(k);
      loop.push(point.get(k));
      k = to;
    }
    if (loop.length > 6 && Math.abs(area(loop)) > MIN_AREA) loops.push(loop);
  }
  return loops;
}

const area = (p) => p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0) / 2;

function simplify(p, tol) {
  const keep = new Uint8Array(p.length);
  const far = p.reduce((best, q, i) => (Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) > Math.hypot(p[best][0] - p[0][0], p[best][1] - p[0][1]) ? i : best), 0);
  keep[0] = keep[far] = 1;
  const stack = [[0, far], [far, p.length]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = p[a];
    const [bx, by] = p[b % p.length];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - p[i][1]) - (ax - p[i][0]) * (by - ay)) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

const f = (x) => Number(x.toFixed(1));

/** Rounds gentle bends into curves and leaves real corners sharp. */
function toPath(p) {
  const n = p.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [sx, sy] = mid(p[n - 1], p[0]);
  let d = `M${f(sx)} ${f(sy)}`;
  for (let i = 0; i < n; i++) {
    const prev = p[(i + n - 1) % n];
    const here = p[i];
    const to = mid(here, p[(i + 1) % n]);
    const turn = Math.abs(((Math.atan2(to[1] - here[1], to[0] - here[0]) - Math.atan2(here[1] - prev[1], here[0] - prev[0]) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    d += turn > 1 ? `L${f(here[0])} ${f(here[1])}L${f(to[0])} ${f(to[1])}` : `Q${f(here[0])} ${f(here[1])} ${f(to[0])} ${f(to[1])}`;
  }
  return `${d}Z`;
}

const field = await traceField();
const trace = (maxR) => outlines(field, maxR).map((l) => toPath(simplify(l, TOLERANCE))).join('');
const discR = RING_R + RING_W / 2;

/** The full seal, cropped to its own circle. */
const sealSvg = (art = trace(TEXT_R)) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${C - discR} ${C - discR} ${2 * discR} ${2 * discR}">` +
  `<circle cx="${C}" cy="${C}" r="${discR}" fill="${JADE}"/>` +
  `<circle cx="${C}" cy="${C}" r="${RING_R}" fill="none" stroke="${WHITE}" stroke-width="${RING_W}"/>` +
  `<path d="${art}" fill="${WHITE}" fill-rule="evenodd"/></svg>`;

/** The dragon alone, for sizes where the lettering would be unreadable. */
const markR = DRAGON_R + 12;
const dragon = trace(DRAGON_R);
const markSvg = (disc = true, ink = WHITE) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${C - markR} ${C - markR} ${2 * markR} ${2 * markR}">` +
  (disc ? `<circle cx="${C}" cy="${C}" r="${markR}" fill="${JADE}"/>` : '') +
  `<path d="${dragon}" fill="${ink}" fill-rule="evenodd"/></svg>`;

const seal = sealSvg();
const mark = markSvg();
const raster = (svg, px) => sharp(Buffer.from(svg), { density: 72 * Math.max(1, px / 340) }).resize(px, px).png({ compressionLevel: 9 });

writeFileSync('assets/brand/seal.svg', `${seal}\n`);
// Shown at 240 px at most, so this is sharp on a 2x screen. It is part of a first visit, so keep it small.
await raster(seal, 480).png({ palette: true, colours: 64 }).toFile('assets/brand/seal.png');
await raster(mark, 256).png({ palette: true, colours: 64 }).toFile('assets/brand/seal-mark.png');

async function icon(size, fraction, out, svg = seal, bg = FOREST) {
  const d = Math.round(size * fraction);
  const o = Math.round((size - d) / 2);
  const ground = bg ? { r: parseInt(bg.slice(1, 3), 16), g: parseInt(bg.slice(3, 5), 16), b: parseInt(bg.slice(5, 7), 16), alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 };
  let img = sharp({ create: { width: size, height: size, channels: 4, background: ground } }).composite([{ input: await raster(svg, d).toBuffer(), left: o, top: o }]);
  if (bg) img = img.flatten({ background: bg }); // iOS turns transparent icon pixels black
  await img.png({ compressionLevel: 9 }).toFile(out);
}

// Installed web app.
await icon(192, 0.86, 'public/icons/icon-192.png');
await icon(512, 0.86, 'public/icons/icon-512.png');
await icon(512, 0.62, 'public/icons/icon-maskable-512.png'); // inside the 80% maskable safe zone
await icon(180, 0.86, 'public/icons/apple-touch-icon.png');
await icon(48, 1, 'public/icons/favicon.png', mark, null);

// Native builds.
await icon(1024, 0.84, 'assets/images/icon.png');
await icon(48, 1, 'assets/images/favicon.png', mark, null);
await icon(512, 0.6, 'assets/images/splash-icon.png', seal, null);
await icon(512, 0.58, 'assets/images/android-icon-foreground.png', seal, null);
await icon(432, 0.5, 'assets/images/android-icon-monochrome.png', markSvg(false), null);
await sharp({ create: { width: 512, height: 512, channels: 3, background: FOREST } }).png().toFile('assets/images/android-icon-background.png');

// Card ground: the lotus on the right of the club's card, in dark greens. Kept low in contrast and capped in
// brightness, so white text on top stays above 4.5:1 wherever it lands.
const GROUND = { left: 516, top: 136, width: 204, height: 296 };
const LOW = [20, 50, 39];
const HIGH = [48, 96, 76];
const [w, h] = [816, 1184];
const grey = await sharp('assets/brand/card-source.png').extract(GROUND).greyscale().resize(w, h, { kernel: 'lanczos3' }).blur(1.2).normalise().raw().toBuffer();
const channels = grey.length / (w * h);
const rgb = Buffer.alloc(w * h * 3);
for (let i = 0; i < w * h; i++) {
  const t = (grey[i * channels] / 255) ** 1.15;
  for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(LOW[c] + (HIGH[c] - LOW[c]) * t);
}
await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 72, mozjpeg: true }).toFile('assets/brand/card-ground.jpg');

console.log('brand images written');
