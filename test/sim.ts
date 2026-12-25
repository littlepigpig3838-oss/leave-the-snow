/** 模擬玩家：估計各區耗時與升級節奏。用法：node test/sim.ts */
import { Economy, ICE_VALUE, UPGRADES, WET } from '../src/economy.ts';
import { SnowField } from '../src/snow.ts';
import { BOUNDS, ICE, ROOF, ZONES, pileDepth, snowDepth, zoneAt } from '../src/world.ts';
import { CYCLE } from '../src/cycle.ts';

const HUMAN = 1.3; // 真人比機器人多花的時間
export function play(order: number[]) {
  const f = new SnowField({ ...BOUNDS, cell: 0.07, zoneAt, depthOf: (_, x, z) => snowDepth(x, z) }); f.reset(3);
  const e = new Economy(); let t = 0, x = 0, z = 3.5; const log: string[] = [], gaps: number[] = []; let lastBuy = 0;
  const shop = () => {
    for (;;) {
      if (!e.s.shovel) { if (e.level('capacity') === 0 ? !e.buy('capacity') : !e.buyShovel()) return; }
      else {
        const c = UPGRADES.filter(u => u.group !== '徒手' && e.available(u.id) && e.price(u.id) !== undefined).sort((a, b) => e.price(a.id)! - e.price(b.id)!)[0];
        if (!c || !e.buy(c.id)) return;
      }
      gaps.push(t - lastBuy); lastBuy = t;
    }
  };
  for (const id of order) {
    if (id === 5) for (let i = 0; i < 6; i++) { f.heap(5, { x0: ROOF.x(i) - 1.1, x1: ROOF.x(i) + 1.1, z0: -4.7, z1: -1.5 }, (x, z) => pileDepth(i, x, z)); e.s.roof[i] = 4; t += 14; }
    const zn = ZONES[id], t0 = t; let t90 = 0, n = 0;
    for (;;) {
      if (n++ % 10 === 0) {
        const r = e.progress(id, f.ratios()[id]);
        if (id === 3 && r.includes(1)) { t += ICE.length * 7; e.s.money += ICE.length * ICE_VALUE * e.priceMul; e.s.earned += ICE.length * ICE_VALUE * e.priceMul; }
        if (r.includes(0)) t90 = t;
        if (r.includes(1) || n > 6000) break;
      }
      const name = e.s.shovel ? 'shovel' : 'hands', s = { ...CYCLE[name], ...e.tool(name) }, walk = 0.87 * e.walk;
      if (e.full) {
        const d = Math.max(0, Math.hypot(x - (zn.bin ?? ZONES[0].bin!).x, z - (zn.bin ?? ZONES[0].bin!).z) - 1.6);
        t += (2 * d / walk + 0.9) * HUMAN; e.dump(1e9); shop(); continue;
      }
      let best = 1e9, bx = 0, bz = 0;
      for (let j = 0; j < f.nz; j += 3) for (let i = 0; i < f.nx; i += 3) {
        const k = j * f.nx + i; if (f.zone[k] !== id || f.depth[k] < 0.012) continue;
        const px = f.x0 + i * f.cell, pz = f.z0 + j * f.cell, q = Math.hypot(px - x, pz - z);
        if (q < best) { best = q; bx = px; bz = pz; }
      }
      if (best === 1e9) break;
      const dx = best > 0.01 ? (bx - x) / best : 0, dz = best > 0.01 ? (bz - z) / best : 1;
      const move = Math.max(0, best - 1.1); x += dx * move; z += dz * move;
      const sx = bx - dx * 0.1, sz = bz - dz * 0.1;
      const floor = f.planFloor(sx, sz, dx, dz, s.stroke, s.width, s.bite);
      const v = f.carve({ x: sx, z: sz, dx, dz, to: s.stroke, width: s.width, floor });
      for (let q = 0; q < 6; q++) f.settle(0.1);
      if (id === 5) { e.collect(v, id); t += (move / walk + v / e.value('suction') + 0.15) * HUMAN; continue; } // 用吹雪機
      e.collect(v, id);
      t += (move / walk + (s.reach + s.push + s.lift * 1.2 + s.toss * 1.2 + s.back) / (s.speed * (zn.wet ? WET.speed : 1))) * HUMAN;
    }
    e.dump(1e9); shop();
    log.push(`${zn.name} 50%=${((t90 - t0) / 60).toFixed(1)}分 完成=${((t - t0) / 60).toFixed(1)}分`);
  }
  gaps.sort((a, b) => a - b);
  return `${log.join('｜')}｜共 ${(t / 60).toFixed(1)} 分，賺 $${e.s.earned.toFixed(0)}，剩 $${e.s.money.toFixed(0)}，買 ${gaps.length} 次，最長間隔 ${(gaps.at(-1)! / 60).toFixed(1)} 分｜${JSON.stringify(e.s.levels)}`;
}
if (import.meta.main) for (const o of [[0, 1, 2, 3, 4, 5], [2, 1, 0, 4, 3, 5]]) console.log(play(o));
