/** 綁好的雪袋：拋物線、落地、撞牆（純邏輯）。 */
import { BINS, BIN_R, walkable } from './world.ts';
export interface Bag { x: number; y: number; z: number; vx: number; vy: number; vz: number; litres: number; value: number; rest: boolean; from: [number, number] }

/** 推進一步；丟進垃圾桶時回傳 true。 */
export function flyBag(b: Bag, dt: number, ground: number): boolean {
  if (b.rest) return false;
  b.vy -= 9.8 * dt;
  const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
  b.y += b.vy * dt;
  for (const f of BINS) if (b.vy < 0 && b.y < 1.35 && b.y > 0.3 && Math.hypot(nx - f.x, nz - f.z) < BIN_R + 0.25) return true;
  // 矮牆與物件高約 1 公尺，飛得夠高才過得去
  if (b.y > 1.15 || walkable(nx, nz)) { b.x = nx; b.z = nz; } else { b.vx *= -0.25; b.vz *= -0.25; }
  if (b.y <= ground) {
    b.y = ground;
    if (b.vy < -2) { b.vy *= -0.18; b.vx *= 0.35; b.vz *= 0.35; } else { b.vx = b.vy = b.vz = 0; b.rest = true; }
  }
  return false;
}
