import test from 'node:test'; import assert from 'node:assert/strict';
import { TASKS } from '../src/tasks.ts';
import { EXIT, opened, slide, walkable, zoneAt } from '../src/world.ts';
const S = 0.1, id = (i: number, j: number) => i * 1000 + j;
function flood() {
  const seen = new Set<number>(), q: [number, number][] = [[0, 10]]; seen.add(id(0, 10));
  while (q.length) { const [i, j] = q.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const m = i + a, n = j + b; if (!seen.has(id(m, n)) && walkable(m * S, n * S)) { seen.add(id(m, n)); q.push([m, n]); } } }
  return seen;
}
test('沒有結界：全部開放後，每一格雪都走得到鏟得到', () => {
  for (const z of [3, 4, 5]) opened.add(z);
  const seen = flood(), bad: string[] = [];
  for (let x = -15; x < 13; x += 0.2) for (let z = -20; z < 15; z += 0.2) {
    const k = zoneAt(x, z); if (k < 0 || k === 7) continue; let ok = false;
    for (let a = -9; a <= 9 && !ok; a++) for (let b = -9; b <= 9; b++) if (a * a + b * b <= 81 && seen.has(id(Math.round(x / S) + a, Math.round(z / S) + b))) { ok = true; break; }
    if (!ok) bad.push(`${x.toFixed(1)},${z.toFixed(1)}`);
  }
  assert.deepEqual(bad, []);
  assert.ok(seen.has(id(Math.round(EXIT.x / S), Math.round(8.6 / S))), '走得到大門');
  for (const t of TASKS) for (const p of [t.a, t.b]) { let d = 9; for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) if (seen.has(id(Math.round(p[0] / S) + a, Math.round(p[1] / S) + b))) d = Math.min(d, Math.hypot(a, b) * S); if (t.id !== 5 && t.id !== 3) assert.ok(d < 0.9, `${t.title} ${d}`); }
});
test('沿著牆斜走會滑過去，不會卡住', () => { let p = { x: -2.4, z: -4.5 }; for (let i = 0; i < 200; i++) p = slide(p.x, p.z, 0.03, -0.03); assert.ok(p.x > -1.6, `${p.x}`); });
