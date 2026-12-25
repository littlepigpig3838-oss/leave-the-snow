/** 成就：跨存檔保留。 */
import { HITS, UPGRADES, type Save } from './economy.ts';
import { ICE, ROOF, ZONES } from './world.ts';
import { TASKS } from './tasks.ts';
export interface Award { id: string; name: string; text: string; done: (s: Save) => boolean }
export const AWARDS: Award[] = [
  { id: 'first', name: '第一鏟', text: '鏟起第一把雪。', done: s => s.dug > 0 },
  { id: 'shovel', name: '總算有工具了', text: '買下雪鏟。', done: s => s.shovel },
  { id: 'light', name: '一盞燈', text: '完成第一件任務。', done: s => s.tasks.length >= 1 },
  { id: 'lights', name: '滿院燈火', text: '完成所有任務。', done: s => s.tasks.length >= TASKS.length },
  { id: 'ton', name: '搬走一座小山', text: '累計鏟起 50,000 公升的雪。', done: s => s.dug >= 50000 },
  { id: 'throw', name: '空心進桶', text: '從 5 公尺外把雪袋丟進垃圾桶。', done: s => s.longThrow },
  { id: 'ball', name: '越滾越大', text: '把 5 顆雪球推進垃圾桶。', done: s => s.balls >= 5 },
  { id: 'drain', name: '水電工', text: '修好所有排水孔。', done: s => s.drains.length >= ZONES.filter(z => z.drain).length },
  { id: 'ice', name: '破冰', text: '敲碎池塘上每一塊冰。', done: s => Object.values(s.ice).filter(v => v >= HITS.ice).length >= ICE.length },
  { id: 'roof', name: '退後！', text: '讓整片屋頂的雪都滑下來。', done: s => s.roof.filter(v => v >= HITS.roof).length >= ROOF.n },
  { id: 'max', name: '順手的傢伙', text: '把任何一項數值升到滿級。', done: s => UPGRADES.some(u => (s.levels[u.id] ?? 0) >= u.prices.length) },
  { id: 'relics', name: '被留下的東西', text: '找齊六件遺物。', done: s => s.relics.length >= ZONES.length },
  { id: 'paid', name: '工錢結清', text: '清完老宅，走出大門。', done: s => s.ending >= 1 },
  { id: 'home', name: '湯還熱著', text: '找到最後一塊雪底下的東西。', done: s => s.ending >= 2 },
];
const KEY = 'leave-the-snow-awards';
export const got = new Set<string>();
try { for (const a of JSON.parse(localStorage.getItem(KEY) ?? '[]')) got.add(a); } catch { /* 從零開始 */ }
/** 回傳這次新拿到的成就。 */
export function check(s: Save): Award[] {
  const n = AWARDS.filter(a => !got.has(a.id) && a.done(s)); if (!n.length) return n;
  n.forEach(a => got.add(a.id)); try { localStorage.setItem(KEY, JSON.stringify([...got])); } catch { /* 略過 */ } return n;
}
