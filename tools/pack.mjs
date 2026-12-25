// 把 assets-src 的原始素材壓成 public/a 的網頁版。用法：node tools/pack.mjs
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const f = n => n.map(v => +v.toFixed(2)).join(',');
const lines = await Promise.all((await readdir('assets-src/models')).map(async m => {
  const doc = await io.read(`assets-src/models/${m}/${m}.gltf`);
  const steps = [dedup(), prune(), weld()];
  const [ratio, error] = { fir_sapling: [0.05, 0.08], rock_moss_set_01: [0.1, 0.03], tree_stump_01: [0.12, 0.02], wooden_barrels_01: [0.25, 0.01], tool_cart: [0.25, 0.01], street_lamp_02: [0.25, 0.01], metal_trash_can: [0.45, 0.005], covered_car: [0.6, 0.005], wooden_broom: [0.3, 0.01], old_military_crate: [0.4, 0.01] }[m] ?? [];
  if (ratio) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error }));
  steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }), quantize());
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const nodes = scene.listChildren().map(n => { const b = getBounds(n); return `${n.getName()}[${f(b.min)}|${f(b.max)}]`; });
  await doc.transform(...steps);
  await io.write(`public/a/${m}.glb`, doc);
  let tris = 0; for (const me of doc.getRoot().listMeshes()) for (const p of me.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  return `${m} ${((await stat(`public/a/${m}.glb`)).size / 1e6).toFixed(2)}MB ${Math.round(tris)}tri ${nodes.slice(0, 8).join(' ')}`;
}));
await Promise.all((await readdir('assets-src/tex')).map(t => sharp(`assets-src/tex/${t}`).webp({ quality: 84 }).toFile(`public/a/${t.replace('.jpg', '.webp')}`)));
// 天空：背景用 4K 影像（亮度除以 SKY_MAX 後存 sRGB），光照用縮小的 HDR
const SKY_MAX = 4, hdr = new HDRLoader().setDataType(FloatType).parse((b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))(await readFile('assets-src/hdri/snowy_hillside.hdr')));
const { width: W, height: H, data: D } = hdr, px = Buffer.alloc(W * H * 3), enc = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.round(255 * enc(Math.min(1, D[i * 4 + c] / SKY_MAX)));
await sharp(px, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 90 }).toFile('public/a/sky.webp');
const w = 512, h = 256, k = W / w, out = Buffer.alloc(w * h * 4); let best = [0, 0, 0], avg = [0, 0, 0];
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const s = [0, 0, 0];
  for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) for (let c = 0; c < 3; c++) s[c] += D[((y * k + b) * W + x * k + a) * 4 + c] / (k * k);
  if (y > 124 && y < 128) s.forEach((v, c) => { avg[c] += v / (3 * w); });
  let m = Math.max(...s); if (m > best[0]) best = [m, x / w, y / h];
  if (m > 24) { s.forEach((v, c) => { s[c] = v * 24 / m; }); m = 24; } // 太陽由平行光負責，避免環境光出現亮斑
  const e = m > 1e-32 ? Math.ceil(Math.log2(m) + 1e-9) : -128, f = m > 1e-32 ? 256 / 2 ** e : 0;
  s.forEach((v, c) => { out[(y * w + x) * 4 + c] = Math.min(255, v * f); }); out[(y * w + x) * 4 + 3] = e + 128;
}
await writeFile('public/a/env.hdr', Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`), out]));
await rm('public/a/sky.hdr', { force: true });
console.log('最亮處', best.map(v => +v.toFixed(3)).join(','), '地平線平均', avg.map(v => +v.toFixed(3)).join(','));
console.log(lines.join('\n'));
