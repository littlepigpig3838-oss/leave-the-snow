import * as THREE from 'three';
import type { Maps } from './assets.ts';

interface Chunk { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; size: number; life: number }
const MAX = 500;
/** 不規則的雪團。 */
export function clod(detail: number, rough: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const f = (q: THREE.Vector3) => 1 + rough * (Math.sin(q.x * 4.1 + q.z * 2.3) * Math.cos(q.y * 3.7) + 0.5 * Math.sin(q.x * 9 - q.y * 7) * Math.sin(q.z * 8 + 1) + 0.25 * Math.sin(q.x * 21 + q.z * 17) * Math.cos(q.y * 19));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    a.set(-v.z, 0.01, v.x).normalize(); b.crossVectors(v, a); const e = 0.03, k = f(v);
    const pa = v.clone().addScaledVector(a, e).normalize(), pb = v.clone().addScaledVector(b, e).normalize();
    const o = v.clone().multiplyScalar(k), nn = pa.multiplyScalar(f(pa)).sub(o).cross(pb.multiplyScalar(f(pb)).sub(o)).normalize(); if (nn.dot(v) < 0) nn.negate();
    p.setXYZ(i, o.x, o.y, o.z); n.setXYZ(i, nn.x, nn.y, nn.z);
  }
  return g;
}

export class Particles {
  private chunks: Chunk[] = [];
  private inst: THREE.InstancedMesh;
  private snow: THREE.Points[] = [];
  private uni = { t: { value: 0 }, eye: { value: new THREE.Vector3() }, px: { value: 1 } };
  private calmU = { value: 1 };
  private puffs: { s: THREE.Sprite; v: THREE.Vector3; life: number }[] = [];
  /** 煙囪的煙有多濃。 */
  thick = 1;
  private smoke: { s: THREE.Sprite; t: number }[] = [];
  private next = 0;
  private o = new THREE.Object3D();

  constructor(scene: THREE.Scene, tex: Maps) {
    this.inst = new THREE.InstancedMesh(clod(2, 0.22), new THREE.MeshStandardMaterial({ color: 0xeef2f7, normalMap: tex.nor, roughness: 0.92 }), MAX);
    this.inst.count = 0; this.inst.frustumCulled = false; this.inst.castShadow = true; scene.add(this.inst);
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    for (let i = 0; i < 46; i++) { const a = i * 2.4, r = Math.sqrt(i / 46) * 36, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, q = g.createRadialGradient(x, y, 0, x, y, 26); q.addColorStop(0, 'rgba(255,255,255,.13)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }
    const map = new THREE.CanvasTexture(c);
    // 飄雪：遠、中、近三層，位置全在 GPU 上算，跟著玩家環繞
    for (const [n, box, size, fall] of [[9000, 34, 0.05, 1.05], [5200, 15, 0.03, 1.2], [420, 5, 0.015, 1.35]]) {
      const a = new Float32Array(n * 3), k = new Float32Array(n); for (let i = 0; i < n * 3; i++) a[i] = Math.random(); for (let i = 0; i < n; i++) k[i] = Math.random();
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(a, 3)); geo.setAttribute('k', new THREE.BufferAttribute(k, 1));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...this.uni, calm: this.calmU, box: { value: box }, size: { value: size }, fall: { value: fall } },
        vertexShader: `attribute float k; uniform float t,box,size,fall,px,calm; uniform vec3 eye; varying float vA; varying float vUp; varying float vK;
          void main(){ float gust=.55+.35*sin(t*.23)+.2*sin(t*.61+2.);
            vec3 p=position*box; p.y-=t*fall*(.6+k*.7); p.x+=t*gust*(.5+k*.4)+sin(t*(.7+k)+k*40.)*.22; p.z+=t*.18+cos(t*(.6+k)+k*70.)*.22;
            p=mod(p-eye+box*.5,box)-box*.5+eye; vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float d=-mv.z;
            float s=size*(.5+k*k*1.5)*px/max(d,.05); gl_PointSize=clamp(s,1.4,46.);
            vA=smoothstep(.15,.7,d)*smoothstep(box*.5,box*.32,d)*min(1.,s/1.4)*(.7+k*.45); vUp=normalize(p-eye).y; vK=k; if(p.y<.05||(p.y<3.9&&abs(p.x-8.7)<2.2&&abs(p.z+16.2)<3.3)||fract(k*17.3)>calm) gl_Position=vec4(2.,2.,2.,1.); }`,
        fragmentShader: `varying float vA; varying float vUp; varying float vK;
          void main(){ vec2 q=gl_PointCoord-.5; float r=length(q)*(1.+.12*sin(atan(q.y,q.x)*2.+vK*20.)); float a=smoothstep(.5,.05,r)*vA; if(a<.01) discard;
            // 雪花映著亮天空時會顯得比較暗，和現實一樣
            vec3 c=mix(vec3(.80,.83,.87),vec3(.30,.32,.35),smoothstep(.10,.42,vUp)*step(.3,vK)); gl_FragColor=vec4(c,a*.92); }` });
      const p = new THREE.Points(geo, m); p.frustumCulled = false; p.renderOrder = 5; scene.add(p); this.snow.push(p);
    }
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0, color: 0xc9d1da, rotation: i }));
      s.visible = false; scene.add(s); this.puffs.push({ s, v: new THREE.Vector3(), life: 0 });
    }
    for (let i = 0; i < 26; i++) { // 炊煙
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0, color: 0xa9a6a3, rotation: i * 1.7 })); scene.add(s); this.smoke.push({ s, t: i / 26 });
    }
  }
  setPixels(h: number, fov: number) { this.uni.px.value = h / (2 * Math.tan(fov * Math.PI / 360)); }
  /** 雪停了：飄雪逐漸變稀。 */
  calm = 1;
  setDensity(high: boolean) { this.snow[0].geometry.setDrawRange(0, high ? 9000 : 3500); this.snow[1].geometry.setDrawRange(0, high ? 5200 : 2400); }

  spray(at: THREE.Vector3, vel: THREE.Vector3, count: number, spread: number, size: number, wide = 0.22) {
    for (let i = 0; i < count && this.chunks.length < MAX; i++) {
      const j = () => (Math.random() - 0.5) * spread;
      this.chunks.push({ p: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * wide, (Math.random() - 0.5) * wide * 0.4, (Math.random() - 0.5) * wide)), v: vel.clone().add(new THREE.Vector3(j(), j() * 0.7, j())),
        r: new THREE.Vector3(j() * 6, j() * 6, j() * 6), size: size * (0.2 + Math.random() ** 3), life: 1.8 });
    }
  }
  puff(at: THREE.Vector3, vel: THREE.Vector3, scale: number) {
    const p = this.puffs[this.next++ % this.puffs.length]; p.s.position.copy(at); p.s.scale.setScalar(scale); p.s.visible = true; p.v.copy(vel); p.life = 1;
  }
  update(dt: number, eye: THREE.Vector3, depthAt: (x: number, z: number) => number) {
    this.uni.t.value += dt; this.calmU.value += (this.calm - this.calmU.value) * Math.min(1, dt * 0.5); this.uni.eye.value.copy(eye);
    this.chunks = this.chunks.filter(c => { c.life -= dt; c.v.y -= 9.8 * dt; c.v.multiplyScalar(1 - 0.5 * dt); c.p.addScaledVector(c.v, dt); return c.life > 0 && c.p.y > depthAt(c.p.x, c.p.z) - 0.02; });
    this.chunks.forEach((c, i) => { this.o.position.copy(c.p); this.o.rotation.set(c.r.x * c.life, c.r.y * c.life, c.r.z * c.life); this.o.scale.setScalar(c.size * Math.min(1, c.life * 4)); this.o.updateMatrix(); this.inst.setMatrixAt(i, this.o.matrix); });
    this.inst.count = this.chunks.length; this.inst.instanceMatrix.needsUpdate = true;
    for (const p of this.puffs) if (p.s.visible) { p.life -= dt * 1.3; p.s.position.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - 2 * dt); p.s.scale.addScalar(dt * 0.8); p.s.material.opacity = Math.max(0, p.life) * 0.4; if (p.life <= 0) p.s.visible = false; }
    const thick = this.thick;
    for (const q of this.smoke) { q.t = (q.t + dt * 0.085) % 1; const t = q.t; q.s.position.set(-3 + t * t * 5.5 + Math.sin(t * 9) * 0.15, 6.7 + t * 5.5, -8.9 + t * 1.2); q.s.scale.setScalar(0.5 + t * 3.2); q.s.material.opacity = Math.min(0.75, (Math.min(1, t * 9) * (1 - t) ** 1.6 * 0.62) * thick); }
  }
}
