import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnowField } from '../src/snow.ts';

const dig = (f: SnowField, x = 0, z = 0) => {
  const floor = f.planFloor(x, z, 0, 1, 0.75, 0.44, 0.2);
  let v = 0;
  for (let a = 0; a < 10; a++) v += f.carve({ x, z, dx: 0, dz: 1, to: (a + 1) * 0.075, width: 0.44, floor });
  return v;
};

test('鏟出的量等於雪地減少的量', () => {
  const f = new SnowField(); f.reset(1);
  const before = f.total(), v = dig(f);
  assert.ok(v > 20, `volume ${v}`);
  assert.ok(Math.abs(before - f.total() - v) < before * 1e-4);
});
test('崩落不增減總量', () => {
  const f = new SnowField(); f.reset(1); dig(f);
  const t = f.total();
  for (let i = 0; i < 60; i++) f.settle(1 / 60);
  assert.ok(Math.abs(f.total() - t) < t * 1e-4);
});
test('同一處鏟幾下就見底，且不會被雪滑回', () => {
  const f = new SnowField(); f.reset(1);
  let strokes = 0;
  while (f.depthAt(0, 0.4) > 0 && strokes < 10) { dig(f); strokes++; for (let i = 0; i < 40; i++) f.settle(1 / 60); }
  assert.ok(strokes >= 2 && strokes <= 3, `strokes ${strokes}`);
  for (let i = 0; i < 120; i++) f.settle(1 / 60);
  assert.equal(f.depthAt(0, 0.4), 0);
  assert.ok(f.clearedRatio(0) > 0.001);
});
test('場地邊緣不會出錯', () => {
  const f = new SnowField(); dig(f, 7, 7); dig(f, -7, -7); f.stamp(7, -7, 1, 0); f.settle(0.1);
  assert.ok(f.depth.every(v => Number.isFinite(v) && v >= -0.25));
});
test('孤立的碎雪會垮掉，大片雪不會', () => {
  const f = new SnowField(); f.reset(1);
  const cut = (x: number, z: number, to: number, width: number) => f.carve({ x, z, dx: 0, dz: 1, to, width, floor: 0 });
  cut(-0.45, -1, 2, 0.44); cut(0.2, -1, 2, 0.6); // 中間留一道窄雪脊
  assert.ok(f.depthAt(-0.17, 0) > 0);
  for (let i = 0; i < 60; i++) f.settle(1 / 60);
  assert.equal(f.depthAt(-0.17, 0), 0);
  assert.ok(f.depthAt(2, 0) > 0.2);
});
