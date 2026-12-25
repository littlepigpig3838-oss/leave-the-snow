/** 程式長出來的枝條：積雪的紅果灌木與落葉後的老樹。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const paint = (g: THREE.BufferGeometry, c: THREE.Color) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
interface Opt { seed: number; stems: number; height: number; thick: number; depth: number; spread: number; berries: boolean; snow: number }
export function branches({ seed, stems, height, thick, depth, spread, berries, snow }: Opt): THREE.BufferGeometry {
  let n = seed; const rnd = () => { n++; const s = Math.sin(n * 91.7) * 47453.13; return s - Math.floor(s); };
  const parts: THREE.BufferGeometry[] = [], up = new THREE.Vector3(0, 1, 0), bark = new THREE.Color(0x4a3b30), tip = new THREE.Color(0x6b4a38), white = new THREE.Color(0xe9eef4), red = new THREE.Color(0xb3141c), Q = new THREE.Quaternion(), M = new THREE.Matrix4();
  const grow = (p: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, d: number) => {
    let a = p.clone(), v = dir.clone(); const seg = d === depth ? 4 : 3;
    for (let i = 0; i < seg; i++) {
      v.add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.25, rnd() - 0.5).multiplyScalar(0.42)).normalize(); const l = len / seg, b = a.clone().addScaledVector(v, l), r0 = r * (1 - i / seg * 0.45), r1 = r * (1 - (i + 1) / seg * 0.45), sides = r0 > 0.03 ? 7 : 3;
      Q.setFromUnitVectors(up, v); M.compose(a.clone().lerp(b, 0.5), Q, new THREE.Vector3(1, 1, 1)); parts.push(paint(new THREE.CylinderGeometry(r1, r0, l * 1.04, sides, 1, true).applyMatrix4(M), d > 1 ? bark : tip));
      // 橫的枝條上積一條雪
      if (v.y < 0.86 && rnd() < snow) { M.compose(a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, r0 * 0.9 + 0.004, 0)), Q, new THREE.Vector3(1, 1, 1)); parts.push(paint(new THREE.CylinderGeometry(r1 * 0.8 + 0.005, r0 * 0.8 + 0.006, l, 3, 1, true).applyMatrix4(M), white)); }
      if (d > 0) for (let k = 0; k < (d === depth ? 1 : 2); k++) if (i > 0 || d < depth) { const o = new THREE.Vector3(rnd() - 0.5, rnd() * 0.5, rnd() - 0.5).normalize().multiplyScalar(0.75).add(v).normalize(); grow(b, o, len * (0.5 + rnd() * 0.22), r1 * 0.62, d - 1); }
      if (berries && d === 0) for (let k = 0; k < 2; k++) if (rnd() < 0.5) parts.push(paint(new THREE.SphereGeometry(0.011 + rnd() * 0.004, 7, 5).translate(b.x + (rnd() - 0.5) * 0.04, b.y - 0.012, b.z + (rnd() - 0.5) * 0.04), red));
      a = b;
    }
  };
  for (let i = 0; i < stems; i++) { const t = i * 2.4 + rnd(); grow(new THREE.Vector3(Math.cos(t) * spread * 0.12, -0.15, Math.sin(t) * spread * 0.12), new THREE.Vector3(Math.cos(t) * spread, 1, Math.sin(t) * spread).normalize(), height * (0.75 + rnd() * 0.4), thick, depth); }
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}
