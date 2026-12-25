import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const BASE = 'a/';
export const MODELS = ['wooden_picnic_table', 'painted_wooden_bench', 'wooden_bucket_02', 'covered_car', 'metal_trash_can', 'tool_cart', 'wooden_barrels_01', 'tree_stump_01',
  'wooden_crate_01', 'old_military_crate', 'garden_gloves_01', 'trashbag', 'wooden_ladder', 'wooden_axe', 'street_lamp_02', 'industrial_wall_lamp', 'rock_moss_set_01', 'wooden_broom', 'fir_sapling'] as const;
export type Model = typeof MODELS[number];
const TEX = ['snow_02', 'cobblestone_floor_08', 'concrete_floor_worn_001', 'withered_grass', 'park_dirt', 'stacked_stone_wall', 'weathered_plank_siding', 'weathered_brown_planks', 'roof_slates_02', 'pine_bark'] as const;
export type Tex = typeof TEX[number];
export interface Maps { diff: THREE.Texture; nor: THREE.Texture; arm: THREE.Texture }

export class Assets {
  models = {} as Record<Model, THREE.Group>;
  tex = {} as Record<Tex, Maps>;
  private snowed = new Map<string, THREE.Material>();
  sky!: THREE.Texture;
  env!: THREE.DataTexture;

  async load(onProgress: (f: number) => void) {
    const man = new THREE.LoadingManager(); man.onProgress = (_u, a, b) => onProgress(a / b);
    const T = new THREE.TextureLoader(man), G = new GLTFLoader(man);
    const tex = async (u: string, srgb = false) => {
      const t = await T.loadAsync(BASE + u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    await Promise.all([
      ...MODELS.map(async m => { this.models[m] = (await G.loadAsync(`${BASE}${m}.glb`)).scene; }),
      ...TEX.map(async n => { const [diff, nor, arm] = await Promise.all([tex(`${n}_diff.webp`, true), tex(`${n}_nor.webp`), tex(`${n}_arm.webp`)]); this.tex[n] = { diff, nor, arm }; }),
      tex('sky.webp', true).then(t => { this.sky = t; }),
      new HDRLoader(man).loadAsync(BASE + 'env.hdr').then(t => { t.mapping = THREE.EquirectangularReflectionMapping; this.env = t; }),
    ]);
  }

  /** 掃描材質。UV 以公尺為單位，size 是一張貼圖涵蓋的公尺數。 */
  pbr(n: Tex, size: number, o: { tint?: number; snow?: number; normal?: number; rough?: number } = {}): THREE.MeshStandardMaterial {
    const s = this.tex[n], c = (t: THREE.Texture) => { const q = t.clone(); q.repeat.set(1 / size, 1 / size); q.needsUpdate = true; return q; };
    const arm = c(s.arm), k = o.normal ?? 1;
    const m = new THREE.MeshStandardMaterial({ map: c(s.diff), normalMap: c(s.nor), roughnessMap: arm, aoMap: arm, roughness: o.rough ?? 1, metalness: 0, color: o.tint ?? 0xffffff, normalScale: new THREE.Vector2(k, k) });
    return o.snow ? snowify(m, o.snow) : m;
  }
  /** 取出模型並讓朝上的面積雪。 */
  spawn(m: Model, snow = 1, only?: (name: string) => boolean): THREE.Group {
    const g = this.models[m].clone(true);
    if (only) for (const c of [...g.children]) if (!only(c.name)) g.remove(c);
    g.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      if (!snow) return; const src = o.material as THREE.MeshStandardMaterial, k = src.uuid + snow;
      if (!this.snowed.has(k)) this.snowed.set(k, snowify(src.clone(), snow)); o.material = this.snowed.get(k)!;
    });
    return g;
  }
}

export const NOISE = `
float sh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float sn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return sn2(p)*.5+sn2(p*2.1+7.)*.27+sn2(p*4.7+3.)*.15+sn2(p*10.+1.)*.08;}`;

/** 朝上的面蓋上一層雪，並微微鼓起。amount 0~1。 */
export function snowify<T extends THREE.MeshStandardMaterial>(m: T, amount: number, puff = 0.018): T {
  const u = { uSnow: { value: amount }, uPuff: { value: puff } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSnow,uPuff; varying vec3 vSN; varying vec3 vWP;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 tn=objectNormal;
        #ifdef USE_INSTANCING
          tn=mat3(instanceMatrix)*tn;
        #endif
        vec3 wn=mat3(modelMatrix)*tn; vSN=wn/max(length(wn),1e-5); }`)
      .replace('#include <project_vertex>', `vec4 wpos=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wpos=instanceMatrix*wpos;
        #endif
        wpos=modelMatrix*wpos; wpos.y+=smoothstep(.55,.95,vSN.y)*uPuff*uSnow; vWP=wpos.xyz;
        vec4 mvPosition=viewMatrix*wpos; gl_Position=projectionMatrix*mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow; varying vec3 vSN; varying vec3 vWP;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float snw=smoothstep(.5,.72,vSN.y+(fbm(vWP.xz*5.+vWP.y*3.)-.5)*.75)*uSnow;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.83,.87)*(.93+fbm(vWP.xz*40.)*.12),snw);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.88,snw);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-snw;');
  };
  m.customProgramCacheKey = () => 'snowify';
  return m;
}

/** 雪地本身的材質。play 為可鏟的雪（有厚度資料）。 */
export function snowMaterial(t: Maps, play: boolean, hint?: { uRect: { value: THREE.Vector4 }; uHint: { value: number }; uTask: { value: THREE.Vector4 }; uTaskR: { value: number }; uAim: { value: THREE.Vector4 }; uAimS: { value: THREE.Vector3 } }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const u = { tD: { value: t.diff }, tN: { value: t.nor }, ...(hint ?? { uRect: { value: new THREE.Vector4() }, uHint: { value: 0 }, uTask: { value: new THREE.Vector4() }, uTaskR: { value: 0 }, uAim: { value: new THREE.Vector4() }, uAimS: { value: new THREE.Vector3() } }) };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${play ? 'attribute float aDepth,aCut;' : ''} varying float vDepth,vCut; varying vec3 vWP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvDepth=${play ? 'aDepth' : '1.'}; vCut=${play ? 'aCut' : '0.'}; vWP=(modelMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tD,tN; uniform vec4 uRect,uTask,uAim; uniform vec3 uAimS; uniform float uHint,uTaskR; varying float vDepth,vCut; varying vec3 vWP; vec3 snowN;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${play ? 'if(vDepth<.002||vDepth+(sn2(vWP.xz*26.)*.6+sn2(vWP.xz*61.)*.4-.5)*.045<.006) discard;' : ''}
        vec3 gN=cross(dFdx(vWP),dFdy(vWP)); gN/=max(length(gN),1e-12); float steep=1.-smoothstep(.45,.85,abs(gN.y));
        vec2 side=vec2(vWP.x+vWP.z,vWP.y);
        float lum=mix(texture2D(tD,vWP.xz*.45).g,texture2D(tD,side*1.3).g,steep);
        float fine=texture2D(tD,mix(vWP.xz*2.3,side*3.1,step(.5,steep))).g;
        vec3 alb=vec3(.83,.86,.90)*(.80+.27*lum)*(.88+.17*fine);
        alb=mix(alb,alb*vec3(.80,.90,1.02),steep*.75);
        alb*=mix(vec3(1.),vec3(.70,.80,.92)*(.93+.14*fine),smoothstep(.09,.24,vCut)); // 挖開的雪層比較暗、帶藍
        alb*=mix(vec3(.62,.64,.66),vec3(1.),smoothstep(.0,.07,vDepth)); // 薄雪透出底色
        float wet=smoothstep(-5.,-7.5,vWP.x)*step(abs(vWP.z),9.); alb*=mix(vec3(1.),vec3(.80,.85,.90),wet); // 柴房的濕雪偏灰
        diffuseColor.rgb=alb;
        if(vWP.x>uRect.x&&vWP.z>uRect.y&&vWP.x<uRect.z&&vWP.z<uRect.w) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.13,0.),uHint*.92);
        if(uAimS.z>0.){ vec2 pa=vWP.xz-uAim.xy; vec2 lp=vec2(dot(pa,uAim.zw)-uAimS.x*.5,dot(pa,vec2(-uAim.w,uAim.z))); vec2 q=abs(lp)-vec2(uAimS.x,uAimS.y)*.5+.05; // 下一鏟的位置
          float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-.05; diffuseColor.rgb*=1.-uAimS.z*(.30*(1.-smoothstep(.006,.022,abs(sd)))+.05*step(sd,0.)); }
        if(uTaskR>0.){ vec2 pa=vWP.xz-uTask.xy, ba=uTask.zw-uTask.xy; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.), q=length(pa-ba*h)-uTaskR; // 目前任務的範圍
          float ln=(1.-smoothstep(.018,.045,abs(q)))*step(.34,fract((vWP.x-vWP.z)*1.7+(vWP.x+vWP.z)*1.1)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.30,.05),ln*.85);
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.05,.985,.90),smoothstep(.1,-.1,q)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.5,wet);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 wn=inverseTransformDirection(normal,viewMatrix);
          vec2 a=texture2D(tN,vWP.xz*.45).xy*2.-1., b=texture2D(tN,mix(vWP.xz*2.3,side*2.2,step(.5,steep))).xy*2.-1.;
          vec2 e=mix(a*.55+b*.6,b*1.5,steep);
          vec3 tx=normalize(vec3(1.,0.,0.)-wn*wn.x), tz=normalize(cross(tx,wn));
          wn=normalize(wn+tx*e.x*.6+tz*-e.y*.6); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(.5,.07,0.)*uHint;
        { vec2 q=floor(vWP.xz*260.); float g=sh(q); vec3 vd=normalize(cameraPosition-vWP);
          float d=distance(cameraPosition,vWP);
          totalEmissiveRadiance+=vec3(.9)*step(.9965,g)*pow(max(0.,sin(g*9000.+dot(vd,vec3(37.,51.,43.))*2.)),24.)*smoothstep(7.,1.5,d); }`);
  };
  m.customProgramCacheKey = () => `snow${play}`;
  return m;
}

/** 方塊，UV 以公尺計。 */
export function meterBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < 24; i++) { const [a, b] = dims[i >> 2]; uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b); }
  return g;
}
/** 蓬鬆的積雪蓋：中央厚、邊緣圓滑垂下。底面在 y=0。 */
export function snowCap(w: number, d: number, h: number, seed = 0, over = 0.03): THREE.BufferGeometry {
  const nx = Math.max(5, Math.min(64, Math.round(w / 0.1))), nz = Math.max(5, Math.min(64, Math.round(d / 0.1)));
  const g = new THREE.PlaneGeometry(w + over * 2, d + over * 2, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), ex = (w / 2 + over - Math.abs(x)) / 0.16, ez = (d / 2 + over - Math.abs(z)) / 0.16;
    const e = Math.min(1, Math.max(0, Math.min(ex, ez))), r = Math.sqrt(1 - (1 - e) ** 2);
    const n = noise(x * 0.9 + seed, z * 0.9) * 0.5 + noise(x * 3.3 + seed, z * 3.3 + 5) * 0.28 + noise(x * 9 + seed, z * 9) * 0.1;
    p.setY(i, h * r * (1 + n) - (1 - r) * 0.035);
  }
  g.computeVertexNormals(); return g;
}
/** 圓形容器口上的積雪。 */
export function roundCap(r: number, h: number, seed = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2, 2, 14, 14).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getZ(i), x = u * Math.sqrt(1 - v * v / 2) * r, z = v * Math.sqrt(1 - u * u / 2) * r, e = Math.min(1, Math.max(0, 1 - Math.hypot(x, z) / r) * 2.2); p.setXYZ(i, x, h * Math.sqrt(1 - (1 - e) ** 2) * (1 + noise(x * 4 + seed, z * 4) * 0.5), z); }
  g.computeVertexNormals(); return g;
}
const rand = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
/** 平滑雜訊，約 -0.5~0.5。 */
function noise(x: number, z: number) { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), a = rand(i, j), b = rand(i + 1, j), c = rand(i, j + 1), d = rand(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v - 0.5; }
export function float(geo: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setIndex(geo.index);
  for (const k of ['position', 'normal', 'uv']) {
    const a = geo.attributes[k], f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  const N = g.attributes.normal as THREE.BufferAttribute; if (N) for (let i = 0; i < N.count; i++) if (Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) < 0.01) N.setXYZ(i, 0, 1, 0); // 簡化模型時偶爾會留下長度為零的法線
  return g.applyMatrix4(m);
}

/** 院子的地面：草地、泥土、水泥車道與石板路，邊界以雜訊互相滲透。 */
export function groundMaterial(A: Assets): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.93 }), T = A.tex, u: Record<string, { value: THREE.Texture }> = {};
  (['withered_grass', 'park_dirt', 'concrete_floor_worn_001', 'cobblestone_floor_08'] as const).forEach((n, i) => { u[`d${i}`] = { value: T[n].diff }; u[`n${i}`] = { value: T[n].nor }; });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D d0,d1,d2,d3,n0,n1,n2,n3; varying vec3 vWP; vec2 gT;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 p=vWP.xz; float a=fbm(p*.7)-.5, b=fbm(p*3.1+9.)-.5, big=fbm(p*.23+4.);
          vec3 c=texture2D(d0,p/2.4).rgb*vec3(.60,.62,.46)*(.75+big*.6); vec2 n=texture2D(n0,p/2.4).xy;
          float k=smoothstep(-.7,.7,-6.-p.x+a*4.+b*1.5); k=max(k,smoothstep(.55,.72,fbm(p*.5+20.)+b*.3)*.8);
          c=mix(c,texture2D(d1,p/2.2).rgb*vec3(.50,.43,.37),k); n=mix(n,texture2D(n1,p/2.2).xy,k);
          float lane=8.5+.5*sin(p.y*.3+.4); k=smoothstep(-.18,.3,2.35-abs(p.x-lane)+a*1.3+b*.8);
          c=mix(c,texture2D(d2,p/3.).rgb*.55*(.8+big*.4),k); n=mix(n,texture2D(n2,p/3.).xy,k);
          float e=max(abs(p.x-.3*sin(p.y*.7))-.82,p.y>5.4?9.:0.), f=max(abs(p.y-1.5-.45*sin(p.x*.5))-.72,max(-6.9-p.x,p.x-6.7));
          k=smoothstep(.10,-.10,min(e,f)+a*.5+b*.5); c=mix(c,texture2D(d3,p/1.9).rgb*.60,k); n=mix(n,texture2D(n3,p/1.9).xy,k);
          diffuseColor.rgb=c; gT=n*2.-1.; }`)
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(normalize(vec3(gT.x*1.2,1.,-gT.y*1.2)),0.)).xyz);');
  };
  m.customProgramCacheKey = () => 'ground'; return m;
}

interface Batch { m: THREE.Material; g: THREE.BufferGeometry[]; cast: boolean; recv: boolean }
/** 把不會動的物件依材質合併，大幅減少繪製次數。keep 內的物件維持原樣。 */
export function mergeStatic(scene: THREE.Scene, keep: Set<THREE.Object3D>) {
  scene.updateMatrixWorld(true); const by = new Map<string, Batch>(), gone: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (keep.has(o) || !o.visible) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !Array.isArray(o.material) && !o.children.length && !o.material.transparent) {
      const k = `${o.material.uuid}${o.castShadow}${o.receiveShadow}`, e: Batch = by.get(k) ?? { m: o.material, g: [], cast: o.castShadow, recv: o.receiveShadow };
      let geo = o.geometry as THREE.BufferGeometry; if (!geo.attributes.uv) { geo = geo.clone(); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2)); }
      const f = float(geo, o.matrixWorld); if (!f.index) f.setIndex(Array.from({ length: f.attributes.position.count }, (_, i) => i));
      e.g.push(f); by.set(k, e); gone.push(o);
    }
    for (const c of o.children) visit(c);
  };
  [...scene.children].forEach(visit); for (const o of gone) o.removeFromParent();
  for (const e of by.values()) { const o = new THREE.Mesh(mergeGeometries(e.g), e.m); o.castShadow = e.cast; o.receiveShadow = e.recv; scene.add(o); }
}
