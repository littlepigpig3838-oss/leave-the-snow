import { newSave, type Save } from './economy.ts';
import type { SnowField } from './snow.ts';
export const SLOTS = 3;
const KEY = (n: number) => `leave-the-snow-4-slot${n}`, LAST = 'leave-the-snow-last';
export interface Pose { x: number; z: number; yaw: number }
export interface Info { when: number; time: number; money: number; done: number; tasks: number; ending: number }
export let slot = 0;
try { slot = Math.min(SLOTS - 1, Math.max(0, +(localStorage.getItem(LAST) ?? 0) || 0)); } catch { /* 用第一格 */ }
export function useSlot(n: number) { slot = n; try { localStorage.setItem(LAST, `${n}`); } catch { /* 略過 */ } }

export function store(s: Save, field: SnowField, pose: Pose, done: number): boolean {
  try { localStorage.setItem(KEY(slot), JSON.stringify({ info: { when: Date.now(), time: s.time, money: s.money, done, tasks: s.tasks.length, ending: s.ending } satisfies Info, s, pose, snow: field.pack() })); return true; } catch { return false; }
}
export function load(field: SnowField): { s: Save; pose: Pose } | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(slot)) ?? 'null');
    if (!d || !field.unpack(d.snow)) return;
    return { s: { ...newSave(), ...d.s }, pose: d.pose };
  } catch { return; }
}
export function info(n: number): Info | undefined { try { return JSON.parse(localStorage.getItem(KEY(n)) ?? 'null')?.info; } catch { return; } }
export function erase(n = slot) { try { localStorage.removeItem(KEY(n)); } catch { /* 略過 */ } }
