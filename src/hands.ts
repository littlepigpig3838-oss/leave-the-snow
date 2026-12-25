/** 把掃描的平放手套處理成可用的手：張開的手與握住鏟柄的手。 */
import * as THREE from 'three';
import { float } from './assets.ts';

/** 模型裡疊著兩隻手套，取上面那隻（右手、掌心朝下），擺正成手指朝 +z、手腕在原點。 */
export function rightHand(src: THREE.Group): { geo: THREE.BufferGeometry; mat: THREE.Material } {
  src.updateMatrixWorld(true); let mesh!: THREE.Mesh; src.traverse(o => { if (o instanceof THREE.Mesh) mesh = o; });
  const g = float(mesh.geometry, mesh.matrixWorld), p = g.attributes.position, n = p.count, root = new Int32Array(n).map((_, i) => i);
  const find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  const weld = new Map<string, number>();
  for (let i = 0; i < n; i++) { const k = `${Math.round(p.getX(i) * 4000)},${Math.round(p.getY(i) * 4000)},${Math.round(p.getZ(i) * 4000)}`, j = weld.get(k); if (j === undefined) weld.set(k, i); else root[find(i)] = find(j); }
  const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { root[find(ix.getX(i))] = find(ix.getX(i + 1)); root[find(ix.getX(i + 1))] = find(ix.getX(i + 2)); }
  const sum = new Map<number, [number, number]>(); for (let i = 0; i < n; i++) { const r = find(i), s = sum.get(r) ?? [0, 0]; s[0]++; s[1] += p.getY(i); sum.set(r, s); }
  const big = [...sum].filter(([, s]) => s[0] > n * 0.15).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0])[0][0];
  const tri: number[] = []; for (let i = 0; i < ix.count; i += 3) if (find(ix.getX(i)) === big) tri.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
  const map = new Map<number, number>(), P: number[] = [], U: number[] = [], uv = g.attributes.uv, I = tri.map(i => { let k = map.get(i); if (k === undefined) { k = map.size; map.set(i, k); P.push(p.getX(i), p.getY(i), p.getZ(i)); U.push(uv.getX(i), uv.getY(i)); } return k; });
  const out = new THREE.BufferGeometry(); out.setIndex(I); out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  out.computeBoundingBox(); const b = out.boundingBox!, q = out.attributes.position, mean = (lo: number, hi: number) => { const v = new THREE.Vector3(); let c = 0; for (let i = 0; i < q.count; i++) { const f = (q.getZ(i) - b.min.z) / (b.max.z - b.min.z); if (f >= lo && f <= hi) { v.x += q.getX(i); v.y += q.getY(i); v.z += q.getZ(i); c++; } } return v.divideScalar(c); };
  const w = mean(0, 0.08), d = mean(0.42, 0.56).sub(w); // 手腕到掌心的方向
  out.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(d.normalize(), new THREE.Vector3(0, 0, 1))).multiply(new THREE.Matrix4().makeTranslation(-w.x, -w.y, -w.z)));
  smooth(out); return { geo: out, mat: mesh.material as THREE.Material };
}
function smooth(g: THREE.BufferGeometry) { // 合併接縫處的法線
  g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, m = new Map<string, THREE.Vector3>(), key = (i: number) => `${Math.round(p.getX(i) * 4000)},${Math.round(p.getY(i) * 4000)},${Math.round(p.getZ(i) * 4000)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), v = m.get(k) ?? new THREE.Vector3(); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); m.set(k, v); }
  for (let i = 0; i < p.count; i++) { const v = m.get(key(i))!.clone().normalize(); n.setXYZ(i, v.x, v.y, v.z); }
}
/** 讓手指繞著 x 軸方向的圓柱彎曲。原點會移到圓柱中心。amount 1 為握緊，0.35 為捧雪。 */
export function curl(src: THREE.BufferGeometry, amount: number, radius: number, mirror: boolean): THREE.BufferGeometry {
  const g = src.clone(), p = g.attributes.position; g.computeBoundingBox(); const L = g.boundingBox!.max.z, z0 = L * 0.5, BN = 24, bins: number[][] = Array.from({ length: BN + 1 }, () => []);
  for (let i = 0; i < p.count; i++) bins[Math.max(0, Math.min(BN, Math.round(p.getZ(i) / L * BN)))].push(p.getY(i));
  const mid = bins.map(b => { b.sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }), at = (z: number) => { const f = Math.max(0, Math.min(BN - 0.001, z / L * BN)), k = Math.floor(f); return mid[k] + (mid[k + 1] - mid[k]) * (f - k); };
  const base = at(z0), half = 0.015, R = radius / amount, yc = base - half - R;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); let y = p.getY(i), Z = z;
    if (z > z0) { const r = Math.max(R * 0.9, y - at(z) + base - yc), th = Math.min(4.3, (z - z0) / (R + half)); Z = z0 + r * Math.sin(th); y = yc + r * Math.cos(th); }
    p.setXYZ(i, mirror ? -x : x, y - yc, Z - z0);
  }
  if (mirror) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } }
  g.userData.wrist = new THREE.Vector3(0, -yc, -z0); smooth(g); return g;
}
/** 法蘭絨袖子：長度 1，沿 +z，帶皺褶。 */
export function sleeve(): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.066, 0.05, 1, 28, 40, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y, x), k = 1 + 0.045 * Math.sin(z * 42 + Math.sin(a * 2) * 1.6) + 0.03 * Math.sin(z * 19 + a * 3) + (z < 0.05 ? 0.09 : 0); p.setXY(i, x * k, y * k); }
  g.computeVertexNormals();
  const c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d')!; q.fillStyle = '#6b1f1b'; q.fillRect(0, 0, 256, 256);
  for (const [o, w, col] of [[20, 58, 'rgba(22,20,24,.55)'], [150, 58, 'rgba(22,20,24,.55)'], [108, 7, 'rgba(214,190,150,.35)'], [236, 7, 'rgba(214,190,150,.35)']] as const) { q.fillStyle = col; q.fillRect(o, 0, w, 256); q.fillRect(0, o, 256, w); }
  for (let i = 0; i < 16000; i++) { q.fillStyle = i % 2 ? 'rgba(255,235,215,.07)' : 'rgba(0,0,0,.10)'; q.fillRect(Math.random() * 256, Math.random() * 256, 1, 3); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 4); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.97, side: THREE.DoubleSide })); m.castShadow = true; return m;
}
