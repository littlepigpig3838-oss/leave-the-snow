import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VS = 'varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}';
/** 畫場景，加上環境遮蔽與光暈，最後一次完成色調映射。 */
export class Post {
  private rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  private half = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });
  private blur = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }));
  private uni = { tD: { value: this.rt.depthTexture }, tC: { value: this.rt.texture }, tA: { value: this.half.texture }, tB: { value: null as THREE.Texture | null }, k: { value: new THREE.Vector4() }, dir: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() } };
  private aoQ: FullScreenQuad; private brightQ: FullScreenQuad; private blurQ: FullScreenQuad; private mixQ: FullScreenQuad;

  constructor() {
    const quad = (fragmentShader: string, toneMapped = false) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped }));
    const Z = 'uniform vec4 k; float Z(vec2 u){return k.z/(k.w-texture2D(tD,u).r);}'; // 由深度還原到鏡頭的距離
    this.aoQ = quad(`varying vec2 v; uniform sampler2D tD; uniform vec2 px; ${Z}
      vec3 P(vec2 u){float z=Z(u);return vec3((u*2.-1.)*k.xy*z,-z);}
      void main(){ vec3 p=P(v); if(-p.z>24.){gl_FragColor=vec4(1.);return;}
        // 取較近的鄰點算法線，避免物體邊緣出錯
        vec3 a=P(v+vec2(px.x,0.))-p,b=p-P(v-vec2(px.x,0.)),c=P(v+vec2(0.,px.y))-p,d=p-P(v-vec2(0.,px.y));
        vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
        float r0=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832, o=0., R=.5, sr=min(.22,R*.5/k.y/-p.z);
        for(int i=0;i<9;i++){ float f=(float(i)+.5)/9., th=float(i)*2.39996+r0; vec3 q=P(v+vec2(cos(th)*k.y/k.x,sin(th))*sr*f)-p;
          float l2=dot(q,q); o+=max(0.,dot(q,n)-.012+p.z*.0015)/(l2+.012)*max(0.,1.-l2/(R*R))*f; }
        gl_FragColor=vec4(vec3(mix(max(.38,1.-o*.18),1.,smoothstep(9.,24.,-p.z))),1.); }`);
    this.brightQ = quad('varying vec2 v; uniform sampler2D tC; void main(){vec3 c=texture2D(tC,v).rgb; float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(min(c,6.)*smoothstep(1.3,2.6,l),1.);}');
    this.blurQ = quad('varying vec2 v; uniform sampler2D tB; uniform vec2 dir; void main(){vec3 s=vec3(0.); float w=0.; for(int i=-6;i<=6;i++){float g=exp(-float(i*i)*.07); s+=texture2D(tB,v+dir*float(i)).rgb*g; w+=g;} gl_FragColor=vec4(s/w,1.);}');
    this.mixQ = quad(`varying vec2 v; uniform sampler2D tD,tC,tA,tB; uniform vec2 px; ${Z}
      void main(){ vec4 c=texture2D(tC,v); for(int i=1;i<4;i++) if(!(c.r+c.g+c.b<1e5)) c=texture2D(tC,v+px*vec2(0.,float(i)*2.)); if(!(c.r+c.g+c.b<1e5)) c=vec4(.4,.42,.45,1.); float z=Z(v),s=0.,w=0.;
        for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){ vec2 u=v+(vec2(i,j)+.25)*px*2.6; float q=exp(-abs(Z(u)-z)*30./max(1.,z*.3)); s+=texture2D(tA,u).r*q; w+=q; }
        float a=mix(w<.01?1.:s/w,1.,smoothstep(1.,2.5,max(c.r,c.g))); gl_FragColor=vec4(c.rgb*a+texture2D(tB,v).rgb*.42,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, true);
  }
  setSize(w: number, h: number) {
    this.rt.setSize(w, h); this.half.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); for (const b of this.blur) b.setSize(Math.ceil(w / 6), Math.ceil(h / 6)); this.uni.px.value.set(1 / w, 1 / h);
  }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const t = Math.tan(cam.fov * Math.PI / 360), { near: n, far: f } = cam, u = this.uni; u.k.value.set(t * cam.aspect, t, n * f / (f - n), f / (f - n));
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam);
    r.setRenderTarget(this.half); this.aoQ.render(r); r.setRenderTarget(this.blur[0]); this.brightQ.render(r);
    const [a, b] = this.blur, W = 1 / a.width, H = 1 / a.height;
    for (const s of [1, 2.4]) { u.tB.value = a.texture; u.dir.value.set(W * s, 0); r.setRenderTarget(b); this.blurQ.render(r); u.tB.value = b.texture; u.dir.value.set(0, H * s); r.setRenderTarget(a); this.blurQ.render(r); }
    u.tB.value = a.texture; r.setRenderTarget(null); this.mixQ.render(r);
  }
}
