/** 地圖資料與碰撞（純邏輯）。x 向右、z 向南，單位公尺。 */
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Zone {
  id: number; name: string; trait: string; rect: Rect; depth: number; bin?: { x: number; z: number }; drain?: { x: number; z: number; cost: number };
  /** 雪價倍率；wet 為濕雪，鏟得慢。needs 是開放前要先清完的區。 */
  wet: boolean; price: number; needs: number[]; rewards: [string, string]; relic: { x: number; z: number; name: string; text: string };
}
export const BOUNDS: Rect = { x0: -14.2, z0: -19.8, x1: 12.2, z1: 15 };
export const ZONES: Zone[] = [
  { id: 0, name: '前院', trait: '鬆軟的粉雪', rect: { x0: -6.4, z0: -5, x1: 6.4, z1: 5.2 }, depth: 0.44, bin: { x: 4.1, z: -3.2 }, drain: { x: 3.5, z: 3.1, cost: 6 }, wet: false, price: 1.15, needs: [],
    rewards: ['學會綁雪袋', '池塘的門'],
    relic: { x: -3.6, z: 2.9, name: '雇用信', text: '「請在天亮前把雪清完。」信紙泛黃，日期是很多年前的冬天。收件人的名字被水暈開了。' } },
  { id: 1, name: '車道', trait: '風吹成的雪丘', rect: { x0: 4.6, z0: -10.4, x1: 12.1, z1: 10.4 }, depth: 0.58, bin: { x: 6.6, z: -1.4 }, drain: { x: 10.4, z: 6.4, cost: 45 }, wet: false, price: 1, needs: [],
    rewards: ['學會衝刺和滾雪球', '溫室的門'],
    relic: { x: 8.9, z: -8.9, name: '結冰的車牌', text: '輪胎痕只有開進來的，沒有開出去的。車牌上的年份，和這個冬天對不上。' } },
  { id: 2, name: '柴房', trait: '又濕又重的雪', rect: { x0: -14.1, z0: -4.8, x1: -4.6, z1: 4.8 }, depth: 0.62, bin: { x: -9.7, z: -3.1 }, drain: { x: -9.4, z: 3, cost: 30 }, wet: true, price: 1.3, needs: [],
    rewards: ['走路 +0.3 公尺/秒', '加價回收：雪價 +25%'],
    relic: { x: -12.7, z: 2.7, name: '柴堆旁的日曆', text: '一疊日曆，每年一本。每一本都撕到同一天就停了。' } },
  { id: 3, name: '池塘', trait: '薄雪下是厚冰', rect: { x0: -5.6, z0: 4.4, x1: 4.6, z1: 14.8 }, depth: 0.56, bin: { x: 2.7, z: 7.6 }, wet: false, price: 2.6, needs: [0],
    rewards: ['屋主留的 $300', '釘鞋：走路 +0.5'],
    relic: { x: -1.9, z: 11.6, name: '冰下的手套', text: '一隻綠色工作手套，和你手上戴的是同一款。連破洞的位置都一樣。' } },
  { id: 4, name: '溫室', trait: '雪深及胸', rect: { x0: 6.3, z0: -19.7, x1: 11, z1: -10 }, depth: 1.03, bin: { x: 10.1, z: -11.5 }, wet: false, price: 3.6, needs: [1],
    rewards: ['雪桶容量 +25%', '吹雪機'],
    relic: { x: 8.4, z: -18.6, name: '一疊工單', text: '每年冬天一張，都寫著「鏟雪，天亮前完成」。簽名欄的筆跡全都一樣，是你的。' } },
  { id: 5, name: '屋頂', trait: '崩落的雪堆', rect: { x0: -5.7, z0: -5, x1: 5.7, z1: -1.3 }, depth: 0.8, wet: false, price: 5, needs: [3, 4],
    rewards: ['屋主留的 $500', '可以領工錢離開'],
    relic: { x: -0.9, z: -3.1, name: '停住的懷錶', text: '從屋頂的雪裡掉下來的。蓋子內側刻著一行小字：「外面冷，早點進來。」' } },
];
/** 擺在雪地裡的物件。w、d 是佔地（未旋轉），雪不會長在裡面，人也走不進去。 */
export interface Prop { model: string; x: number; z: number; ry: number; w: number; d: number; scale?: number }
export const PROPS: Prop[] = [
  { model: 'wooden_crate_01', x: 7.15, z: -14.6, ry: 1.57, w: 0.9, d: 0.5 }, { model: 'wooden_crate_01', x: 10.25, z: -17.3, ry: 1.5, w: 0.9, d: 0.5 }, { model: 'old_military_crate', x: 7.1, z: -17, ry: 1.57, w: 0.9, d: 0.55 },
  { model: 'wooden_picnic_table', x: -2.6, z: -1.3, ry: 0.35, w: 1.7, d: 1.95, scale: 0.75 },
  { model: 'painted_wooden_bench', x: -3.4, z: -4.05, ry: 0, w: 1.3, d: 0.6 },
  { model: 'steps', x: 0, z: -4.93, ry: 0, w: 1.9, d: 0.56 },
  { model: 'wooden_bucket_02', x: 2.1, z: -4.05, ry: 0.4, w: 0.6, d: 0.6 },
  { model: 'covered_car', x: 8.9, z: -5.6, ry: 0.06, w: 1.85, d: 4.4 },
  { model: 'wooden_barrels', x: 10.9, z: 2.1, ry: -1.45, w: 1, d: 1 },
  { model: 'tool_cart', x: 6.35, z: 5.2, ry: 1.57, w: 1.35, d: 0.8 },
  { model: 'wooden_barrels', x: -13.05, z: -3.3, ry: 0.2, w: 1, d: 1 },
  { model: 'tree_stump_01', x: -7.4, z: -2.6, ry: 1, w: 1, d: 1, scale: 0.8 },
  { model: 'wooden_crate_01', x: -11.6, z: -3.55, ry: 0.1, w: 0.9, d: 0.5 },
  { model: 'old_military_crate', x: -6.4, z: 3.5, ry: 0, w: 0.9, d: 0.55 },
  // 院子之間鬆散的過渡：路燈、岩石、小樹，走得過去也看得穿
  { model: 'post', x: 5.3, z: 2.95, ry: -0.6, w: 0.2, d: 0.2 }, { model: 'post', x: -5.4, z: -0.4, ry: 2.4, w: 0.2, d: 0.2 },
  { model: 'rock0', x: 5.5, z: -3.5, ry: 0.4, w: 0.9, d: 0.8 }, { model: 'rock2', x: -5.5, z: -3.6, ry: 2, w: 0.9, d: 0.8 }, { model: 'rock4', x: -5.1, z: 4.0, ry: 1, w: 0.8, d: 0.7 },
  { model: 'fir', x: 10.2, z: -14.3, ry: 1, w: 0.4, d: 0.4 }, { model: 'fir', x: 7.2, z: -18.8, ry: 0, w: 0.4, d: 0.4 }, { model: 'fir', x: 5.9, z: 4.25, ry: 0, w: 0.35, d: 0.35 }, { model: 'fir', x: -6.3, z: -3.2, ry: 2, w: 0.35, d: 0.35 },
];
export const BIN_R = 0.42;
export const BINS = ZONES.flatMap(z => (z.bin ? [z.bin] : []));
/** 圓角矩形的有號距離，內側為正。 */
const pad = (x: number, z: number, w: number, d: number, r: number) => { const a = Math.abs(x) - w + r, b = Math.abs(z) - d + r; return r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0); };
const join = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k / 4; };
/** 車道微微彎曲的中線。 */
export const laneX = (z: number) => 8.5 + 0.5 * Math.sin(z * 0.3 + 0.4);
/** 車道盡頭的大門。 */
export const EXIT = { x: 8.55, z: 9.85 };
/** 整座院子的輪廓：到邊緣的距離，內側為正。三區連成一片，沒有隔牆。 */
export function outer(x: number, z: number): number {
  let d = join(join(pad(x, z, 6.6, 4.4, 1.6), pad(x - laneX(z), z, 2.85, 9.9, 1.6), 1.6), pad(x + 9.7, z, 3.95, 3.9, 2), 1.6);
  d = join(d, pad(x - 6, z + 7.2, 1.1, 3.2, 0.3), 0.4); // 屋子側邊也鋪滿雪
  d = join(d, pad(x, z + 4.7, 5.6, 1.2, 0.3), 0.7); // 屋前一直鋪到牆腳
  d += 0.2 * Math.sin(x * 0.8 + z * 0.6) + 0.12 * Math.sin(x * 1.9 - z * 1.4 + 2) - 0.08;
  const gate = (cx: number, z0: number, z1: number) => pad(x - cx, z - (z0 + z1) / 2, 0.85, (z1 - z0) / 2, 0.1);
  d = Math.max(d, gate(0, 3.9, 7), gate(8.7, -11.5, -9.4), pad(x + 0.6, z - 10.4, 4.7, 4.1, 3.4) + 0.12 * Math.sin(x * 1.7 + z), // 池塘
    pad(x - 8.7, z + 11.7, 2.15, 1.25, 0.5), pad(x - 8.7, z + 13, 0.85, 0.9, 0.05), pad(x - 8.7, z + 16.2, 2.1, 3.2, 0.05)); // 溫室前與室內
  return Math.min(d, x - BOUNDS.x0 - 0.2, BOUNDS.x1 - 0.2 - x, z - BOUNDS.z0 - 0.2, BOUNDS.z1 - 0.2 - z);
}
/** 屋子與溫室牆：雪貼著牆，看得到的牆就是邊界。 */
export const inHouse = (x: number, z: number) => Math.max(Math.abs(x) - 5.13, Math.abs(z + 8.05) - 2.82);
export const yard = (x: number, z: number) => Math.min(outer(x, z), inHouse(x, z));
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** 積雪厚度平緩過渡，看不出分區。 */
export const snowDepth = (x: number, z: number) => {
  if (z < -12.7 && x > 6) return 1.32 + 0.06 * Math.sin(x * 2 + z); // 溫室：雪深及胸
  const lane = ease((x - 4.5) / 3), drift = 0.5 + 0.5 * Math.sin(z * 0.95 + x * 0.35 + 1); // 車道：風吹成一道道雪丘
  return 0.36 + lane * (0.06 + 0.5 * drift ** 2) + 0.34 * ease((-4 - x) / 3.5) + (z > 4 && x < 5.4 ? 0.04 * ease((z - 4.4) / 1.5) : 0);
};
const ROUND = /rock|stump|barrel|bucket|fir|post/;
export function onProp(x: number, z: number, m: number): boolean {
  return PROPS.some(p => {
    const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z;
    const u = Math.abs(dx * c - dz * s), v = Math.abs(dx * s + dz * c), a = p.w / 2 + m, b = p.d / 2 + m;
    return ROUND.test(p.model) ? (u / a) ** 2 + (v / b) ** 2 < 1 : u < a && v < b;
  });
}

/** 物件底下的雪：鏟得掉，但不計入進度。 */
export const LOOSE = 7;
export function zoneAt(x: number, z: number): number {
  if (yard(x, z) < 0.03 || BINS.some(q => Math.hypot(x - q.x, z - q.z) < BIN_R * 0.75)) return -1; // 垃圾桶裡面不積雪
  if (BINS.some(q => Math.hypot(x - q.x, z - q.z) < BIN_R) || onProp(x, z, 0)) return LOOSE;
  return playerZone(x, z);
}
/** 以彎曲的界線判斷屬於哪一區。 */
export function playerZone(x: number, z: number): number {
  if (z > 4.75 && x < 5.4) return 3;
  if (z < -10.25 && x > 6) return 4;
  const w = 0.35 * Math.sin(z * 0.9) + 0.2 * Math.sin(z * 2.3 + 1);
  return x > 5.6 + w ? 1 : x < -5.6 + w ? 2 : 0;
}
/** 已開放的區域（0~2 開局就能走）。 */
export const opened = new Set<number>([0, 1, 2]);
const shut = (x: number, z: number) => !opened.has(playerZone(x, z + 0.3)) || !opened.has(playerZone(x, z - 0.3));
export function walkable(x: number, z: number, r = 0.27): boolean {
  return yard(x, z) > r && !shut(x, z) && !onProp(x, z, r - 0.1) && !BINS.some(q => Math.hypot(x - q.x, z - q.z) < BIN_R + r - 0.1);
}
/** 往 (dx,dz) 走一步。撞到斜邊時沿著邊滑過去，不會卡住。 */
export function slide(x: number, z: number, dx: number, dz: number): { x: number; z: number } {
  const l = Math.hypot(dx, dz); if (l < 1e-6) return { x, z };
  for (const a of [0, 0.3, -0.3, 0.65, -0.65, 1, -1, 1.3, -1.3]) {
    const c = Math.cos(a), s = Math.sin(a), nx = x + (dx * c - dz * s) * c, nz = z + (dx * s + dz * c) * c;
    if (walkable(nx, nz)) return { x: nx, z: nz };
  }
  return { x, z };
}
export function nearBin(x: number, z: number, d = 1.6) { return BINS.find(q => Math.hypot(x - q.x, z - q.z) < d); }

/** 池塘冰面：不規則的冰塊，以最近的中心點劃分。 */
export const POND = { x: -0.6, z: 10.6, rx: 3.5, rz: 2.8 };
export const ICE: { x: number; z: number }[] = [];
for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) {
  const x = (i + (j & 1) * 0.5) * 1.35 + 0.22 * Math.sin(i * 7 + j * 3), z = j * 1.2 + 0.2 * Math.cos(i * 5 + j * 11);
  if ((x / (POND.rx - 0.35)) ** 2 + (z / (POND.rz - 0.35)) ** 2 < 1) ICE.push({ x: POND.x + x, z: POND.z + z });
}
export const onIce = (x: number, z: number) => ((x - POND.x) / POND.rx) ** 2 + ((z - POND.z) / POND.rz) ** 2 < 1;
export const plateAt = (x: number, z: number) => (onIce(x, z) ? ICE.reduce((b, p, i) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(ICE[b].x - x, ICE[b].z - z) ? i : b), 0) : -1);

/** 屋簷上的六片雪，與崩落後堆在前院的雪量。 */
export const ROOF = { n: 6, w: 1.86, x: (i: number) => -4.65 + i * 1.86, eaveY: 2.67, eaveZ: -4.85 };
export function pileDepth(i: number, x: number, z: number): number {
  const u = Math.abs(x - ROOF.x(i)) / 1.1, v = Math.abs(z + 3.1 + 0.18 * Math.sin(x * 2.3)) / 1.42; if (u >= 1 || v >= 1) return 0;
  // 相鄰兩堆會連成一道起伏的長雪堤
  return 1.05 * ease((1 - u) * 3.2) * ease((1 - v) * 1.7) * (0.88 + 0.1 * Math.sin(x * 1.9 + 1) + 0.05 * Math.sin(x * 6 + z * 5) + 0.03 * Math.sin(z * 11 - x * 8));
}
/** 最後一塊雪。 */
export const LAST = { x: 1.7, z: 0.2 };
export const lastDepth = (x: number, z: number) => { const q = ((x - LAST.x) / 0.95) ** 2 + ((z - LAST.z) / 0.6) ** 2; return q < 1 ? 0.5 * Math.sqrt(1 - q) : 0; };
