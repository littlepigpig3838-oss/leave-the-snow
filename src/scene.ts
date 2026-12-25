import * as THREE from 'three';
import { branches } from './plants.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Region, SnowField } from './snow.ts';
import { BINS, BOUNDS, EXIT, ICE, POND, PROPS, ROOF, ZONES, inHouse, outer, snowDepth, yard } from './world.ts';
import { TASKS } from './tasks.ts';
import { float, groundMaterial, mergeStatic, meterBox, snowCap, roundCap, snowMaterial, snowify, type Assets, type Maps } from './assets.ts';

export class SnowMesh {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private dep: THREE.BufferAttribute;
  private cut: THREE.BufferAttribute;
  private field: SnowField;
  readonly hint = { uRect: { value: new THREE.Vector4() }, uHint: { value: 0 }, uTask: { value: new THREE.Vector4() }, uTaskR: { value: 0 }, uAim: { value: new THREE.Vector4() }, uAimS: { value: new THREE.Vector3() } };

  constructor(field: SnowField, tex: Maps) {
    this.field = field;
    const n = field.nx, m = field.nz;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * m * 3), 3);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * m * 3), 3);
    this.dep = new THREE.BufferAttribute(new Float32Array(n * m), 1); this.cut = new THREE.BufferAttribute(new Float32Array(n * m), 1);
    const idx: number[] = [], near = new Uint8Array(n * m); // 只畫院子附近的格子
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) near[j * n + i] = +(yard(field.x0 + i * field.cell, field.z0 + j * field.cell) > -0.1);
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if (!(near[a] | near[b] | near[c] | near[d])) continue;
      if ((i + j) % 2) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
    }
    this.geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    this.geo.setAttribute('position', this.pos); this.geo.setAttribute('normal', this.nor); this.geo.setAttribute('aDepth', this.dep); this.geo.setAttribute('aCut', this.cut);
    this.mesh = new THREE.Mesh(this.geo, snowMaterial(tex, true, this.hint));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.refreshAll();
  }
  refreshAll() { this.refresh({ x0: 0, z0: 0, x1: this.field.nx - 1, z1: this.field.nz - 1 }); }
  refresh(r: Region) {
    const { nx: n, nz: m, x0, z0, cell, depth: d, base } = this.field, C = this.cut.array as Float32Array;
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, D = this.dep.array as Float32Array;
    for (let j = r.z0; j <= r.z1; j++) for (let i = r.x0; i <= r.x1; i++) {
      const k = j * n + i, h = d[k];
      P[k * 3] = x0 + i * cell; P[k * 3 + 1] = h; P[k * 3 + 2] = z0 + j * cell;
      const nx = d[i > 0 ? k - 1 : k] - d[i < n - 1 ? k + 1 : k], nz = d[j > 0 ? k - n : k] - d[j < m - 1 ? k + n : k];
      const ny = 2 * cell, l = 1 / Math.hypot(nx, ny, nz);
      N[k * 3] = nx * l; N[k * 3 + 1] = ny * l; N[k * 3 + 2] = nz * l;
      D[k] = h; C[k] = Math.max(0, base[k] - h); // 被挖掉多少
    }
    const start = r.z0 * n, count = (r.z1 - r.z0 + 1) * n;
    for (const a of [this.pos, this.nor, this.dep, this.cut]) { a.addUpdateRange(start * a.itemSize, count * a.itemSize); a.needsUpdate = true; }
  }
}

export interface World {
  follow(x: number, z: number): void;
  openGate(zone: number, instant?: boolean): void;
  /** 冰塊：0 完好、0~1 裂痕程度、1 碎開。 */
  setIce(i: number, damage: number): void;
  /** 屋頂的雪裂成六片；敲鬆後滑落。 */
  crackRoof(): void;
  setRoof(i: number, damage: number): void;
  /** 開始滑落；onLand 在雪落地時呼叫。gone 為 true 時直接消失（讀檔）。 */
  dropRoof(i: number, gone: boolean, onLand?: () => void): void;
  /** 秘密結局的遺物與晨光。 */
  showLast(on: boolean): void;
  dawn: number;
  /** 完成任務：點亮那盞燈，並觸發該處的變化。 */
  wake(task: number): void;
  /** 煙囪的煙要多濃（1 為平常）。 */
  smoke: number;
  fixDrain(zone: number): void;
  update(dt: number, time: number, eye: THREE.Vector3): void;
  relics: THREE.Object3D[];
  snowMat: THREE.MeshStandardMaterial;
}
const SKY_MAX = 4;
const rnd = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

export function buildWorld(scene: THREE.Scene, A: Assets): World {
  // 天空、環境光與主光（方向取自實景中的太陽）
  scene.environment = A.env; scene.environmentIntensity = 1.05;
  const FOG = new THREE.Color(0.47, 0.49, 0.52); scene.fog = new THREE.FogExp2(FOG, 0.0135);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), new THREE.MeshBasicMaterial({ map: A.sky, side: THREE.BackSide, fog: false, depthWrite: false, color: new THREE.Color(SKY_MAX, SKY_MAX, SKY_MAX) }));
  dome.scale.x = -1; dome.rotation.y = Math.PI; dome.renderOrder = 4; scene.add(dome);
  const SUN = new THREE.Vector3(0.76, 0.5, 0.55).normalize();
  const sun = new THREE.DirectionalLight(0xfff0dd, 1.5);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 45 });
  scene.add(sun, sun.target);

  const snowMat = snowMaterial(A.tex.snow_02, false);
  const stone = A.pbr('stacked_stone_wall', 1.7, { snow: 0.7, tint: 0x9fa6ab }), siding = A.pbr('weathered_plank_siding', 2.2, { tint: 0xb3b2ae }), planks = A.pbr('weathered_brown_planks', 1.8, { snow: 0.9 });
  const dark = A.pbr('weathered_brown_planks', 1.6, { tint: 0x8d7a68 }), trim = A.pbr('weathered_brown_planks', 2.6, { tint: 0xd9d2c6 }), slate = A.pbr('roof_slates_02', 2.4, { snow: 1, tint: 0x8a8c92 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 0.75, roughness: 0.5 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = scene, cast = true) => {
    const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o;
  };
  const cap = (w: number, d: number, h: number, x: number, y: number, z: number, parent: THREE.Object3D = scene) => add(snowCap(w, d, h, x * 3 + z), snowMat, x, y, z, parent);

  // 地面：一整片，材質在著色器裡自然過渡
  add(new THREE.PlaneGeometry(BOUNDS.x1 - BOUNDS.x0 + 1, BOUNDS.z1 - BOUNDS.z0 + 1).rotateX(-Math.PI / 2), groundMaterial(A), (BOUNDS.x0 + BOUNDS.x1) / 2, 0, (BOUNDS.z0 + BOUNDS.z1) / 2, scene, false).renderOrder = 2;

  // 院外的雪地：從院子邊緣自然隆起成雪堆，再連到遠方的坡
  const wave = (x: number, z: number) => 0.5 + 0.28 * Math.sin(x * 0.9 + 1.3) * Math.cos(z * 0.7) + 0.22 * Math.sin(x * 0.37 - z * 0.51);
  const land = (x: number, z: number) => {
    // 雪堤：一出院子就明顯隆起，看得出過不去；房子、溫室、棚子旁和大門口放低
    const o = Math.max(0, -yard(x, z)), out = Math.min(1, o / 1.7), k = Math.min(1, o / 0.95), bank = k * k * (3 - 2 * k), box = (cx: number, cz: number, w: number, d: number, f: number) => Math.min(1, Math.hypot(Math.max(0, Math.abs(x - cx) - w), Math.max(0, Math.abs(z - cz) - d)) / f);
    const calm = Math.max(0.08, box(0, -8.05, 5.2, 2.9, 1.3)) * Math.max(0.05, box(8.7, -16.2, 2.3, 3.4, 1.4)) * Math.max(0.12, box(-15, 0, 1.7, 2.4, 1.2)) * Math.max(0, box(EXIT.x, 12.6, 1.1, 3.6, 1.1));
    return snowDepth(x, z) + bank * (0.55 + 0.45 * wave(x, z)) * calm + 0.05 * Math.sin(x * 1.7 + z * 1.2) * out + Math.max(0, Math.hypot(x, z) - 20) * 0.035 * (1 + 0.5 * Math.sin(x * 0.12) * Math.cos(z * 0.1));
  };
  const land3: THREE.Mesh[] = [];
  const terrain = (x0: number, z0: number, x1: number, z1: number, cell: number, far = false) => {
    const nx = Math.round((x1 - x0) / cell), nz = Math.round((z1 - z0) / cell), g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + cx, z = p.getZ(i) + cz, h = land(x, z), sd = outer(x, z), inShed = (x < -13.4 && x > -16.6 && Math.abs(z) < 2.35) || inHouse(x, z) < -0.1 || (Math.abs(x - 8.7) < 2.3 && z < -12.75 && z > -19.55);
      p.setY(i, far && Math.abs(x + 1) < 19 && z > -21.5 && z < 18 || inShed ? -0.6 : Math.max(-0.6, h - Math.max(0, sd - 0.06) * 9));
    }
    g.computeVertexNormals(); const o = add(g, snowMat, cx, 0, cz, scene, false); o.renderOrder = 3; land3.push(o);
  };
  terrain(-20.4, -22, 18.4, 18.5, 0.15); terrain(-95, -95, 95, 95, 1.2, true);

  // 老木籬：沿著院子外緣斷斷續續地立著
  const fence = (pts: [number, number][]) => pts.forEach(([x, z], i) => {
    const y = land(x, z), lean = (rnd(i + x) - 0.5) * 0.12, p = add(meterBox(0.11, 1.5, 0.11), planks, x, y + 0.25, z); p.rotation.set(lean, rnd(i + z), lean * 0.7); cap(0.14, 0.14, 0.09, x + lean * 0.4, y + 0.99, z);
    const n = pts[i + 1]; if (!n) return; const yn = land(...n), l = Math.hypot(n[0] - x, n[1] - z), a = Math.atan2(n[0] - x, n[1] - z);
    for (const h of [0.38, 0.78]) { if (rnd(i * 3 + h + x) < 0.1) continue; const r = new THREE.Group(); r.position.set((x + n[0]) / 2, (y + yn) / 2 + h + (rnd(i + h) - 0.5) * 0.05, (z + n[1]) / 2); r.rotation.set(0, a, 0); scene.add(r); const t = -Math.atan2(yn - y, l) + (rnd(i + h * 7) - 0.5) * 0.05, b = add(meterBox(0.05, 0.11, l + 0.12), planks, 0, 0, 0, r); b.rotation.x = t; const c = cap(0.07, l, 0.055, 0, 0.055, 0, r); c.rotation.x = t; }
  });
  /** 沿著院子邊緣的植栽：[x, z, 種類亂數]。 */
  const edge: [number, number, number][] = [];
  // 沿著院子輪廓走一圈：大門與池塘入口立幾段木籬，其他地方種灌木、冷杉與石頭
  {
    let x = 0, z = 0; while (outer(x, z) > 0) x -= 0.05; const sx = x, sz = z, pts: [number, number, number][] = [], E = 0.02; let run = 0, px = 0, pz = 0, last = 0, turn = 0;
    const bare = (x: number, z: number) => inHouse(x, z) < 0.12 || z < -12.75 || (x < -12.9 && Math.abs(z) < 2.45) || (z > 9.2 && Math.abs(x - EXIT.x) < 1.02) || (Math.abs(z - 4.7) < 0.35 && Math.abs(x) < 1.3) || (Math.abs(z + 10.2) < 0.35 && Math.abs(x - 8.7) < 1.3);
    for (let i = 0; i < 4000; i++) {
      const gx = outer(x + E, z) - outer(x - E, z), gz = outer(x, z + E) - outer(x, z - E), l = Math.hypot(gx, gz) || 1, nx = gx / l, nz = gz / l, d = outer(x, z);
      const a = Math.atan2(nx, nz); if (i) turn += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last))); last = a;
      if (i === 0 || run > 1.65 || (turn > 0.7 && run > 0.45)) { pts.push([x, z, +bare(x, z)]); run = turn = 0; }
      px = x; pz = z; x += -nz * 0.05 - nx * d * 0.6; z += nx * 0.05 - nz * d * 0.6; run += Math.hypot(x - px, z - pz); if (i > 100 && Math.hypot(x - sx, z - sz) < 0.06) break;
    }
    const post = (x: number, z: number) => (z > 8 && Math.abs(x - EXIT.x) < 2.7) || (z > 3.6 && z < 5.3 && Math.abs(x) < 2.7);
    pts.forEach(([x, z, b], i) => { if (b || post(x, z)) return; const e = 0.02, gx = outer(x + e, z) - outer(x - e, z), gz = outer(x, z + e) - outer(x, z - e), l = Math.hypot(gx, gz) || 1; edge.push([x - gx / l, z - gz / l, rnd(i + 0.7)]); }); for (const q of pts) if (!post(q[0], q[1])) q[2] = 1;
    pts.push(pts[0]); let part: [number, number][] = []; for (const [x, z, b] of pts) { if (b) { if (part.length > 1) fence(part); part = []; } else part.push([x, z]); } if (part.length > 1) fence(part);
  }

  const bulbs: THREE.MeshBasicMaterial[] = [], panes: THREE.MeshPhysicalMaterial[] = []; let porch!: THREE.PointLight, porchOn = 2.5, paneOn = 1.05;
  let whole!: THREE.Mesh; const slabs: { m: THREE.Mesh; z: number; v: number; L: number; land?: () => void }[] = [];
  house(); shed(); lights();

  function windowAt(x: number, y: number, z: number, w: number, h: number, parent: THREE.Object3D = scene) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 60, 5, 64, 80, 110); gr.addColorStop(0, '#ffcf87'); gr.addColorStop(0.5, '#c97b35'); gr.addColorStop(1, '#3b1e0f'); g.fillStyle = gr; g.fillRect(0, 0, 128, 160);
    for (const s of [0, 1]) for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${70 + (i % 3) * 25},${38 + (i % 3) * 12},22,.72)`; g.fillRect(s ? 128 - i * 4.4 - 4 : i * 4.4, 0, 3.4, 160); } // 窗簾
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const pane = new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.05, roughness: 0.06, clearcoat: 1 }); panes.push(pane);
    add(new THREE.PlaneGeometry(w, h), pane, x, y, z + 0.03, parent, false);
    for (const s of [-1, 1]) { add(meterBox(0.09, h + 0.18, 0.1), trim, x + s * (w / 2 + 0.03), y, z + 0.05, parent); add(meterBox(w + 0.2, 0.09, 0.1), trim, x, y + s * (h / 2 + 0.03), z + 0.05, parent); }
    add(meterBox(0.04, h, 0.05), trim, x, y, z + 0.05, parent); add(meterBox(w, 0.04, 0.05), trim, x, y + h * 0.12, z + 0.05, parent);
    add(meterBox(w + 0.3, 0.05, 0.2), trim, x, y - h / 2 - 0.09, z + 0.09, parent); cap(w + 0.28, 0.18, 0.09, x, y - h / 2 - 0.065, z + 0.1, parent);
  }

  /** 灌木、枯樹與石頭。edge 的點都在界線外一公尺。 */
  function plantEdge() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    const bush = [0, 1, 2].map(i => branches({ seed: 11 + i * 97, stems: 7, height: 0.85, thick: 0.013, depth: 2, spread: 0.75, berries: i !== 1, snow: 0.75 })), tree = [0, 1].map(i => branches({ seed: 5 + i * 41, stems: 1, height: 3.4 + i * 0.7, thick: 0.085, depth: 4, spread: 0.12, berries: false, snow: 0.5 }));
    const B: THREE.Matrix4[][] = [[], [], []], T: THREE.Matrix4[][] = [[], []];
    edge.forEach(([x, z, k], i) => {
      const near = (d: number): [number, number] => { const e = 0.05, gx = outer(x + e, z) - outer(x - e, z), gz = outer(x, z + e) - outer(x, z - e), l = Math.hypot(gx, gz) || 1; return [x + (gx / l) * d, z + (gz / l) * d]; }; // 往院子的方向靠近
      const [bx, bz] = near(0.35 + rnd(i) * 0.2);
      if (Math.abs(bx + 15) < 1.9 && Math.abs(bz) < 2.6) return;
      if (yard(bx, bz) > -0.4 || (Math.abs(x) < 2.6 && z > 3.4 && z < 7.4) || (Math.abs(x - 8.7) < 2.5 && z < -9 && z > -12.6)) return; // 通道兩側不種，免得擋路
      if (k < 0.62) { B[i % 3].push(M.compose(new THREE.Vector3(bx, land(bx, bz) - 0.02, bz), Q.setFromAxisAngle(Y, k * 40), new THREE.Vector3().setScalar(0.85 + rnd(i + 3) * 0.55)).clone()); if (k < 0.2) firs.push([x, z, 1.5 + rnd(i + 8) * 1.1]); }
      else if (k < 0.82) firs.push([x, z, 1.7 + rnd(i + 4) * 1.3]);
      else { const q = rocks[i % rocks.length], o = add(q.geo, q.mat, bx, land(bx, bz) + 0.08, bz); o.scale.setScalar(0.38 + rnd(i + 6) * 0.22); o.rotation.y = i; }
      if (i % 6 === 2 && !(z < -9)) { const [tx, tz] = near(-1.5 - rnd(i + 2) * 1.6); if (yard(tx, tz) < -1.6) T[T[0].length > T[1].length ? 1 : 0].push(M.compose(new THREE.Vector3(tx, land(tx, tz) - 0.1, tz), Q.setFromAxisAngle(Y, i), new THREE.Vector3().setScalar(0.85 + rnd(i) * 0.4)).clone()); }
    });
    for (const [geos, lists] of [[bush, B], [tree, T]] as const) geos.forEach((g, i) => { const l = lists[i]; if (!l.length) return; const im = new THREE.InstancedMesh(g, mat, l.length); l.forEach((m, k) => im.setMatrixAt(k, m)); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); });
  }

  function house() {
    const F = -5.25, D = 5.6, W = 10.2, H = 3.1, R = 2.7, h = new THREE.Group(); scene.add(h);
    add(meterBox(W + 0.1, 0.75, D + 0.1), stone, 0, 0.37, F - D / 2, h); add(meterBox(W, H - 0.7, D), siding, 0, 0.7 + (H - 0.7) / 2, F - D / 2, h);
    // 山牆
    const tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, R)]);
    add(new THREE.ExtrudeGeometry(tri, { depth: W, bevelEnabled: false }).rotateY(Math.PI / 2), siding, -W / 2, H, F - D / 2, h);
    // 屋頂與厚雪
    const L = Math.hypot(D / 2, R) + 0.55, a = Math.atan2(R, D / 2);
    for (const s of [1, -1]) {
      const g = new THREE.Group(); g.position.set(0, H + R, F - D / 2); g.rotation.x = s * a; h.add(g);
      add(meterBox(W + 0.9, 0.1, L), slate, 0, 0.05, s * L / 2, g); add(meterBox(W + 0.9, 0.18, 0.06), trim, 0, 0, s * L, g);
      const slab = add(snowCap(W + 0.95, L - 0.06, 0.3, 4 + s, 0.05), snowMat, 0, 0.1, s * (L / 2 - 0.02), g);
      if (s > 0) { whole = slab; for (let i = 0; i < ROOF.n; i++) { const q = add(snowCap(ROOF.w - 0.05, L - 0.06, 0.34, i * 3 + 1, 0), snowMat, ROOF.x(i), 0.1, L / 2 - 0.02, g); q.visible = false; slabs.push({ m: q, z: q.position.z, v: 0, L }); } }
    }
    // 屋簷冰柱
    const eave = new THREE.Vector3(0, H + R - Math.sin(a) * L - 0.05, F - D / 2 + Math.cos(a) * L), n = 74;
    const ice = new THREE.InstancedMesh(new THREE.ConeGeometry(0.022, 1, 7).rotateX(Math.PI).translate(0, -0.5, 0), new THREE.MeshPhysicalMaterial({ color: 0xdfeaf2, roughness: 0.08, transparent: true, opacity: 0.62, envMapIntensity: 1.6 }), n), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const l = 0.07 + rnd(i) ** 3 * 0.42; ice.setMatrixAt(i, M.makeScale(0.6 + rnd(i + 9), l, 0.6 + rnd(i + 9)).setPosition(-W / 2 - 0.35 + rnd(i + 50) * (W + 0.7), eave.y, eave.z + (rnd(i + 70) - 0.5) * 0.04)); }
    h.add(ice);
    // 煙囪
    add(meterBox(0.8, 2.1, 0.8), stone, -3, H + R - 0.2, F - D / 2 - 0.9, h); cap(0.86, 0.86, 0.16, -3, H + R + 0.85, F - D / 2 - 0.9, h);
    // 門、門廊
    for (let i = 0; i < 5; i++) add(meterBox(0.196, 2.05, 0.06), dark, -0.4 + i * 0.2, 1.42, F + 0.03, h);
    for (const y of [0.75, 1.45, 2.15]) add(meterBox(0.96, 0.14, 0.04), dark, 0, y, F + 0.075, h);
    for (const s of [-1, 1]) add(meterBox(0.13, 2.25, 0.12), trim, s * 0.57, 1.5, F + 0.04, h);
    add(meterBox(1.32, 0.15, 0.14), trim, 0, 2.62, F + 0.04, h);
    add(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshStandardMaterial({ color: 0xa98544, metalness: 0.9, roughness: 0.35 }), 0.38, 1.4, F + 0.12, h);
    add(meterBox(1.9, 0.38, 0.55), stone, 0, 0.19, F + 0.32, h); cap(1.9, 0.5, 0.07, 0, 0.37, F + 0.34, h);
    for (const x of [-3.5, -1.8, 1.9, 3.6]) windowAt(x, 1.85, F, 0.95, 1.2, h);
    const lamp = A.spawn('industrial_wall_lamp', 0.5); lamp.position.set(0.95, 2.05, F); h.add(lamp);
    lamp.traverse(o => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; m.emissive.set(0xffb060); m.emissiveIntensity = 0.35; } });
    const broom = A.spawn('wooden_broom', 0); broom.position.set(-0.95, 0.5, F + 0.32); broom.rotation.set(-0.14, 0.3, 0.05); h.add(broom);
    // 水管
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.045, 0.045, H, 12), iron, s * (W / 2 - 0.2), H / 2, F + 0.08, h);
  }

  /** 溫馨的部分：屋簷與門口的暖色燈串、門上的冬青花圈、煙囪的炊煙。 */
  function lights() {
    const cols = [0xffb45e, 0xffa040, 0xffc47c], geo = new THREE.SphereGeometry(0.028, 8, 6), spots: THREE.Vector3[] = [];
    const run = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) => { const wire: THREE.Vector3[] = []; for (let i = 0; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * sag; wire.push(p); if (i % 2) spots.push(p.clone().setY(p.y - 0.05)); } add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wire), n * 2, 0.005, 4), iron, 0, 0, 0, scene, false); };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (let i = 0; i < 6; i++) run(V(-5.4 + i * 1.8, 2.72, -4.62), V(-3.6 + i * 1.8, 2.72, -4.62), 0.16, 12);
    run(V(5.4, 2.72, -4.62), V(5.3, 2.5, 2.95), 0.32, 40); run(V(-5.4, 2.72, -4.62), V(-5.4, 2.5, -0.4), 0.22, 24);
    cols.forEach((c, k) => {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3.2) }), l = spots.filter((_, i) => i % 3 === k), im = new THREE.InstancedMesh(geo, m, l.length), M = new THREE.Matrix4();
      l.forEach((p, i) => im.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z))); scene.add(im); bulbs.push(m);
    });
    porch = new THREE.PointLight(0xffa850, 2.5, 9, 1.7); porch.position.set(0.3, 2.35, -3.9); scene.add(porch);
    const w = new THREE.Group(); w.position.set(0, 1.95, -5.12); scene.add(w); const leaf = new THREE.InstancedMesh(new THREE.ConeGeometry(0.017, 0.11, 5), snowify(new THREE.MeshStandardMaterial({ color: 0x2c4a2c, roughness: 0.8 }), 0.5, 0), 260), o = new THREE.Object3D();
    for (let i = 0; i < 260; i++) { const a = rnd(i) * 6.283, r = 0.2 + (rnd(i + 300) - 0.5) * 0.07; o.position.set(Math.cos(a) * r, Math.sin(a) * r, rnd(i + 600) * 0.07); o.rotation.set((rnd(i + 4) - 0.5) * 1.6, 0, a + (rnd(i + 900) - 0.5) * 1.8); o.updateMatrix(); leaf.setMatrixAt(i, o.matrix); }
    leaf.castShadow = true; w.add(leaf); const berry = new THREE.MeshStandardMaterial({ color: 0x9c1512, roughness: 0.3 });
    for (let i = 0; i < 16; i++) { const a = i * 0.41 + rnd(i) * 0.3, r = 0.18 + rnd(i + 2) * 0.05; add(new THREE.SphereGeometry(0.016, 10, 8), berry, Math.cos(a) * r, Math.sin(a) * r, 0.08, w); }
    for (const s of [-1, 1]) { const b = add(meterBox(0.05, 0.2, 0.012), berry, s * 0.045, -0.27, 0.085, w); b.rotation.z = s * 0.3; const k = add(new THREE.SphereGeometry(0.055, 14, 10), berry, s * 0.055, -0.17, 0.085, w); k.scale.set(1, 0.6, 0.4); k.rotation.z = s * 0.4; }
  }

  function shed() {
    const g = new THREE.Group(); g.position.set(-14.95, 0, 0); scene.add(g);
    add(meterBox(0.1, 2.7, 4.9), planks, -1.2, 1.35, 0, g); for (const s of [-1, 1]) add(meterBox(2.5, 2.5, 0.1), planks, 0, 1.25, s * 2.42, g);
    for (const s of [-1, 0, 1]) add(meterBox(0.16, 2.4, 0.16), dark, 1.22, 1.2, s * 2.3, g);
    const r = new THREE.Group(); r.position.set(0, 2.65, 0); r.rotation.z = -0.13; g.add(r);
    add(meterBox(3.1, 0.09, 5.5), planks, 0, 0, 0, r); add(snowCap(3.1, 5.5, 0.32, 2, 0.05), snowMat, 0, 0.05, 0, r);
    add(meterBox(2.6, 0.1, 4.9), dark, 0, 0.05, 0, g);
    // 柴堆：樹皮與年輪
    const ring = document.createElement('canvas'); ring.width = ring.height = 128; const q = ring.getContext('2d')!; q.fillStyle = '#b48a5c'; q.fillRect(0, 0, 128, 128);
    for (let i = 60; i > 2; i -= 3 + rnd(i) * 3) { q.strokeStyle = `rgba(92,58,30,${0.25 + rnd(i + 2) * 0.4})`; q.lineWidth = 1 + rnd(i + 5); q.beginPath(); q.ellipse(66, 62, i, i * (0.92 + rnd(i) * 0.1), 0, 0, 7); q.stroke(); }
    for (let i = 0; i < 5; i++) { q.strokeStyle = 'rgba(60,34,18,.6)'; q.beginPath(); q.moveTo(66, 62); q.lineTo(66 + Math.cos(i * 1.3) * 55, 62 + Math.sin(i * 1.3) * 55); q.stroke(); }
    const rt = new THREE.CanvasTexture(ring); rt.colorSpace = THREE.SRGBColorSpace; const end = new THREE.MeshStandardMaterial({ map: rt, roughness: 0.9 });
    const bark = A.pbr('pine_bark', 1, { normal: 1.5 }); for (const t of [bark.map, bark.normalMap, bark.roughnessMap]) t!.repeat.set(1, 0.8);
    const log = new THREE.CylinderGeometry(0.13, 0.13, 1, 14, 1), pile = new THREE.InstancedMesh(log, [bark, end, end], 130), o = new THREE.Object3D(); let k = 0;
    for (let row = 0; row < 7; row++) for (let i = 0; i < 17 - (row % 2) && k < 130; i++) {
      const s = 0.82 + rnd(k) * 0.3; o.position.set(0.62 + rnd(k + 3) * 0.12, 0.23 + row * 0.225, -2.1 + (i + (row % 2) * 0.5) * 0.255); o.rotation.set(0, rnd(k) * 6, Math.PI / 2 + (rnd(k + 8) - 0.5) * 0.05, 'ZYX'); o.scale.set(s, 0.95, s); o.updateMatrix(); pile.setMatrixAt(k++, o.matrix);
    }
    pile.count = k; pile.castShadow = pile.receiveShadow = true; g.add(pile);
    const lad = A.spawn('wooden_ladder', 0.8); lad.position.set(-13.2, 0.05, 3.62); lad.rotation.y = 1.4; scene.add(lad);
  }

  A.models.rock_moss_set_01.updateMatrixWorld(true);
  const rocks = (A.models.rock_moss_set_01.children.filter(c => (c as THREE.Mesh).isMesh) as THREE.Mesh[]).map(c => { const geo = float(c.geometry, c.matrixWorld); geo.center(); return { geo, mat: snowify((c.material as THREE.MeshStandardMaterial).clone(), 1) }; });
  const lampAt: THREE.Vector3[] = [], firs: [number, number, number][] = [];
  // 區內物件
  for (const p of PROPS) {
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = p.ry; scene.add(g);
    let o: THREE.Object3D;
    if (p.model === 'post') {
      add(new THREE.CylinderGeometry(0.035, 0.05, 2.5, 12), iron, 0, 1.25, 0, g); add(new THREE.CylinderGeometry(0.09, 0.12, 0.28, 12), iron, 0, 0.14, 0, g); const l = A.spawn('street_lamp_02', 0.9); l.position.set(0, 2.2, 0); g.add(l);
      lampAt.push(new THREE.Vector3(p.x + Math.sin(p.ry) * 0.62, 3.2, p.z + Math.cos(p.ry) * 0.62)); continue;
    }
    if (p.model.startsWith('rock')) { const r = add(rocks[+p.model[4]].geo, rocks[+p.model[4]].mat, 0, 0.16, 0, g); r.scale.setScalar(0.42); continue; }
    if (p.model === 'steps') continue;
    if (p.model === 'fir') { firs.push([p.x, p.z, 1.9]); continue; }
    if (p.model === 'wooden_barrels') { o = A.spawn('wooden_barrels_01', 1, n => n.includes('barrel01')); o.position.set(-1.47, 0, 1.56); add(roundCap(0.31, 0.15, p.z), snowMat, 0, 0.9, 0, g); }
    else if (p.model === 'old_military_crate') { o = A.spawn('old_military_crate', 0.9, n => /_a$/.test(n)); o.position.x = 0.5; }
    else o = A.spawn(p.model as 'covered_car', 1);
    o.scale.setScalar(p.scale ?? 1); g.add(o);
    if (p.model === 'wooden_picnic_table') { cap(0.62, 2.1, 0.17, 0, 0.55, 0, g); for (const s of [-1, 1]) cap(0.24, 2.1, 0.07, s * 0.68, 0.32, 0, g); }
    if (p.model === 'painted_wooden_bench') cap(1.02, 0.34, 0.14, 0, 0.44, 0.03, g);
    if (p.model === 'covered_car') { cap(1.05, 1.5, 0.17, 0.04, 1.36, 0.25, g); const b = cap(1.25, 1.0, 0.15, 0.04, 0.9, -1.55, g); b.rotation.x = -0.14; }
    if (p.model === 'wooden_crate_01') cap(0.72, 0.4, 0.13, 0, 0.33, 0, g);
    if (p.model === 'wooden_bucket_02') add(roundCap(0.25, 0.09), snowMat, 0, 0.24, 0, g);
    if (p.model === 'tree_stump_01') { const ax = A.spawn('wooden_axe', 0); ax.position.set(0.02, 0.56, 0.05); ax.rotation.set(Math.PI - 0.55, 0.5, 0); ax.scale.setScalar(1.1); g.add(ax); }
  }
  // 垃圾桶：每桶旁邊掛一盞暖燈，遠遠就認得出來
  const warm = [0, 1].map(() => { const l = new THREE.PointLight(0xffa850, 7, 7, 1.8); scene.add(l); return l; }), glow = new THREE.PointLight(0xffbd7a, 5, 7, 1.9); scene.add(glow);
  for (const [id, f] of BINS.entries()) {
    const g = new THREE.Group(); g.position.set(f.x, 0, f.z); g.rotation.y = [2.6, 0.4, 2.2, 1, 0][id]; g.scale.setScalar(1.25); scene.add(g);
    const c = A.spawn('metal_trash_can', 0.8, n => !n.includes('rust')); c.position.x = -0.5; g.add(c);
    const heap = add(roundCap(0.25, 0.13, id), snowMat, 0, 0.72, 0, g); heap.rotation.y = 0.6;
    const q = new THREE.Group(); q.position.set(0.05, 0, -0.42); g.add(q); add(meterBox(0.08, 1.75, 0.08), dark, 0, 0.87, 0, q); add(meterBox(0.06, 0.06, 0.34), dark, 0, 1.66, 0.13, q); cap(0.1, 0.1, 0.06, 0, 1.74, 0, q);
    const l = new THREE.Group(); l.position.set(0, 1.44, 0.24); q.add(l); // 提燈
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.55, 0.5) }), 0, 0, 0, l, false);
    add(new THREE.CylinderGeometry(0.02, 0.066, 0.05, 16), iron, 0, 0.09, 0, l); add(new THREE.CylinderGeometry(0.06, 0.066, 0.03, 16), iron, 0, -0.08, 0, l); add(new THREE.TorusGeometry(0.03, 0.005, 6, 16), iron, 0, 0.135, 0, l);
    for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.005, 0.005, 0.15, 6), iron, Math.cos(i * 1.571) * 0.055, 0, Math.sin(i * 1.571) * 0.055, l);
  }

  // 任務燈：一開始是熄的，完成那一塊才會亮
  const lamps = TASKS.map(({ lamp: [x, z], id }) => {
    const g = new THREE.Group(); g.position.set(x, yard(x, z) < 0 ? Math.max(0, land(x, z) - 0.4) : 0, z); g.rotation.y = id * 1.7; scene.add(g); const m = new THREE.MeshBasicMaterial({ color: 0x15110d });
    const hook = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 1.25, 0], [0.02, 1.42, 0], [0.12, 1.5, 0], [0.22, 1.43, 0], [0.23, 1.36, 0]].map(([a, b, c]) => new THREE.Vector3(a, b, c)));
    add(new THREE.TubeGeometry(hook, 28, 0.012, 7), iron, 0, 0, 0, g); add(new THREE.CylinderGeometry(0.04, 0.04, 0.11, 14), m, 0.23, 1.22, 0, g, false);
    add(new THREE.ConeGeometry(0.075, 0.06, 14), iron, 0.23, 1.31, 0, g); add(new THREE.CylinderGeometry(0.055, 0.06, 0.025, 14), iron, 0.23, 1.15, 0, g); for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 5), iron, 0.23 + Math.cos(i * 1.571) * 0.05, 1.22, Math.sin(i * 1.571) * 0.05, g);
    return { m, on: 0, target: 0, at: new THREE.Vector3(x, 1.5, z) };
  });
  // 溫室的花：雪搬開才開
  let bloom = 0, blooming = false; const beds: { im: THREE.InstancedMesh; at: { x: number; z: number; r: number; h: number }[] }[] = [];
  {
    const tint = (g: THREE.BufferGeometry, c: number) => { const q = g.toNonIndexed(), n = q.attributes.position.count, k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
    const petal = new THREE.SphereGeometry(0.03, 10, 6).scale(1, 0.18, 0.55).translate(0.034, 0, 0), blade = new THREE.SphereGeometry(0.06, 8, 5).scale(1, 0.08, 0.3).translate(0.055, 0, 0), M = new THREE.Matrix4(), E = new THREE.Euler(), H = 0.34;
    const put = (g: THREE.BufferGeometry, y: number, ry: number, rz: number, k = 1) => g.clone().applyMatrix4(M.makeRotationFromEuler(E.set(0, ry, rz, 'YXZ')).scale(new THREE.Vector3(k, k, k)).setPosition(0, y, 0));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    for (const [c, col] of [0xc2262e, 0xf1e9e4, 0xd9698a].entries()) {
      const parts = [tint(new THREE.CylinderGeometry(0.005, 0.007, H, 6).translate(0, H / 2, 0), 0x3f6b35), tint(new THREE.SphereGeometry(0.013, 8, 6).translate(0, H + 0.012, 0), 0xe0b23a)];
      for (let k = 0; k < 6; k++) parts.push(tint(put(blade, H * (0.1 + k * 0.12), k * 2.4, 0.5), 0x3f6b35)); for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) parts.push(tint(put(petal, H + r * 0.008, k * 1.047 + r * 0.52, 0.25 + r * 0.5, 1.4 - r * 0.4), col));
      const at = Array.from({ length: 30 }, (_, i) => ({ x: 8.7 + (i % 2 ? 1 : -1) * (1.68 + rnd(i + c * 50) * 0.3), z: -13.7 - rnd(i + c * 31 + 7) * 5.5, r: rnd(i + c) * 6, h: 0.75 + rnd(i + c * 9) * 0.6 })).filter(p => !PROPS.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 0.6));
      const im = new THREE.InstancedMesh(mergeGeometries(parts), mat, at.length); im.visible = false; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); beds.push({ im, at });
    }
  }

  // 排水孔
  const drains = ZONES.filter(q => q.drain).map(({ drain }) => { const d = drain!;
    const g = new THREE.Group(); g.position.set(d.x, 0.012, d.z); scene.add(g); const mat = new THREE.MeshStandardMaterial({ color: 0x5a3f30, metalness: 0.5, roughness: 0.75 });
    add(new THREE.PlaneGeometry(0.62, 0.42).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050505 }), 0, 0.001, 0, g, false);
    for (const s of [-1, 1]) { add(meterBox(0.7, 0.03, 0.05), mat, 0, 0.012, s * 0.22, g); add(meterBox(0.05, 0.03, 0.49), mat, s * 0.33, 0.012, 0, g); }
    for (let i = 0; i < 7; i++) { const b = add(meterBox(0.035, 0.022, 0.42), mat, -0.24 + i * 0.08, 0.012, 0, g); if (i === 2 || i === 5) b.rotation.y = 0.3; }
    return { g, mat };
  });

  // 池塘：深色的水，上面蓋著一塊塊可以敲碎的冰
  const water = add(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b1a20, roughness: 0.08, metalness: 0.1 }), POND.x, 0.012, POND.z, scene, false); water.scale.set(POND.rx + 0.25, 1, POND.rz + 0.25);
  const iceTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; g.fillStyle = '#b9cdd6'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${i % 3 ? '235,245,250' : '110,140,155'},${0.03 + rnd(i) * 0.05})`; g.beginPath(); g.arc(rnd(i + 1) * 512, rnd(i + 2) * 512, 4 + rnd(i + 3) * 38, 0, 7); g.fill(); }
    for (let i = 0; i < 26; i++) { let x = rnd(i + 11) * 512, y = rnd(i + 12) * 512, a = rnd(i + 13) * 6.3; g.strokeStyle = `rgba(245,252,255,${0.25 + rnd(i) * 0.4})`; g.lineWidth = 0.6 + rnd(i + 5) * 1.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { a += (rnd(i * 9 + k) - 0.5) * 0.9; x += Math.cos(a) * 24; y += Math.sin(a) * 24; g.lineTo(x, y); } g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
  const crackMat = [0, 1].map(k => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.strokeStyle = 'rgba(255,255,255,.95)';
    for (let i = 0; i < 9 + k * 8; i++) { let a = i * 2.4, x = 128, y = 128; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 6 + k * 3; q++) { a += (rnd(i * 7 + q) - 0.5) * 1.1; x += Math.cos(a) * 15; y += Math.sin(a) * 15; g.lineTo(x, y); } g.stroke(); }
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); });
  const plates = ICE.map((c, i) => {
    let poly = Array.from({ length: 48 }, (_, k) => new THREE.Vector2(POND.x + Math.cos(k * Math.PI / 24) * POND.rx, POND.z + Math.sin(k * Math.PI / 24) * POND.rz));
    ICE.forEach((o, j) => { // 以中垂線裁切，得到互相嵌合的冰塊
      if (j === i) return; const n = new THREE.Vector2(o.x - c.x, o.z - c.z), d = n.length() / 2 - 0.012; n.normalize(); const side = (p: THREE.Vector2) => (p.x - c.x) * n.x + (p.y - c.z) * n.y - d;
      poly = poly.flatMap((p, k) => { const q = poly[(k + 1) % poly.length], a = side(p), b = side(q), out = a <= 0 ? [p] : []; if ((a <= 0) !== (b <= 0)) out.push(p.clone().lerp(q, a / (a - b))); return out; });
    });
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(p.x - c.x, -(p.y - c.z)))), { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2), uv = g.attributes.uv, p = g.attributes.position;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (p.getX(k) + c.x) * 0.3, (p.getZ(k) + c.z) * 0.3);
    const m = add(g, new THREE.MeshPhysicalMaterial({ map: iceTex, color: new THREE.Color(0.8, 0.88, 0.93).multiplyScalar(0.9 + rnd(i) * 0.14), roughness: 0.16, clearcoat: 0.6, clearcoatRoughness: 0.1 }), c.x, 0.015, c.z, scene, false);
    const cr = add(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), crackMat[0], 0, 0.053, 0, m, false); cr.receiveShadow = false; cr.visible = false; return { m, cr };
  });
  for (let k = 0; k < 13; k++) { const a = k * 0.483 + 0.3; if (Math.sin(a) < -0.75) continue; const q = rocks[k % rocks.length], o = add(q.geo, q.mat, -0.6 + Math.cos(a) * 5.15, 0.55, 10.4 + Math.sin(a) * 4.5); o.scale.setScalar(0.26 + rnd(k) * 0.2); o.rotation.y = k * 2; }
  plantEdge();
  // 院子邊緣半埋的岩石
  for (let k = 0, n = 0; k < 400 && n < 13; k++) { const x = -14 + rnd(k + 0.3) * 27, z = -10 + rnd(k + 77) * 20, d = yard(x, z); if (d > -0.25 || d < -1.1 || (Math.abs(x) < 6 && z < -3) || (Math.abs(x) < 1.8 && z > 0) || (x < -13 && Math.abs(z) < 3) || (z < -9 && Math.abs(x - 8.7) < 2)) continue; const q = rocks[n++ % rocks.length], o = add(q.geo, q.mat, x, land(x, z) + 0.05, z); o.scale.setScalar(0.2 + rnd(k + 5) * 0.28); o.rotation.y = k; }
  // 溫室（先看得到）
  const gl = new THREE.MeshPhysicalMaterial({ color: 0xc7d8d0, roughness: 0.25, transparent: true, opacity: 0.34, side: THREE.DoubleSide, envMapIntensity: 1.3 }), gh = new THREE.Group(); gh.position.set(8.7, 0, -16.2); scene.add(gh);
  for (const s of [-1, 1]) { add(meterBox(0.02, 2.1, 6.6), gl, s * 2.2, 1.45, 0, gh, false); const r = add(meterBox(2.75, 0.02, 6.6), gl, s * 1.1, 3.18, 0, gh, false); r.rotation.z = -s * 0.63; if (s < 0) add(meterBox(4.4, 2.1, 0.02), gl, 0, 1.45, -3.3, gh, false); else for (const q of [-1, 1]) add(meterBox(1.3, 2.1, 0.02), gl, q * 1.55, 1.45, 3.3, gh, false); const c = add(snowCap(2.6, 6.6, 0.16, s), snowMat, s * 1.1, 3.22, 0, gh); c.rotation.z = -s * 0.63; }
  for (const s of [-1, 1]) add(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-2.2, 2.5), new THREE.Vector2(2.2, 2.5), new THREE.Vector2(0, 4)])), gl, 0, 0, s * 3.3, gh, false);
  for (const s of [-1, 1]) { add(meterBox(0.22, 0.5, 6.8), stone, s * 2.25, 0.25, 0, gh); add(meterBox(1.35, 0.5, 0.22), stone, s * 1.58, 0.25, 3.35, gh); add(meterBox(0.08, 2.5, 0.1), iron, s * 0.9, 1.25, 3.32, gh); }
  add(meterBox(4.5, 0.5, 0.22), stone, 0, 0.25, -3.35, gh); add(meterBox(1.88, 0.08, 0.1), iron, 0, 2.5, 3.32, gh);
  { const l = new THREE.Group(); l.position.set(0, 2.55, -0.4); gh.add(l); add(new THREE.CylinderGeometry(0.006, 0.006, 1, 6), iron, 0, 0.6, 0, l); add(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.6) }), 0, 0.05, 0, l, false); add(new THREE.CylinderGeometry(0.03, 0.17, 0.12, 20, 1, true), iron, 0, 0.13, 0, l); lampAt.push(new THREE.Vector3(8.7, 2.3, -16.6)); }
  for (const x of [-2.2, -1.1, 1.1, 2.2]) for (const s of [-1, 1]) add(meterBox(0.05, 2.1, 0.05), iron, x, 1.45, s * 3.3, gh); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) add(meterBox(0.05, 2.1, 0.05), iron, s * 2.2, 1.45, -3.3 + i * 1.1, gh);

  // 木門
  const gate = (x: number, z: number) => ({ angle: 0, target: 0, wings: [-1, 1].map(s => {
    const w = new THREE.Group(); w.position.set(x + s * 0.84, 0, z); scene.add(w);
    for (let i = 0; i < 6; i++) add(meterBox(0.125, 1.15 + Math.sin((i + 0.5) / 6 * Math.PI) * 0.06, 0.035), planks, -s * (0.07 + i * 0.137), 0.64, 0, w);
    for (const y of [0.3, 0.95]) add(meterBox(0.82, 0.1, 0.04), dark, -s * 0.41, y, 0.04, w); const b = add(meterBox(1, 0.09, 0.035), dark, -s * 0.41, 0.63, 0.04, w); b.rotation.z = s * 0.67; return w;
  }) });
  for (const [x, z] of [[-1.02, 4.7], [1.02, 4.7], [7.68, -10.2], [9.72, -10.2], [EXIT.x - 1.02, EXIT.z], [EXIT.x + 1.02, EXIT.z]]) { const h = land(x, z); add(meterBox(0.2, 1.7, 0.2), dark, x, 0.85, z); cap(0.22, 0.22, 0.13, x, 1.7, z); void h; }
  const gates: Record<number, ReturnType<typeof gate>> = { 0: gate(0, 4.7), 1: gate(8.7, -10.2), 5: gate(EXIT.x, EXIT.z) };

  // 遺物
  const paper = new THREE.MeshStandardMaterial({ color: 0xcdb98a, roughness: 0.95 }), plate = new THREE.MeshStandardMaterial({ color: 0xa9b1b5, metalness: 0.6, roughness: 0.45 }), wax = new THREE.MeshStandardMaterial({ color: 0x7e2620, roughness: 0.4 });
  const relics = ZONES.map(({ relic: r, id }) => {
    const g = new THREE.Group(); g.position.set(r.x, 0.025, r.z); g.rotation.y = 0.5 + id; scene.add(g);
    if (id === 0) { add(meterBox(0.24, 0.008, 0.16), paper, 0, 0, 0, g); add(new THREE.CylinderGeometry(0.018, 0.02, 0.008, 18), wax, 0, 0.007, 0, g); }
    if (id === 1) { add(meterBox(0.38, 0.01, 0.16), plate, 0, 0, 0, g); for (let i = 0; i < 6; i++) add(meterBox(0.03, 0.006, 0.075), iron, -0.13 + i * 0.052, 0.007, 0, g); }
    if (id === 2) { add(meterBox(0.2, 0.05, 0.28), paper, 0, 0.02, 0, g); add(meterBox(0.202, 0.052, 0.05), wax, 0, 0.02, -0.115, g); }
    if (id === 3) { const gg = A.spawn('garden_gloves_01', 0); gg.scale.setScalar(1); g.add(gg); }
    if (id === 4) for (let i = 0; i < 6; i++) { const p = add(meterBox(0.21, 0.004, 0.29), paper, rnd(i) * 0.03, 0.004 + i * 0.006, rnd(i + 3) * 0.03, g); p.rotation.y = (rnd(i + 7) - 0.5) * 0.3; }
    if (id === 5) { const gold = new THREE.MeshStandardMaterial({ color: 0xb58a3a, metalness: 0.95, roughness: 0.28 }); add(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 32), gold, 0, 0, 0, g); add(new THREE.CylinderGeometry(0.038, 0.038, 0.003, 32), new THREE.MeshStandardMaterial({ color: 0xf0e8d5, roughness: 0.4 }), 0, 0.008, 0, g); add(new THREE.TorusGeometry(0.014, 0.004, 8, 20).rotateX(Math.PI / 2), gold, 0, 0, -0.06, g); g.scale.setScalar(1.6); }
    return g;
  });
  relics[3].position.y = 0.03;
  // 最後一塊雪底下：和玩家一樣的手套、帽子與一碗還冒著熱氣的湯
  const last = new THREE.Group(); last.position.set(1.7, 0.02, 0.2); last.visible = false; scene.add(last);
  { const gg = A.spawn('garden_gloves_01', 0); gg.position.x = -0.3; gg.rotation.y = 0.6; last.add(gg); const clay = new THREE.MeshStandardMaterial({ color: 0x8a4a2e, roughness: 0.45 });
    add(new THREE.LatheGeometry([[0, 0], [0.05, 0], [0.085, 0.03], [0.1, 0.075], [0.094, 0.075], [0.08, 0.035], [0, 0.012]].map(([x, y]) => new THREE.Vector2(x, y)), 36), clay, 0.12, 0, 0, last); add(new THREE.CircleGeometry(0.088, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb8641e, roughness: 0.2 }), 0.12, 0.06, 0, last);
    const letter = add(meterBox(0.2, 0.004, 0.14), paper, 0.4, 0, 0.1, last); letter.rotation.y = -0.4; }

  // 冷杉：近處真實模型，遠景由實景天空接上
  A.models.fir_sapling.updateMatrixWorld(true);
  const variants = A.models.fir_sapling.children.map(v => {
    const b = new THREE.Box3().setFromObject(v), c = b.getCenter(new THREE.Vector3()), off = new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z), parts: { g: THREE.BufferGeometry; m: THREE.MeshStandardMaterial }[] = [];
    v.traverse(o => { if (o instanceof THREE.Mesh) parts.push({ g: float(o.geometry, off.clone().multiply(o.matrixWorld)), m: snowify((o.material as THREE.MeshStandardMaterial).clone(), 1, 0.0) }); });
    return { parts, h: b.max.y };
  });
  const spots: { v: number; m: THREE.Matrix4 }[] = [], O = new THREE.Object3D();
  for (const [x, z, h] of firs) { const v = spots.length % 3, k = h / variants[v].h; O.position.set(x, yard(x, z) < 0 ? land(x, z) - 0.12 : 0, z); O.rotation.set(0, x, 0); O.scale.set(k * 1.25, k, k * 1.25); O.updateMatrix(); spots.push({ v, m: O.matrix.clone() }); }
  for (let i = 0; i < 60 && spots.length < 40; i++) {
    const a = i * 2.39996, d = 0.72 + rnd(i) * 0.75, x = -1 + Math.cos(a) * 16.5 * d, z = Math.sin(a) * 13 * d; if (yard(x, z) > -0.7) continue;
    if ((Math.abs(x - 8.7) < 4 && z < -9 && z > -22) || (Math.abs(x) < 5.8 && z > 5 && z < 16) || (Math.abs(x) < 6.6 && z < 0 && z > -13) || (x < -13 && x > -18 && Math.abs(z) < 4.5)) continue;
    const v = i % 3, h = 1.3 + rnd(i + 31) * 1.9; O.position.set(x, land(x, z) - 0.08, z); O.rotation.set(0, rnd(i + 5) * 6.3, 0); const s = h / variants[v].h; O.scale.set(s * 1.25, s, s * 1.25); O.updateMatrix(); spots.push({ v, m: O.matrix.clone() });
  }
  variants.forEach(({ parts }, v) => { const list = spots.filter(s => s.v === v); for (const p of parts) { const im = new THREE.InstancedMesh(p.g, p.m, list.length); list.forEach((s, i) => im.setMatrixAt(i, s.m)); im.receiveShadow = true; scene.add(im); } });

  mergeStatic(scene, new Set<THREE.Object3D>([dome, ...land3, last, water, whole, ...slabs.map(q => q.m), ...plates.map(q => q.m), ...relics, ...beds.map(b => b.im), ...drains.map(d => d.g), ...Object.values(gates).flatMap(g => g.wings)]));
  const day = scene.environmentIntensity, noon = new THREE.Color(0xfff0dd), rise = new THREE.Color(0xffc489), white = dome.material as THREE.MeshBasicMaterial; let lit = 0;
  return {
    relics, snowMat, dawn: 0, smoke: 1,
    wake(id) { lamps[id].target = 1; if (id === 1) porchOn = 11; if (id === 8) { paneOn = 1.8; this.smoke = 2.4; } if (id === 13) { blooming = true; for (const b of beds) b.im.visible = true; } },
    showLast(on) { last.visible = on; },
    setIce(i, d) { const p = plates[i]; p.m.visible = d < 1; p.cr.visible = d > 0; p.cr.material = crackMat[d > 0.5 ? 1 : 0]; },
    crackRoof() { whole.visible = false; for (const q of slabs) if (!q.land && q.v === 0) q.m.visible = true; },
    setRoof(i, d) { const q = slabs[i]; if (q.v === 0) { q.m.position.z = q.z + d * 0.16; q.m.rotation.z = Math.sin(i * 5) * d * 0.02; } },
    dropRoof(i, gone, onLand) { const q = slabs[i]; q.v = 0.4; if (gone) q.m.visible = false; else q.land = onLand ?? (() => undefined); },
    follow(x, z) { const a = Math.round(x), b = Math.round(z); sun.position.set(a, 0, b).addScaledVector(SUN, 24); sun.target.position.set(a, 0, b); },
    openGate(zone, instant) { const g = gates[zone]; if (!g) return; g.target = 1.75; if (instant) g.angle = g.target; },
    fixDrain(zone) { drains[zone].mat.color.set(0x9aa2a8); drains[zone].mat.roughness = 0.4; drains[zone].g.children.forEach(c => { c.rotation.y = 0; }); },
    update(dt, time, eye) {
      for (const q of slabs) if (q.land) { q.v += dt * 5.5; q.m.position.z += q.v * dt; if (q.m.position.z > q.z + q.L * 0.62) { q.m.position.y -= q.v * dt * 0.9; q.m.rotation.x += dt * 1.6; q.m.scale.z = Math.max(0.35, q.m.scale.z - dt * 1.8); } if (q.m.position.z > q.z + q.L * 0.8) { q.m.visible = false; const f = q.land; q.land = undefined; f(); } }
      if (Math.abs(this.dawn - lit) > 0.001) { lit += (this.dawn - lit) * Math.min(1, dt * 0.35); sun.intensity = 1.5 + lit * 1.9; sun.color.copy(noon).lerp(rise, lit); scene.environmentIntensity = day * (1 + lit * 0.22); white.color.setRGB(SKY_MAX * (1 + lit * 0.42), SKY_MAX * (1 + lit * 0.12), SKY_MAX * (1 - lit * 0.12)); }
      dome.position.set(eye.x, 0, eye.z);
      porch.intensity += (porchOn - porch.intensity) * Math.min(1, dt * 2); for (const p of panes) p.emissiveIntensity += (paneOn - p.emissiveIntensity) * Math.min(1, dt);
      for (const l of lamps) if (l.target > l.on) { l.on = Math.min(1, l.on + dt * 1.6); l.m.color.setRGB(0.08 + 3.1 * l.on, 0.07 + 1.5 * l.on, 0.05 + 0.45 * l.on); }
      if (blooming && bloom < 1) {
        bloom = Math.min(1, bloom + dt * 0.35); const o = new THREE.Object3D();
        for (const { im, at } of beds) { at.forEach((p, i) => { const k = Math.min(1, Math.max(0, bloom * 1.8 - (i / at.length) * 0.8)), q = Math.max(0.001, k * k * (3 - 2 * k)) * p.h; o.position.set(p.x, 0, p.z); o.rotation.set(Math.sin(p.r) * 0.12, p.r, 0); o.scale.setScalar(q); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.instanceMatrix.needsUpdate = true; }
      }
      for (const g of Object.values(gates)) { g.angle += (g.target - g.angle) * Math.min(1, dt * 1.6); g.wings[0].rotation.y = -g.angle; g.wings[1].rotation.y = g.angle; }
      bulbs.forEach((m, i) => { m.color.set([0xffb45e, 0xffa040, 0xffc47c][i]).multiplyScalar(2.9 + Math.sin(time * 1.3 + i * 2.1) * 0.6); });
      // 燈光只留給最近的兩個垃圾桶和一盞路燈，省效能
      const near = [...BINS].sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z));
      warm.forEach((l, i) => { l.position.set(near[i].x, 1.75, near[i].z); l.intensity = 7 + Math.sin(time * 5 + near[i].x) * 0.35; });
      glow.position.copy([...lampAt, ...lamps.filter(l => l.on > 0.3).map(l => l.at)].reduce((a, b) => (a.distanceTo(eye) < b.distanceTo(eye) ? a : b)));
    },
  };
}
