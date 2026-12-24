// Kullanım: node conv.mjs <kaynak.gltf> <cikti.glb> [oran] [doku boyutu] [boyanmış diff.png]
// Poly Haven modeli -> küçük GLB: üçgen azaltma, 512 px WebP doku, meshopt sıkıştırma.
// Oyunun paketlerine dahil değil; ayrı klasörde: npm i sharp meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
import fs from 'fs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [,, src, out, ratio = '0.4', size = '512', diff] = process.argv;
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const d = await io.read(src);
if (diff) for (const t of d.getRoot().listTextures()) if (/diff/.test(t.getURI())) t.setImage(fs.readFileSync(diff)).setMimeType('image/png');
await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: 0.004 }), dedup(), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+size, +size], quality: 78 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
fs.writeFileSync(out, await io.writeBinary(d));
let tri = 0; for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) tri += p.getIndices().getCount() / 3;
console.log(out.split('/').pop(), tri, 'üçgen', (fs.statSync(out).size / 1024) | 0, 'KB', d.getRoot().listMaterials().map((m) => m.getName() + ' ' + m.getAlphaMode()).join(', '));
