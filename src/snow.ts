/** 雪地高度圖：純邏輯，不依賴 three.js。地面為 y=0，每格存雪厚（公尺）；負值代表已清乾淨。 */
export interface Region { x0: number; z0: number; x1: number; z1: number }
export interface Cut { x: number; z: number; dx: number; dz: number; to: number; width: number; floor: number; zone?: number }

const CLEAN = 0.012; // 薄於此視為清乾淨
const REPOSE = 3.2; // 崩落坡度
const BANK = 3.5; // 切面坡度
const DIP = 0.25; // 清空格的最低值
const RING = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]];

export interface Layout {
  x0: number; z0: number; x1: number; z1: number; cell: number;
  /** 該處屬於哪一區，-1 代表沒有雪。 */
  zoneAt: (x: number, z: number) => number;
  depthOf: (zone: number, x: number, z: number) => number;
  /** 0~1，靠近外緣時收掉隨機起伏，讓雪面和院外接得起來。 */
  calm?: (x: number, z: number) => number;
  /** 物件底下的雪歸哪一區，收尾時一起融掉。 */
  home?: (x: number, z: number) => number;
}
const TEST_YARD: Layout = { x0: -7, z0: -7, x1: 7, z1: 7, cell: 0.07, zoneAt: () => 0, depthOf: () => 0.34 };

export class SnowField {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly depth: Float32Array;
  readonly zone: Int8Array;
  /** 原本的厚度，用來算進度。 */
  readonly base: Float32Array;
  private layout: Layout;
  private settling: { r: Region; ttl: number }[] = [];

  constructor(layout: Layout = TEST_YARD) {
    this.layout = layout;
    this.cell = layout.cell; this.x0 = layout.x0; this.z0 = layout.z0;
    this.nx = Math.round((layout.x1 - layout.x0) / layout.cell) + 1;
    this.nz = Math.round((layout.z1 - layout.z0) / layout.cell) + 1;
    this.depth = new Float32Array(this.nx * this.nz);
    this.base = new Float32Array(this.nx * this.nz);
    this.zone = new Int8Array(this.nx * this.nz);
    this.reset();
  }

  reset(seed = Math.random() * 100) {
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = i * this.cell, z = j * this.cell, k = j * this.nx + i;
      const q = this.zone[k] = this.layout.zoneAt(this.x0 + x, this.z0 + z);
      this.depth[k] = q < 0 ? -DIP : this.layout.depthOf(q, this.x0 + x, this.z0 + z)
        + (this.layout.calm?.(this.x0 + x, this.z0 + z) ?? 1) * (0.06 * Math.sin(x * 0.7 + seed) * Math.cos(z * 0.55 + seed * 2)
        + 0.025 * Math.sin(x * 1.9 + z * 1.3 + seed));
      this.base[k] = q < 0 ? 0 : this.layout.depthOf(q, this.x0 + x, this.z0 + z);
    }
    this.settling = [];
  }

  private gx(x: number) { return (x - this.x0) / this.cell; }
  private gz(z: number) { return (z - this.z0) / this.cell; }

  depthAt(x: number, z: number): number {
    const n = this.nx, d = this.depth; // 回傳值不會小於 0
    const fx = Math.min(n - 1.001, Math.max(0, this.gx(x))), fz = Math.min(this.nz - 1.001, Math.max(0, this.gz(z)));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i;
    return Math.max(0, (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + n] * (1 - u) + d[k + n + 1] * u) * v);
  }

  zoneOf(x: number, z: number): number { return this.zone[Math.min(this.nz - 1, Math.max(0, Math.round(this.gz(z)))) * this.nx + Math.min(this.nx - 1, Math.max(0, Math.round(this.gx(x))))]; }
  private region(x: number, z: number, r: number): Region {
    const c = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
    return {
      x0: c(Math.floor(this.gx(x - r)), this.nx), x1: c(Math.ceil(this.gx(x + r)), this.nx),
      z0: c(Math.floor(this.gz(z - r)), this.nz), z1: c(Math.ceil(this.gz(z + r)), this.nz),
    };
  }

  /** 決定這一鏟的底面高度：剩下一點點時直接貼地刮乾淨。 */
  planFloor(x: number, z: number, dx: number, dz: number, length: number, width: number, bite: number): number {
    let sum = 0, c = 0;
    for (let a = 0; a <= 6; a++) for (let b = -2; b <= 2; b++) {
      const s = (a / 6) * length, l = (b / 4) * width;
      sum += this.depthAt(x + dx * s - dz * l, z + dz * s + dx * l);
      c++;
    }
    const floor = sum / c - bite;
    return floor < 0.09 ? 0 : floor;
  }

  /** 沿 (dx,dz) 從 0 推到 to，把高於 floor 的雪削掉。回傳公升數。 */
  carve(c: Cut): number {
    const mid = c.to / 2, hw = c.width / 2;
    const r = this.region(c.x + c.dx * mid, c.z + c.dz * mid, mid + hw + 0.12);
    let removed = 0;
    for (let j = r.z0; j <= r.z1; j++) for (let i = r.x0; i <= r.x1; i++) {
      const k = j * this.nx + i, d = this.depth[k];
      if (d <= -DIP || (c.zone !== undefined && c.zone >= 0 && this.zone[k] !== c.zone)) continue;
      const px = this.x0 + i * this.cell - c.x, pz = this.z0 + j * this.cell - c.z;
      // 到圓角矩形的有號距離；見底時讓內側為負值，雪的邊緣才會平滑而不是階梯狀
      const R = 0.05, qs = Math.abs(px * c.dx + pz * c.dz - mid) - mid + R, ql = Math.abs(-px * c.dz + pz * c.dx) - hw + R;
      const sd = Math.hypot(Math.max(qs, 0), Math.max(ql, 0)) + Math.min(Math.max(qs, ql), 0) - R;
      const next = c.floor > 0 ? c.floor + Math.max(0, sd) * BANK : Math.max(-DIP, sd * BANK);
      if (next >= d) continue;
      removed += Math.max(0, d) - Math.max(0, next);
      this.depth[k] = next;
    }
    if (removed > 0) this.settling.push({ r: this.grow(r, 5), ttl: 0.6 });
    return removed * this.cell * this.cell * 1000;
  }

  /** 踩雪：壓實而不清除。 */
  stamp(x: number, z: number, dx: number, dz: number): Region {
    const r = this.region(x, z, 0.2);
    for (let j = r.z0; j <= r.z1; j++) for (let i = r.x0; i <= r.x1; i++) {
      const k = j * this.nx + i;
      const px = this.x0 + i * this.cell - x, pz = this.z0 + j * this.cell - z;
      const s = (px * dx + pz * dz) / 0.17, l = (-px * dz + pz * dx) / 0.09;
      if (s * s + l * l < 1 && this.depth[k] > 0.1) this.depth[k] = Math.min(this.depth[k], Math.max(0.1, this.base[k] * 0.7, this.depth[k] * 0.8));
    }
    return this.grow(r, 1);
  }

  private grow(r: Region, m: number): Region {
    return { x0: Math.max(0, r.x0 - m), z0: Math.max(0, r.z0 - m), x1: Math.min(this.nx - 1, r.x1 + m), z1: Math.min(this.nz - 1, r.z1 + m) };
  }

  /** 半徑約 20 公分的一圈取 8 點，6 點以上沒有雪就算孤立。 */
  private isolated(i: number, j: number): boolean {
    let empty = 0;
    for (const [a, b] of RING) {
      const x = i + a, z = j + b;
      if (x >= 0 && z >= 0 && x < this.nx && z < this.nz && this.depth[z * this.nx + x] <= 0) empty++;
    }
    return empty >= 6;
  }

  /** 讓陡峭的切面稍微崩落。刻意不讓雪滑回已清乾淨的地面。回傳有變動的區域。 */
  settle(dt: number): Region[] {
    const out: Region[] = [], d = this.depth, limit = REPOSE * this.cell;
    for (const s of this.settling) {
      s.ttl -= dt;
      const r = s.r;
      const slide = (a: number, b: number) => {
        const diff = d[a] - d[b];
        if (diff > limit && d[b] > 0) { const m = (diff - limit) * 0.22; d[a] -= m; d[b] += m; }
        else if (-diff > limit && d[a] > 0) { const m = (-diff - limit) * 0.22; d[b] -= m; d[a] += m; }
      };
      const soft = 1 - Math.exp(-14 * dt);
      const spike = (a: number, k: number, b: number) => { const e = d[k] - Math.max(d[a], d[b]); if (e > 0.025 && d[a] > 0.02 && d[b] > 0.02) { const m = (e - 0.02) * soft; d[k] -= m; d[a] += m / 2; d[b] += m / 2; } };
      for (let j = r.z0; j <= r.z1; j++) for (let i = r.x0; i <= r.x1; i++) {
        const k = j * this.nx + i;
        // 四周幾乎清空的薄雪脊與碎塊會自己垮掉，不留下難清的碎片
        if (d[k] > 0 && this.isolated(i, j)) d[k] = Math.max(-0.05, d[k] - dt * 1.1);
        // 只削掉兩側都比較低的尖刺；坑壁不動，雪才不會流回坑裡
        if (i > r.x0 && i < r.x1) spike(k - 1, k, k + 1); if (j > r.z0 && j < r.z1) spike(k - this.nx, k, k + this.nx);
        if (i < r.x1) slide(k, k + 1);
        if (j < r.z1) slide(k, k + this.nx);
      }
      out.push(this.grow(r, 1));
    }
    this.settling = this.settling.filter(s => s.ttl > 0);
    return out;
  }

  private loose?: number[];
  /** 擺設底下的雪：旁邊一清空就跟著化掉，不會從木桶或垃圾桶側面穿出來。 */
  thawLoose(amount: number): Region | undefined {
    this.loose ??= Array.from(this.zone.keys()).filter(k => this.zone[k] === 7); const d = this.depth, n = this.nx, hit: number[] = [];
    for (const k of this.loose) if (d[k] > 0 && ((d[k - 1] < CLEAN && this.zone[k - 1] >= 0) || (d[k + 1] < CLEAN && this.zone[k + 1] >= 0) || (d[k - n] < CLEAN && this.zone[k - n] >= 0) || (d[k + n] < CLEAN && this.zone[k + n] >= 0))) hit.push(k);
    if (!hit.length) return; const r = { x0: 1e9, x1: 0, z0: 1e9, z1: 0 };
    for (const k of hit) { d[k] = Math.max(-0.05, d[k] - amount); const i = k % n, j = (k - i) / n; r.x0 = Math.min(r.x0, i); r.x1 = Math.max(r.x1, i); r.z0 = Math.min(r.z0, j); r.z1 = Math.max(r.z1, j); }
    return this.grow(r, 1);
  }
  /** 挑下一小塊：附近雪最多的地方。left 是大約還有幾塊。 */
  nextSpot(zone: number, x: number, z: number, r: number): { x: number; z: number; left: number } | undefined {
    const step = Math.round(r / this.cell), W = Math.ceil(this.nx / step), sum = new Map<number, [number, number, number]>(); let area = 0;
    for (let k = 0; k < this.depth.length; k++) {
      if (this.zone[k] !== zone || this.depth[k] < CLEAN) continue; area++;
      const i = k % this.nx, j = (k - i) / this.nx, q = Math.floor(j / step) * W + Math.floor(i / step), e = sum.get(q) ?? [0, 0, 0]; e[0]++; e[1] += i; e[2] += j; sum.set(q, e);
    }
    let best = 0, out: { x: number; z: number; left: number } | undefined;
    for (const [n, i, j] of sum.values()) { const px = this.x0 + (i / n) * this.cell, pz = this.z0 + (j / n) * this.cell, s = n / (Math.hypot(px - x, pz - z) + 1.5); if (s > best) { best = s; out = { x: px, z: pz, left: Math.max(1, Math.round(area * this.cell ** 2 / (2.4 * r * r))) }; } }
    return out;
  }

  total(): number { let t = 0; for (const v of this.depth) t += Math.max(0, v); return t * this.cell * this.cell * 1000; }
  clearedRatio(zone = 0): number { return this.ratios()[zone]; }
  /** 一格的進度：一半看挖掉多少，一半看是否見底。每一鏟都算數。 */
  private done(k: number): number { const d = this.depth[k]; return d < CLEAN ? 1 : 0.5 * Math.max(0, 1 - d / Math.max(0.05, this.base[k])); }
  /** 一次算出各區的進度（沒有雪格的區為 0）。 */
  ratios(): number[] {
    const c = new Array<number>(8).fill(0), t = new Array<number>(8).fill(0);
    for (let k = 0; k < this.depth.length; k++) { const z = this.zone[k]; if (z >= 0) { t[z]++; c[z] += this.done(k); } }
    return c.map((v, i) => (t[i] ? v / t[i] : 0));
  }
  /** 從 a 到 b、半徑 r 的膠囊形範圍內有哪些格子。 */
  capsule(a: [number, number], b: [number, number], r: number): number[] {
    const out: number[] = [], bx = b[0] - a[0], bz = b[1] - a[1], q = bx * bx + bz * bz || 1;
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + i * this.cell - a[0], z = this.z0 + j * this.cell - a[1], h = Math.min(1, Math.max(0, (x * bx + z * bz) / q));
      if (Math.hypot(x - bx * h, z - bz * h) < r) out.push(j * this.nx + i);
    }
    return out;
  }
  progress(cells: number[], zone: number): number { let c = 0, t = 0; for (const k of cells) if (this.zone[k] === zone) { t++; c += this.done(k); } return t ? c / t : 0; }
  meltCells(cells: number[], amount: number): { litres: number; region: Region } {
    let v = 0, x0 = this.nx, x1 = 0, z0 = this.nz, z1 = 0;
    for (const k of cells) { const d = this.depth[k]; if (d <= 0) continue; const i = k % this.nx, j = (k - i) / this.nx; x0 = Math.min(x0, i); x1 = Math.max(x1, i); z0 = Math.min(z0, j); z1 = Math.max(z1, j); this.depth[k] = d - amount <= 0 ? -0.05 : d - amount; v += d - Math.max(0, this.depth[k]); }
    return { litres: v * this.cell * this.cell * 1000, region: v ? this.grow({ x0, z0, x1, z1 }, 1) : { x0: 0, z0: 0, x1: 0, z1: 0 } };
  }
  /** 新堆上一堆雪，並把那些格子劃給 zone。add 為 false 時只劃區（讀檔用）。 */
  heap(zone: number, r: Region, h: (x: number, z: number) => number, add = true): Region {
    const a = this.region((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, Math.max(r.x1 - r.x0, r.z1 - r.z0) / 2 + 0.1);
    for (let j = a.z0; j <= a.z1; j++) for (let i = a.x0; i <= a.x1; i++) {
      const k = j * this.nx + i, v = h(this.x0 + i * this.cell, this.z0 + j * this.cell); if (v < 0.02 || this.zone[k] < 0) continue;
      if (this.zone[k] !== 7) this.zone[k] = zone; this.base[k] = add ? Math.max(0, this.depth[k]) + v : v; if (add) this.depth[k] = this.base[k];
    }
    return this.grow(a, 1);
  }
  private homeOf(k: number) { const i = k % this.nx; return this.layout.home?.(this.x0 + i * this.cell, this.z0 + (k - i) / this.nx * this.cell) ?? -1; }
  /** 讓整區剩下的雪一起化掉。回傳公升數；全部化完時回傳 0。 */
  melt(zone: number, amount: number): number {
    let v = 0;
    for (let k = 0; k < this.depth.length; k++) if (this.depth[k] > 0 && (this.zone[k] === zone || (this.zone[k] === 7 && this.homeOf(k) === zone))) {
      const d = this.depth[k]; this.depth[k] = d - amount <= 0 ? -0.05 : d - amount; v += d - Math.max(0, this.depth[k]);
    }
    return v * this.cell * this.cell * 1000;
  }
  /** 排水孔：把周圍的雪慢慢融掉。回傳公升數與變動範圍。 */
  drain(x: number, z: number, radius: number, amount: number): { litres: number; region: Region } {
    const r = this.region(x, z, radius); let v = 0;
    for (let j = r.z0; j <= r.z1; j++) for (let i = r.x0; i <= r.x1; i++) {
      const k = j * this.nx + i, d = this.depth[k]; if (d <= 0) continue;
      const q = Math.hypot(this.x0 + i * this.cell - x, this.z0 + j * this.cell - z) / radius; if (q >= 1) continue;
      this.depth[k] = Math.max(-0.05, d - amount * (1 - q * q)); v += d - Math.max(0, this.depth[k]);
    }
    return { litres: v * this.cell * this.cell * 1000, region: this.grow(r, 1) };
  }
  /** 存檔用：每格壓成 1 byte，精度 7 公釐。 */
  pack(): string {
    let s = '';
    for (const v of this.depth) s += String.fromCharCode(Math.max(0, Math.min(255, Math.round((v + DIP) / 0.007))));
    return btoa(s);
  }
  unpack(text: string): boolean {
    const s = atob(text);
    if (s.length !== this.depth.length) return false;
    for (let k = 0; k < s.length; k++) this.depth[k] = s.charCodeAt(k) * 0.007 - DIP;
    this.settling = []; return true;
  }
}
