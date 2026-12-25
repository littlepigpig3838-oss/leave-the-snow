import * as THREE from 'three';
import type { SnowField } from './snow.ts';
import { clod, type Particles } from './particles.ts';
import type { Sound } from './audio.ts';
import type { Assets } from './assets.ts';
import { meterBox } from './assets.ts';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { curl, rightHand, sleeve } from './hands.ts';
import { tuning } from './tuning.ts';
import { CYCLE } from './cycle.ts';
import { WET, type ToolName } from './economy.ts';

export type { ToolName };
type Phase = 'idle' | 'reach' | 'push' | 'lift' | 'toss' | 'back';
const NEXT: Record<Phase, Phase> = { idle: 'idle', reach: 'push', push: 'lift', lift: 'toss', toss: 'back', back: 'idle' };
export interface Hooks {
  stats(name: ToolName): { width: number; bite: number; speed: number };
  owned(name: ToolName): boolean;
  /** 開始一鏟前詢問；回傳 false 代表裝不下。 */
  ready(): boolean;
  /** 目前能鏟哪一區，-1 為不限。 */
  zone(): number;
  wet(x: number, z: number): boolean;
  collect(litres: number, x: number, z: number): void;
  /** 破冰斧落下的瞬間；回傳是否敲到東西。 */
  strike(): boolean;
  blower(): { rate: number; width: number };
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** 姿勢：b 為鏟頭（或雙手）位置，g 為握把端，roll 為翻轉。 */
interface Pose { b: THREE.Vector3; g: THREE.Vector3; roll: number }
const copy = (p: Pose): Pose => ({ b: p.b.clone(), g: p.g.clone(), roll: p.roll });

export class Tools {
  name: ToolName = 'hands';
  phase: Phase = 'idle';
  load = 0;
  strokes = 0;
  /** 正抱著綁好的雪袋。 */
  carrying = false;
  /** 身體帶動鏡頭：x 俯仰、y 高度、z 側傾、w 轉身。 */
  readonly kick = new THREE.Vector4();
  /** 彎腰程度 0~1。 */
  lean = 0;
  private frontAt = 0.46;
  private kickV = new THREE.Vector4();
  private t = 0;
  private start = V();
  private dir = V(0, 0, -1);
  private floor = 0;
  private done = 0;
  private from: Pose = { b: V(), g: V(), roll: 0 };
  private cur: Pose = { b: V(0, 1, 3), g: V(0, 1, 4), roll: 0 };
  private queued = false;
  private wet = false;
  private hooks: Hooks;
  private shovel = new THREE.Group();
  private blade!: THREE.Group;
  private shaftMat: THREE.MeshStandardMaterial;
  private steelMat: THREE.MeshStandardMaterial;
  private lump: THREE.Mesh;
  private grips: THREE.Group[] = [];
  private open: THREE.Group[] = [];
  private axe: THREE.Group;
  private machine = new THREE.Group();
  private auger!: THREE.Group;
  private housing!: THREE.Group;
  private pickT = -1;
  private struck = false;
  private motorT = 0;
  running = false;
  private bag: THREE.Group;
  private field: SnowField; private fx: Particles; private sound: Sound; private cam: THREE.PerspectiveCamera;

  constructor(scene: THREE.Scene, A: Assets, field: SnowField, fx: Particles, sound: Sound, cam: THREE.PerspectiveCamera, hooks: Hooks) {
    this.field = field; this.fx = fx; this.sound = sound; this.cam = cam; this.hooks = hooks;
    this.shaftMat = A.pbr('weathered_brown_planks', 0.6, { tint: 0xc9a27a, rough: 0.8 });
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0x8b9298, metalness: 0.85, roughness: 0.42, roughnessMap: A.tex.concrete_floor_worn_001.arm, side: THREE.DoubleSide });
    this.buildShovel();
    scene.add(this.shovel);
    this.lump = new THREE.Mesh(clod(14, 0.11), new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.9 }));
    this.lump.castShadow = this.lump.receiveShadow = true; this.lump.visible = false; scene.add(this.lump);
    const { geo, mat } = rightHand(A.models.garden_gloves_01);
    const m = (mat as THREE.MeshStandardMaterial).clone(); m.side = THREE.DoubleSide;
    const hand = (amount: number, mirror: boolean) => {
      const h = new THREE.Group(), g = curl(geo, amount, 0.018, mirror), o = new THREE.Mesh(g, m), s = sleeve(); o.castShadow = true;
      s.name = 'sleeve'; h.userData.wrist = g.userData.wrist; h.scale.setScalar(0.95); h.add(o); scene.add(h, s); h.userData.sleeve = s; return h;
    };
    this.grips = [hand(1, true), hand(1, false)];
    this.open = [hand(0.24, true), hand(0.24, false)];
    this.axe = A.spawn('wooden_axe', 0); this.axe.scale.setScalar(1.25); scene.add(this.axe);
    this.buildBlower(A); scene.add(this.machine);
    this.bag = A.spawn('trashbag', 0); this.bag.scale.setScalar(0.8); scene.add(this.bag);
  }

  private buildShovel() {
    // 原點在鏟頭與木柄接合處，+Z 指向握把
    const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const s = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, -0.06), V(0, 0.012, 0.25), V(0, 0.004, 0.7), V(0, 0, 1.08)]), 30, 0.0165, 14); add(s, this.shaftMat, this.shovel);
    const D = new THREE.CatmullRomCurve3([V(0, 0, 1.06), V(-0.05, 0, 1.1), V(-0.058, 0, 1.17), V(0, 0, 1.185), V(0.058, 0, 1.17), V(0.05, 0, 1.1)], true, 'catmullrom', 0.4); add(new THREE.TubeGeometry(D, 48, 0.0125, 10, true), this.shaftMat, this.shovel);
    this.blade = new THREE.Group(); this.blade.rotation.x = 0.5; this.blade.position.set(0, -0.058, -0.03); this.shovel.add(this.blade);
    const g = new THREE.PlaneGeometry(1, 0.42, 40, 26).rotateX(-Math.PI / 2).translate(0, 0, -0.19), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), back = Math.max(0, (z + 0.12) / 0.14), side = Math.max(0, (Math.abs(x) - 0.4) / 0.1);
      const rib = 0.006 * Math.max(0, Math.cos(x * Math.PI * 2 * 3.5)) ** 6 * Math.min(1, Math.max(0, (-z - 0.05) * 8));
      p.setY(i, back ** 2 * 0.075 + side ** 2 * 0.035 * Math.min(1, (z + 0.42) * 5) + rib);
    }
    g.computeVertexNormals(); add(g, this.steelMat, this.blade).name = 'pan';
    const lip = add(meterBox(1, 0.006, 0.022), this.steelMat, this.blade, 0, 0, -0.392); lip.name = 'pan';
    const soc = add(new THREE.CylinderGeometry(0.021, 0.027, 0.2, 14).rotateX(Math.PI / 2), this.steelMat, this.shovel, 0, 0, 0.06); soc.castShadow = false;
    for (const z of [0.04, 0.11]) add(new THREE.SphereGeometry(0.006, 8, 6), this.steelMat, this.shovel, 0, 0.026, z);
  }

  /** 手推式吹雪機：螺旋、集雪斗、引擎、噴雪筒與把手。原點在輪軸正下方，-Z 為前方。 */
  private buildBlower(A: Assets) {
    const red = new THREE.MeshStandardMaterial({ color: 0x9e1f16, metalness: 0.35, roughness: 0.42, roughnessMap: A.tex.concrete_floor_worn_001.arm, side: THREE.DoubleSide }), black = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.4, roughness: 0.6 }), rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }), steel = this.steelMat;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const M = this.machine, h = this.housing = new THREE.Group(); h.position.set(0, 0, -0.42); M.add(h);
    add(new THREE.CylinderGeometry(0.235, 0.235, 1, 32, 1, true, Math.PI * 0.92, Math.PI * 1.12).rotateZ(Math.PI / 2), red, h, 0, 0.25, 0); // 半圓形集雪斗，朝前開口
    for (const s of [-1, 1]) { add(meterBox(0.012, 0.44, 0.42), red, h, s * 0.5, 0.24, -0.02); add(meterBox(0.03, 0.02, 0.36), steel, h, s * 0.49, 0.015, 0); }
    add(meterBox(1, 0.02, 0.05), steel, h, 0, 0.022, -0.12);
    const a = this.auger = new THREE.Group(); a.position.set(0, 0.24, -0.03); h.add(a); add(new THREE.CylinderGeometry(0.022, 0.022, 0.98, 12).rotateZ(Math.PI / 2), steel, a);
    for (const s of [-1, 1]) { const pts = Array.from({ length: 60 }, (_, i) => { const t = i / 59; return V(s * (0.04 + t * 0.43), Math.cos(t * 13 * s) * 0.16, Math.sin(t * 13 * s) * 0.16); }); add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.016, 6), steel, a); }
    const box = (w: number, hh: number, d: number, rr: number) => new RoundedBoxGeometry(w, hh, d, 4, rr);
    add(box(0.32, 0.26, 0.36, 0.05), red, M, 0, 0.31, -0.12); add(box(0.3, 0.17, 0.3, 0.045), black, M, 0, 0.5, 0.02); add(box(0.27, 0.07, 0.2, 0.03), red, M, 0.01, 0.625, -0.02); // 引擎與油箱
    for (let i = 0; i < 6; i++) add(meterBox(0.012, 0.11, 0.15), steel, M, 0.155 + i * 0.016, 0.5, 0.04); // 散熱片
    add(new THREE.CylinderGeometry(0.085, 0.095, 0.045, 32), black, M, -0.02, 0.605, 0.11); add(new THREE.TorusGeometry(0.06, 0.006, 8, 28).rotateX(Math.PI / 2), steel, M, -0.02, 0.63, 0.11); add(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 18), steel, M, 0.07, 0.67, -0.03);
    for (let i = 0; i < 7; i++) add(meterBox(0.1, 0.004, 0.006), steel, M, -0.02, 0.629, 0.07 + i * 0.014); add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12).rotateZ(Math.PI / 2), steel, M, 0.22, 0.58, -0.02);
    for (const s of [-1, 1]) { add(new THREE.TorusGeometry(0.15, 0.055, 14, 32).rotateY(Math.PI / 2), rubber, M, s * 0.25, 0.2, 0.05); add(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 20).rotateZ(Math.PI / 2), steel, M, s * 0.25, 0.2, 0.05); }
    add(new THREE.CylinderGeometry(0.07, 0.085, 0.4, 20, 1, true), red, M, -0.02, 0.66, -0.26); const flap = add(meterBox(0.15, 0.012, 0.2), red, M, -0.08, 0.9, -0.29); flap.rotation.z = 0.7; add(meterBox(0.012, 0.14, 0.16), red, M, 0.045, 0.88, -0.27);
    for (const s of [-1, 1]) { add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.15, 0.42, 0.12), V(s * 0.2, 0.66, 0.42), V(s * 0.24, 0.88, 0.66), V(s * 0.25, 0.93, 0.88)]), 24, 0.014, 10), black, M); add(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 14).rotateX(Math.PI / 2), rubber, M, s * 0.25, 0.93, 0.84); }
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.44, 10).rotateZ(Math.PI / 2), black, M, 0, 0.83, 0.6); add(box(0.13, 0.07, 0.035, 0.012), black, M, 0, 0.85, 0.6); for (const x of [-0.03, 0.03]) { const l = add(new THREE.CylinderGeometry(0.004, 0.004, 0.09, 8), steel, M, x, 0.91, 0.59); l.rotation.x = -0.4; add(new THREE.SphereGeometry(0.012, 12, 8), red, M, x, 0.952, 0.573); }
  }

  /** 跟著視線的位置。低頭很深時，手仍留在身體前方，不會翻到畫面下緣。 */
  private local(x: number, y: number, z: number) { const p = Math.max(-0.72, this.cam.rotation.x); return V(x, y, z).applyAxisAngle(V(1, 0, 0), p).applyAxisAngle(UP, this.cam.rotation.y).add(this.cam.position); }
  /** 以身體（只含左右轉向）為準的位置。 */
  private body(x: number, y: number, z: number) { return V(x, y, z).applyAxisAngle(UP, this.cam.rotation.y).add(this.cam.position); }
  private get spec() {
    const s = { ...CYCLE[this.name], ...this.hooks.stats(this.name) };
    return { ...s, full: s.width * s.stroke * s.bite * 1000 };
  }
  private get loadRatio() { return Math.min(1, this.load / this.spec.full); }
  private get rate() { return this.spec.speed * (this.wet ? WET.speed : 1); }
  get slowsPlayer() { return this.phase === 'reach' || this.phase === 'push'; }
  get busy() { return this.phase !== 'idle' || this.pickT >= 0; }
  /** 升級後外觀跟著變：木柄越來越新、鏟面越來越亮。 */
  restyle(speed: number, bite: number) {
    this.shaftMat.color.set(0xa98a6c).lerp(new THREE.Color(0xe0a866), speed / 4); this.steelMat.color.set(0x7d8286).lerp(new THREE.Color(0xcfd6da), bite / 4); this.steelMat.roughness = 0.5 - bite * 0.05;
  }
  select(n: ToolName) { if (!this.hooks.owned(n)) return; if (this.busy) this.next = n; else { this.name = n; this.next = undefined; } }
  private next?: ToolName;
  press() { this.queued = true; }
  private begin() { this.queued = false; return !this.carrying && this.hooks.ready(); }
  private push(x: number, y: number, z: number, w: number) { const k = tuning.kick; this.kickV.x += x * k; this.kickV.y += y * k; this.kickV.z += z * k; this.kickV.w += w * k; }

  /** 下一鏟會落在哪裡（給雪地上的標示用）；沒有雪可鏟時回傳 undefined。 */
  target(): { x: number; z: number; dx: number; dz: number; l: number; w: number } | undefined {
    if (this.name !== 'hands' && this.name !== 'shovel') return; const s = this.spec;
    if (this.phase === 'idle' || this.phase === 'back') { this.spot(); if (this.field.depthAt(this.look.x + this.face.x * s.stroke / 2, this.look.z + this.face.z * s.stroke / 2) < 0.02) return; return { x: this.look.x, z: this.look.z, dx: this.face.x, dz: this.face.z, l: s.stroke, w: s.width }; }
    return;
  }
  private look = V();
  private face = V();
  /** 視線落點；那裡已經沒雪，就換成附近還有雪的位置，按住不放也會一直有進度。 */
  private spot() {
    const d = this.cam.getWorldDirection(V()), eye = this.cam.position, s = this.spec, yaw = this.cam.rotation.y; let dist = s.range;
    for (let r = 0.3; r < 4; r += 0.05) { const x = eye.x + d.x * r, z = eye.z + d.z * r; if (eye.y + d.y * r <= this.field.depthAt(x, z)) { dist = Math.hypot(x - eye.x, z - eye.z); break; } }
    dist = Math.min(s.range, Math.max(0.7, dist)); let best = -1, at = dist, turn = 0;
    for (const a of [0, 0.2, -0.2, 0.4, -0.4]) for (const o of [0, -0.25, 0.25, -0.5, 0.45]) {
      const q = Math.min(s.range + 0.3, Math.max(0.7, dist + o)), y = yaw + a, sx = -Math.sin(y), sz = -Math.cos(y); let snow = 0;
      for (const k of [-0.4, 0, 0.4]) snow += Math.min(0.12, this.field.depthAt(eye.x + sx * (q + k * s.stroke), eye.z + sz * (q + k * s.stroke)));
      const v = (snow > 0.1 ? 1 : 0) - Math.abs(a) * 0.8 - Math.abs(o) * 0.5; if (v > best) { best = v; at = q; turn = a; }
    }
    this.face.set(-Math.sin(yaw + turn), 0, -Math.cos(yaw + turn)); this.look.copy(eye).addScaledVector(this.face, at - s.stroke * 0.5);
  }
  private aim() {
    const s = this.spec; this.spot(); this.dir.copy(this.face); this.start.copy(this.look);
    this.floor = this.field.planFloor(this.start.x, this.start.z, this.dir.x, this.dir.z, s.stroke, s.width, s.bite);
    this.start.y = this.floor;
    this.done = 0; this.load = 0; this.wet = this.hooks.wet(this.start.x, this.start.z);
  }

  private enter(p: Phase) {
    this.phase = p; this.from = copy(this.cur);
    const s = this.spec, sh = this.name === 'shovel' ? 1 : 0.6;
    if (p === 'reach') { this.aim(); this.push(-0.16 * sh, -0.25 * sh, 0, 0); }
    if (p === 'push') {
      const thick = this.field.depthAt(this.start.x + this.dir.x * 0.2, this.start.z + this.dir.z * 0.2) - this.floor;
      if (thick > 0.03) this.sound.dig(Math.min(1, thick / 0.25), s.push / this.rate);
      if (this.floor === 0 && this.name === 'shovel') this.sound.scrape(s.push / this.rate);
      this.push(-0.12 * sh, -0.35 * sh, 0, 0);
    }
    if (p === 'lift') this.push(0.2 * sh * (0.4 + this.loadRatio), 0.45 * sh, -0.05 * sh, 0);
    if (p === 'toss') { if (this.load > 0.3) this.sound.toss(this.loadRatio); this.push(0, 0.1, 0.22 * sh, 0.42 * sh); }
    if (p === 'back' && this.load > 0.3) {
      const r = this.loadRatio, v = V(-2.1, 1.5, -0.7).applyAxisAngle(UP, this.cam.rotation.y), at = this.lump.position.clone();
      this.fx.spray(at, v, Math.ceil((10 + 34 * r) * tuning.chunks), 1.5, 0.05, s.width * 0.8);
      for (let i = 0; i < 3; i++) this.fx.puff(at, v.clone().multiplyScalar(0.35 + i * 0.15), 0.25 + i * 0.1);
      setTimeout(() => this.sound.land(r), 300);
      this.hooks.collect(this.load, this.start.x + this.dir.x * s.stroke * 0.5, this.start.z + this.dir.z * s.stroke * 0.5); this.strokes++; this.load = 0;
    }
  }

  update(dt: number, held: boolean, bob: number, sway: number) {
    const s = this.spec; this.cam.updateMatrixWorld(); this.running = false; if (this.next && !this.busy) this.select(this.next); if (this.next) held = false; // 揮完這一下就換工具
    if (this.name === 'pick') this.swing(dt, held);
    else if (this.name === 'blower') this.blow(dt, held);
    else if (!this.busy && (held || this.queued) && this.begin()) { this.t = 0; this.enter('reach'); }
    if (this.phase !== 'idle') {
      const heavy = this.phase === 'lift' || this.phase === 'toss' ? 1 + this.loadRatio * 0.3 : 1;
      this.t += (dt * this.rate) / heavy;
      for (;;) {
        if (this.phase === 'push') this.cut(Math.min(1, this.t / s.push));
        const cur = this.phase as Exclude<Phase, 'idle'>, len = s[cur], next = NEXT[cur];
        if (this.t < len) break;
        this.t -= len; this.pose(1, bob, sway, dt); this.enter(next);
        if (next === 'idle') { if ((held || this.queued) && this.begin()) this.enter('reach'); else break; }
      }
    }
    this.pose(this.phase === 'idle' ? 0 : Math.min(1, this.t / s[this.phase]), bob, sway, dt);
    this.draw(bob);
    this.lean += ((this.phase === 'push' || this.phase === 'reach' ? 1 : this.phase === 'lift' ? 0.45 : 0) - this.lean) * (1 - Math.exp(-7 * dt));
    // 彈簧：身體前傾、起身、轉身都有慣性
    for (const a of ['x', 'y', 'z', 'w'] as const) { this.kickV[a] += (-95 * this.kick[a] - 15 * this.kickV[a]) * dt; this.kick[a] += this.kickV[a] * dt; }
  }

  private swing(dt: number, held: boolean) {
    if (this.pickT < 0 && (held || this.queued) && !this.carrying) { this.pickT = 0; this.struck = false; this.push(0.12, 0.12, 0, 0); }
    this.queued = false; if (this.pickT < 0) return;
    this.pickT += dt; const c = CYCLE.pick;
    if (!this.struck && this.pickT >= c.reach + c.push) { this.struck = true; const hit = this.hooks.strike(); this.push(hit ? -0.5 : -0.2, hit ? -0.35 : -0.1, 0.1, 0); }
    if (this.pickT >= c.reach + c.push + c.lift + c.back) this.pickT = -1;
  }
  private blow(dt: number, held: boolean) {
    this.queued = false; if (!held || this.carrying) return;
    this.running = true; const { rate, width } = this.hooks.blower(), f = V(0, 0, -1).applyAxisAngle(UP, this.cam.rotation.y), at = this.cam.position.clone().addScaledVector(f, 1.35), len = 0.62;
    const floor = this.field.planFloor(at.x, at.z, f.x, f.z, len, width, rate * dt / (len * width * 1000)), v = this.field.carve({ x: at.x, z: at.z, dx: f.x, dz: f.z, to: len, width, floor }), load = Math.min(1, v / (rate * dt));
    if (v > 0) this.hooks.collect(v, at.x + f.x * 0.3, at.z + f.z * 0.3);
    if (load > 0.05) { // 噴雪筒往左上方噴出雪柱
      const p = this.machine.localToWorld(V(-0.1, 0.95, -0.28)), d = V(-3.4, 3.6, -0.8).applyAxisAngle(UP, this.cam.rotation.y);
      this.fx.spray(p, d, Math.ceil(5 * load * tuning.chunks), 0.9, 0.035, 0.08); if (Math.random() < 0.35) this.fx.puff(p.addScaledVector(d, 0.12), d.multiplyScalar(0.5), 0.35);
    }
    if ((this.motorT -= dt) <= 0) { this.motorT = 0.12; this.sound.motor(load); }
    this.kick.y += (Math.random() - 0.5) * 0.0025 * tuning.kick; this.auger.rotation.x -= dt * 14;
  }

  private cut(k: number) {
    const s = this.spec, to = s.stroke * smooth(k) ** 0.85;
    if (to - this.done < 0.004) return;
    const v = this.field.carve({ x: this.start.x, z: this.start.z, dx: this.dir.x, dz: this.dir.z, to, width: s.width, floor: this.floor, zone: this.hooks.zone() });
    this.load += v;
    if (v > 0.2) {
      const at = this.start.clone().addScaledVector(this.dir, to); at.y = this.field.depthAt(at.x + this.dir.x * 0.1, at.z + this.dir.z * 0.1) + 0.02;
      this.fx.spray(at, V(this.dir.x * 0.6, 0.85, this.dir.z * 0.6), Math.ceil(Math.min(7, v * 0.6) * tuning.chunks), 1.1, 0.026, s.width);
      if (Math.random() < 0.4) this.fx.puff(at, V(this.dir.x * 0.4, 0.25, this.dir.z * 0.4), 0.16);
    }
    this.done = to;
  }

  private pose(t: number, bob: number, sway: number, dt: number) {
    const s = this.spec, sh = this.name === 'shovel', e = smooth(t), c = this.cur;
    const go = (b: THREE.Vector3, g: THREE.Vector3, roll: number, k = e, arc = 0) => { c.b.lerpVectors(this.from.b, b, k); c.b.y += Math.sin(k * Math.PI) * arc; c.g.lerpVectors(this.from.g, g, k); c.roll = this.from.roll + (roll - this.from.roll) * k; };
    const along = (d: number, up: number) => this.start.clone().addScaledVector(this.dir, d).add(V(0, up, 0));
    const restB = sh ? this.local(0.02 + sway * 0.4, -0.5 + bob, -1.02) : this.local(sway * 0.4, -0.37 + bob, -0.52), restG = sh ? this.local(0.44 + sway * 0.2, -0.3 + bob * 0.6, -0.14) : restB;
    switch (this.phase) {
      case 'idle': { const k = 1 - Math.exp(-13 * dt); c.b.lerp(restB, k); c.g.lerp(restG, k); c.roll *= 1 - k; break; }
      case 'reach': if (sh) go(along(-0.42, 0.215), this.body(0.27, -0.55, -0.06), 0, e, 0.05); else go(along(-0.05, 0.13), c.g, 0, e, 0.05); break;
      case 'push': { const d = this.done;
        // 前手把鏟面壓平往前送，後手跟著往前推
        if (sh) { c.b.copy(along(d - 0.42, 0.215 - e * 0.02)); c.g.copy(this.body(0.27 - e * 0.05, -0.55 - e * 0.13, -0.06 - e * 0.22)); } else c.b.copy(along(d - 0.05, 0.13 - e * 0.03)); c.roll = 0; break; }
      // 先壓低握把把雪撬起來，再靠腿把整鏟抬高
      case 'lift': if (sh) go(this.body(-0.04, -0.98 + e * 0.2, -1.05), this.body(0.3, -0.84 + e * 0.22, -0.12), -0.06, e, 0.02); else go(this.body(0, -0.56, -0.56), c.g, 0, e); break;
      case 'toss': if (sh) go(this.body(-0.78, -0.5, -0.95), this.body(0.16, -0.62, -0.2), 1.15, t * t * (2.2 - 1.2 * t), 0.06); else go(this.body(-0.46, -0.42, -0.56), c.g, 0.9, t * t); break;
      case 'back': go(restB, restG, 0, e, -0.05); break;
    }
    if (!sh) c.g.copy(c.b).add(V(0, 0.2, 0.3)); void s;
  }

  /** 把手放到握點：axis 是手握住的軸，肘部決定手腕朝哪邊。 */
  private place(h: THREE.Group, at: THREE.Vector3, axis: THREE.Vector3, elbow: THREE.Vector3) {
    const z = at.clone().sub(elbow); z.addScaledVector(axis, -z.dot(axis)).normalize();
    let x = axis.clone(), y = z.clone().cross(x); if (y.y < 0) { x = x.negate(); y = z.clone().cross(x); }
    h.position.copy(at); h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); this.arm(h, elbow);
  }
  private arm(h: THREE.Group, elbow: THREE.Vector3) {
    h.updateMatrixWorld(); const s = h.userData.sleeve as THREE.Mesh, w = h.localToWorld((h.userData.wrist as THREE.Vector3).clone().multiplyScalar(0.86));
    s.position.copy(w); s.lookAt(elbow); s.scale.set(1, 1, Math.max(0.2, w.distanceTo(elbow)));
  }

  private draw(bob: number) {
    const pk = this.name === 'pick' && !this.carrying, bl = this.name === 'blower' && !this.carrying, sh = this.name === 'shovel' && !this.carrying, r = this.loadRatio, c = this.cur, low = Math.max(0, -this.cam.rotation.x - 0.6), eR = this.body(0.4, -0.72 - low * 0.1, 0.12 + low * 0.75), eL = this.body(-0.36, -0.74 - low * 0.1, 0.08 + low * 0.75);
    this.shovel.visible = sh; this.bag.visible = this.carrying;
    this.grips.forEach(h => { h.visible = h.userData.sleeve.visible = sh || pk || bl; }); this.axe.visible = pk; this.machine.visible = bl; this.open.forEach(h => { h.visible = h.userData.sleeve.visible = !sh && !pk && !bl; });
    this.lump.visible = this.load > 0.3;
    if (pk) {
      const c0 = CYCLE.pick, t = this.pickT, rest = [V(0.28, -0.47, -0.5), V(-0.3, 0.8, -0.42)], up = [V(0.3, -0.22, -0.68), V(-0.12, 0.85, 0.4)], hit = [V(0.07, -0.36, -0.62), V(-0.05, -0.02, -1)];
      const mix = (a: THREE.Vector3[], b: THREE.Vector3[], k: number) => a.map((v, i) => v.clone().lerp(b[i], k));
      const [g, d] = t < 0 ? rest : t < c0.reach ? mix(rest, up, smooth(t / c0.reach)) : t < c0.reach + c0.push ? mix(up, hit, ((t - c0.reach) / c0.push) ** 2) : mix(hit, rest, smooth(Math.max(0, Math.min(1, (t - c0.reach - c0.push - c0.lift) / c0.back))));
      g.y += bob; const y = d.normalize().transformDirection(this.cam.matrixWorld), z = V(0, -1, -0.35).transformDirection(this.cam.matrixWorld); z.addScaledVector(y, -z.dot(y)).normalize(); const x = y.clone().cross(z);
      this.axe.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); this.axe.position.copy(this.cam.localToWorld(g)).addScaledVector(y, 0.27);
      const at = (q: number) => this.axe.position.clone().addScaledVector(y, q); const L = this.cam.localToWorld(V(-0.12, -0.78, -0.32)), Q = this.cam.localToWorld(V(0.52, -0.74, -0.12)); this.place(this.grips[0], at(0.02), y, L); this.place(this.grips[1], at(-0.18), y, Q);
    } else if (bl) {
      const f = V(0, 0, -1).applyAxisAngle(UP, this.cam.rotation.y), M = this.machine, p = this.cam.position.clone().addScaledVector(f, 1.12), y = this.field.depthAt(p.x, p.z) * 0.75;
      this.housing.scale.x = this.hooks.blower().width; M.position.set(p.x, M.position.y + (y - M.position.y) * 0.12 + (this.running ? (Math.random() - 0.5) * 0.004 : 0), p.z); M.rotation.y = this.cam.rotation.y; M.updateMatrixWorld();
      this.grips.forEach((h, i) => this.place(h, M.localToWorld(V(i ? 0.25 : -0.25, 0.945, 0.84)), f, i ? eR : eL));
    } else if (sh) {
      const w = this.spec.width; this.blade.children.forEach(o => { if (o.name === 'pan') o.scale.x = w; });
      this.shovel.position.copy(c.b); this.shovel.lookAt(c.g); this.shovel.rotateZ(c.roll); this.shovel.updateMatrixWorld();
      const front = this.phase === 'push' || this.phase === 'reach' ? 0.6 : 0.46;
      this.frontAt += (front - this.frontAt) * 0.2; const ax = c.g.clone().sub(c.b).normalize(), at = (z: number) => this.shovel.localToWorld(V(0, 0.006, z));
      this.place(this.grips[0], at(this.frontAt), ax, eL); this.place(this.grips[1], at(1.0), ax, eR);
      const slide = Math.max(0, c.roll - 0.5) * 0.18;
      this.lump.position.copy(this.blade.localToWorld(V(-slide, 0.02 + r * 0.03, -0.19))); this.blade.getWorldQuaternion(this.lump.quaternion);
      this.lump.scale.set(w * (0.28 + r * 0.17), 0.02 + r * 0.085, 0.09 + r * 0.1);
    } else {
      const right = V(1, 0, 0).applyAxisAngle(UP, this.cam.rotation.y), f = V(0, 0, -1).applyAxisAngle(UP, this.cam.rotation.y);
      const hold = this.carrying ? 0.19 : this.phase === 'push' ? 0.12 - 0.045 * Math.min(1, this.t / CYCLE.hands.push) : this.load > 0.3 ? 0.075 : 0.16;
      const base = this.carrying ? this.local(0, -0.54 + bob, -0.74) : c.b;
      this.open.forEach((h, i) => {
        const side = i ? 1 : -1, p = base.clone().addScaledVector(right, side * hold);
        // 掌心朝內上方，兩手合成一個碗
        const z = f.clone().addScaledVector(right, -side * 0.35).add(V(0, this.phase === 'push' || this.phase === 'reach' ? -0.45 : 0.12, 0)).normalize();
        const n = V(0, 1, 0).addScaledVector(right, -side * (this.carrying ? 2.2 : 0.75)).addScaledVector(right, c.roll * 0.8); n.addScaledVector(z, -n.dot(z)).normalize(); const y = n.clone().negate(), x = y.clone().cross(z);
        h.position.copy(p).addScaledVector(n, 0.05); h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); this.arm(h, i ? eR : eL);
      });
      this.lump.position.copy(base).addScaledVector(f, 0.05).add(V(0, 0.045 + r * 0.02, 0)); this.lump.quaternion.setFromAxisAngle(UP, this.cam.rotation.y);
      this.lump.scale.set(0.055 + r * 0.045, 0.035 + r * 0.04, 0.07 + r * 0.045);
      if (this.carrying) { this.bag.position.copy(base).add(V(0, -0.2, 0)).addScaledVector(f, 0.06); this.bag.rotation.y = this.cam.rotation.y; }
    }
  }
}
