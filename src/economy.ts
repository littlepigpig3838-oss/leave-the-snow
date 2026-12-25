/** 金錢、升級與區域進度（純邏輯）。 */
import { ICE, ROOF, ZONES } from './world.ts';
export type ToolName = 'hands' | 'shovel' | 'pick' | 'blower';
export interface Upgrade { id: string; group: string; name: string; prices: number[]; values: number[]; show: (v: number) => string }

const pct = (v: number) => `${Math.round(v * 100)}%`, cm = (v: number) => `${Math.round(v * 100)} 公分`;
export const UPGRADES: Upgrade[] = [
  { id: 'handSize', group: '徒手', name: '捧量', prices: [10, 30, 70], values: [1, 1.18, 1.38, 1.6], show: pct },
  { id: 'handSpeed', group: '徒手', name: '速度', prices: [10, 25, 60], values: [1, 1.18, 1.38, 1.6], show: pct },
  { id: 'width', group: '雪鏟', name: '寬度', prices: [60, 180, 500, 1200, 2600], values: [0.44, 0.52, 0.61, 0.71, 0.83, 0.97], show: cm },
  { id: 'bite', group: '雪鏟', name: '深度', prices: [80, 250, 700, 1500], values: [0.2, 0.24, 0.29, 0.35, 0.42], show: cm },
  { id: 'speed', group: '雪鏟', name: '速度', prices: [100, 300, 800, 1800], values: [1, 1.16, 1.34, 1.55, 1.8], show: pct },
  { id: 'pickRange', group: '破冰斧', name: '範圍', prices: [150, 450, 1000], values: [0.7, 1, 1.4, 1.9], show: cm },
  { id: 'pickPower', group: '破冰斧', name: '力道', prices: [120, 400, 900], values: [1, 1.5, 2.2, 3.2], show: pct },
  { id: 'suction', group: '吹雪機', name: '吸力', prices: [400, 1000, 2200], values: [700, 1050, 1600, 2400], show: v => `每秒 ${v.toLocaleString()} 公升` },
  { id: 'blowWidth', group: '吹雪機', name: '寬度', prices: [400, 1000, 2200], values: [0.7, 0.85, 1.05, 1.3], show: cm },
  { id: 'capacity', group: '隨身裝備', name: '雪桶容量', prices: [15, 80, 200, 500, 1200, 2500], values: [250, 600, 1000, 1600, 2600, 4200, 6500], show: v => `${v.toLocaleString()} 公升` },
  { id: 'move', group: '隨身裝備', name: '靴子移速', prices: [80, 300, 800, 1800], values: [1, 1.15, 1.32, 1.5, 1.7], show: pct },
];
export const SHOVEL_PRICE = 50;
export const PICK_PRICE = 120;
export const ICE_VALUE = 65; // 每塊冰
export const HITS = { ice: 3, roof: 4 };
export const PRICE = 0.023; // 每公升
export const WET = { speed: 0.75 };
/** 實際清到這個比例就算 100%，剩下的自動融化，不逼人找最後一點雪。 */
export const FULL = 0.97;
export const shown = (ratio: number) => Math.min(1, ratio / FULL);

export interface Save {
  money: number; carry: number; carryValue: number; shovel: boolean; pick: boolean; ice: Record<number, number>; roof: number[]; last: number; ending: number; levels: Record<string, number>;
  half: number[]; cleared: number[]; relics: number[]; drains: number[]; tasks: number[]; balls: number; bags: { x: number; z: number; litres: number; value: number }[]; longThrow: boolean; time: number; zoneTime: number[]; earned: number; dug: number;
}
export const newSave = (): Save => ({
  money: 0, carry: 0, carryValue: 0, shovel: false, pick: false, ice: {}, roof: [0, 0, 0, 0, 0, 0], last: 0, ending: 0, levels: {}, half: [], cleared: [], relics: [], drains: [], tasks: [], balls: 0, bags: [], longThrow: false, time: 0,
  zoneTime: ZONES.map(() => 0), earned: 0, dug: 0,
});

export class Economy {
  s: Save;
  constructor(s: Save = newSave()) { this.s = s; }
  level(id: string) { return this.s.levels[id] ?? 0; }
  value(id: string) { return UPGRADES.find(u => u.id === id)!.values[this.level(id)]; }
  price(id: string): number | undefined { return UPGRADES.find(u => u.id === id)!.prices[this.level(id)]; }
  available(id: string) { const g = UPGRADES.find(u => u.id === id)!.group; return this.owns(g === '雪鏟' ? 'shovel' : g === '破冰斧' ? 'pick' : g === '吹雪機' ? 'blower' : 'hands'); }
  owns(t: ToolName) { return t === 'hands' || (t === 'shovel' ? this.s.shovel : t === 'pick' ? this.s.pick : this.s.cleared.includes(4)); }
  buy(id: string): boolean {
    const p = this.price(id);
    if (p === undefined || this.s.money < p || !this.available(id)) return false;
    this.s.money -= p; this.s.levels[id] = this.level(id) + 1; return true;
  }
  buyShovel(): boolean {
    if (this.s.shovel || this.s.money < SHOVEL_PRICE) return false;
    this.s.money -= SHOVEL_PRICE; this.s.shovel = true; return true;
  }
  buyPick(): boolean {
    if (this.s.pick || this.s.money < PICK_PRICE) return false;
    this.s.money -= PICK_PRICE; this.s.pick = true; return true;
  }
  /** 區域是否開放。 */
  open(zone: number) { return ZONES[zone].needs.every(n => this.s.cleared.includes(n)); }
  tool(name: ToolName) {
    if (name === 'shovel') return { width: this.value('width'), bite: this.value('bite'), speed: this.value('speed') };
    const k = Math.sqrt(this.value('handSize'));
    return { width: 0.34 * k, bite: 0.13 * k, speed: this.value('handSpeed') };
  }
  get capacity() { return Math.round(this.value('capacity') * (this.s.half.includes(4) ? 1.25 : 1)); }
  get full() { return this.s.carry >= this.capacity; }
  get canTie() { return this.s.half.includes(0); }
  get canSprint() { return this.s.half.includes(1); }
  get walk() { return 3 * this.value('move') + (this.s.half.includes(2) ? 0.3 : 0) + (this.s.cleared.includes(3) ? 0.5 : 0); }
  get priceMul() { return this.s.cleared.includes(2) ? 1.25 : 1; }
  /** 裝入雪桶。最後一鏟允許超出容量，不讓玩家白鏟。 */
  collect(litres: number, zone: number) {
    this.s.carry += litres; this.s.dug += litres;
    this.s.carryValue += litres * PRICE * (ZONES[zone]?.price ?? 1);
  }
  /** 倒出一部分，回傳賺到的錢。 */
  dump(litres: number): number {
    if (this.s.carry <= 0) return 0;
    const f = Math.min(1, litres / this.s.carry), gain = this.s.carryValue * f * this.priceMul;
    this.s.carry *= 1 - f; this.s.carryValue *= 1 - f;
    if (this.s.carry < 0.01) this.s.carry = this.s.carryValue = 0;
    this.s.money += gain; this.s.earned += gain; return gain;
  }
  /** 把手上的雪綁成一袋。 */
  tie(): { litres: number; value: number } | undefined {
    if (!this.canTie || this.s.carry < this.capacity * 0.1) return;
    const b = { litres: this.s.carry, value: this.s.carryValue };
    this.s.carry = this.s.carryValue = 0; return b;
  }
  sell(value: number): number { const g = value * this.priceMul; this.s.money += g; this.s.earned += g; return g; }
  repair(zone: number): boolean {
    const c = ZONES[zone].drain?.cost;
    if (c === undefined || this.s.drains.includes(zone) || this.s.money < c) return false;
    this.s.money -= c; this.s.drains.push(zone); return true;
  }
  /** 敲一下冰；回傳是否碎開。 */
  hitIce(i: number): boolean {
    const had = this.s.ice[i] ?? 0; if (had >= HITS.ice) return false;
    this.s.ice[i] = Math.min(HITS.ice, had + this.value('pickPower')); return this.s.ice[i] >= HITS.ice;
  }
  hitRoof(i: number): boolean {
    if (this.s.roof[i] >= HITS.roof) return false;
    this.s.roof[i] = Math.min(HITS.roof, this.s.roof[i] + this.value('pickPower')); return this.s.roof[i] >= HITS.roof;
  }
  /** 把雪的清潔比例和冰、屋頂的進度合起來。 */
  ratio(zone: number, snow: number[]): number {
    if (this.s.cleared.includes(zone)) return 1;
    if (zone === 3) return 0.55 * snow[3] + 0.45 * Object.values(this.s.ice).filter(v => v >= HITS.ice).length / ICE.length;
    if (zone === 5) { const f = this.s.roof.filter(v => v >= HITS.roof).length / ROOF.n; return f * (0.3 + 0.7 * snow[5]); }
    return snow[zone];
  }
  /** 秘密結局的條件：全清、遺物全找到、排水孔全修好。 */
  get perfect() { return this.s.cleared.length === ZONES.length && this.s.relics.length === ZONES.length && ZONES.every(z => !z.drain || this.s.drains.includes(z.id)); }
  /** 依清潔比例更新進度，回傳這次新達成的獎勵（0 為 50%，1 為 100%）。 */
  progress(zone: number, ratio: number): number[] {
    const p = shown(ratio), out: number[] = [];
    if (p >= 0.5 && !this.s.half.includes(zone)) { this.s.half.push(zone); out.push(0); }
    if (p >= 1 && !this.s.cleared.includes(zone)) { this.s.cleared.push(zone); out.push(1); }
    return out;
  }
}
