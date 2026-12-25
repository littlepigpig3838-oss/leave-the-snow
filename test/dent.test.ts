import test from 'node:test'; import assert from 'node:assert/strict';
import { SnowField } from '../src/snow.ts';
/** 鏟一下、等雪停下來，回傳坑中心比四周低多少。 */
function dent(width: number, stroke: number, bite: number, fps: number, depth = 0.46) {
  const f = new SnowField({ x0: -3, z0: -3, x1: 3, z1: 3, cell: 0.07, zoneAt: () => 0, depthOf: () => depth }); f.reset(1);
  const floor = f.planFloor(0, 0, 0, 1, stroke, width, bite); f.carve({ x: 0, z: 0, dx: 0, dz: 1, to: stroke, width, floor });
  for (let i = 0; i < fps * 2; i++) f.settle(1 / fps);
  return f.depthAt(1.5, 0) - f.depthAt(0, stroke / 2);
}
test('鏟一下就看得到坑，而且不會被抹平（和畫面張數無關）', () => {
  for (const fps of [30, 60, 144]) { const h = dent(0.34, 0.36, 0.2, fps), s = dent(0.44, 0.78, 0.26, fps); assert.ok(h > 0.17, `徒手 ${fps}: ${h}`); assert.ok(s > 0.23, `雪鏟 ${fps}: ${s}`); }
});
test('同一處鏟三下以內見底，雪不會流回來', () => {
  for (const [w, l, b] of [[0.34, 0.36, 0.2], [0.44, 0.78, 0.26]]) for (const fps of [30, 60, 144]) {
    const f = new SnowField({ x0: -3, z0: -3, x1: 3, z1: 3, cell: 0.07, zoneAt: () => 0, depthOf: () => 0.46 }); f.reset(1);
    let n = 0; while (n < 6 && f.depthAt(0, l / 2) > 0) { n++; f.carve({ x: 0, z: 0, dx: 0, dz: 1, to: l, width: w, floor: f.planFloor(0, 0, 0, 1, l, w, b) }); for (let i = 0; i < fps; i++) f.settle(1 / fps); }
    assert.ok(n <= 3, `寬 ${w}、每秒 ${fps} 張：鏟了 ${n} 下`); for (let i = 0; i < fps * 3; i++) f.settle(1 / fps); assert.equal(f.depthAt(0, l / 2), 0);
  }
});
