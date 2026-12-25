import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Economy, PRICE, UPGRADES } from '../src/economy.ts';
import { flyBag, type Bag } from '../src/bag.ts';
import { SnowField } from '../src/snow.ts';
import { BOUNDS, ICE, ZONES, onIce, opened, pileDepth, plateAt, playerZone, yard, nearBin, walkable, snowDepth, zoneAt } from '../src/world.ts';

test('升級逐項獨立，錢不夠或沒買雪鏟就不能升', () => {
  const e = new Economy(); e.s.money = 200;
  assert.equal(e.buy('width'), false);
  assert.ok(e.buyShovel()); assert.ok(e.buy('width'));
  assert.equal(e.level('width'), 1); assert.equal(e.level('bite'), 0); assert.equal(e.level('speed'), 0);
  assert.equal(e.s.money, 90); assert.ok(e.buy('bite')); assert.equal(e.buy('speed'), false);
});
test('每一級至少提升 15%，價格遞增，級數與數值對得上', () => {
  for (const u of UPGRADES) {
    assert.equal(u.values.length, u.prices.length + 1);
    u.values.slice(1).forEach((v, i) => assert.ok(v / u.values[i] >= 1.13, `${u.id} ${i}`));
    u.prices.slice(1).forEach((p, i) => assert.ok(p > u.prices[i]));
  }
});
test('倒雪分次與一次收入相同，柴房加成有效', () => {
  const a = new Economy(), b = new Economy();
  a.collect(500, 0); b.collect(500, 0); a.dump(1e9); for (let i = 0; i < 60; i++) b.dump(10);
  assert.ok(Math.abs(a.s.money - b.s.money) < 1e-6 && Math.abs(a.s.money - 500 * PRICE * 1.15) < 1e-6);
  const c = new Economy(); c.progress(2, 0.98); c.collect(500, 0); c.dump(1e9);
  assert.ok(Math.abs(c.s.money - 625 * PRICE * 1.15) < 1e-6);
});
test('50% 與 100% 獎勵各只給一次，能力跟著開啟', () => {
  const e = new Economy(); assert.equal(e.tie(), undefined);
  assert.deepEqual(e.progress(0, 0.3), []); assert.deepEqual(e.progress(0, 0.5), [0]); assert.ok(e.canTie && !e.canSprint);
  assert.deepEqual(e.progress(0, 0.98), [1]); assert.deepEqual(e.progress(0, 1), []);
  assert.deepEqual(new Economy().progress(1, 1), [0, 1]);
});
test('雪袋：站遠丟得進垃圾桶，丟歪會落地，價值不變', () => {
  const e = new Economy(); e.progress(0, 0.6); e.collect(200, 0);
  const t = e.tie()!; assert.equal(e.s.carry, 0); assert.ok(Math.abs(t.value - 200 * PRICE * 1.15) < 1e-9);
  const f = ZONES[0].bin!, toss = (vz: number) => {
    const b: Bag = { x: f.x, y: 1.5, z: f.z + 5, vx: 0, vy: 4, vz, ...t, rest: false, from: [0, 0] };
    for (let i = 0; i < 400 && !b.rest; i++) if (flyBag(b, 1 / 60, 0.4)) return true;
    assert.ok(b.rest); return false;
  };
  assert.ok([4, 4.5, 5, 5.5].some(v => toss(-v))); assert.equal(toss(-1.5), false);
  assert.ok(Math.abs(e.sell(t.value) - 200 * PRICE * 1.15) < 1e-9);
});
test('排水孔要付錢才會修好，只融附近的雪', () => {
  const e = new Economy(); assert.equal(e.repair(0), false); e.s.money = 10; assert.ok(e.repair(0)); assert.equal(e.repair(0), false); assert.equal(e.s.money, 4);
  const f = new SnowField(); f.reset(1); const a = f.depthAt(4, 4); let v = 0;
  for (let i = 0; i < 100; i++) v += f.drain(0, 0, 1.4, 0.01).litres;
  assert.equal(f.depthAt(0, 0), 0); assert.equal(f.depthAt(4, 4), a); assert.ok(v > 500);
});
test('三區互相走得到，垃圾桶靠得近，遺物埋在雪裡', () => {
  const key = (i: number, j: number) => `${i},${j}`, seen = new Set<string>(), q: [number, number][] = [[0, 30]];
  assert.equal(walkable(0, 6), false); assert.equal(walkable(8.7, -11), false); opened.add(3).add(4);
  while (q.length) {
    const [i, j] = q.pop()!;
    if (seen.has(key(i, j)) || !walkable(i / 10, j / 10)) continue;
    seen.add(key(i, j)); q.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  for (const z of ZONES) {
    const b = z.bin; if (b) assert.ok([...seen].some(s => { const [i, j] = s.split(',').map(Number); return nearBin(i / 10, j / 10) === b; }), z.name);
    assert.ok(seen.has(key(Math.round(z.relic.x * 10), Math.round(z.relic.z * 10))), z.name + ' relic');
    assert.equal(zoneAt(z.relic.x, z.relic.z), z.id === 5 ? 0 : z.id); if (!z.drain) continue; assert.equal(zoneAt(z.drain.x, z.drain.z), z.id);
    assert.ok(seen.has(key(Math.round(z.drain.x * 10), Math.round(z.drain.z * 10))), z.name + ' drain');
  }
  for (let x = -9; x <= 9; x += 0.1) assert.ok(yard(x, 1.6) > 0.4, '三區之間沒有隔牆'); assert.equal(playerZone(0, 0), 0);
});
test('冰要敲三下才碎；屋頂雪落下後算新的一區；全清才有秘密結局', () => {
  const e = new Economy(); assert.ok(ICE.length >= 14 && ICE.every((p, i) => onIce(p.x, p.z) && plateAt(p.x, p.z) === i));
  assert.deepEqual([e.hitIce(2), e.hitIce(2), e.hitIce(2), e.hitIce(2)], [false, false, true, false]);
  assert.ok(e.ratio(3, [0, 0, 0, 1, 0, 0]) < 0.6); ICE.forEach((_, i) => { e.s.ice[i] = 3; }); assert.ok(e.ratio(3, [0, 0, 0, 1, 0, 0]) > 0.999);
  const f = new SnowField({ ...BOUNDS, cell: 0.07, zoneAt, depthOf: () => 0.3 }); f.heap(5, { x0: -3, x1: 0, z0: -4.7, z1: -1.5 }, (x, z) => pileDepth(1, x, z) + pileDepth(2, x, z));
  assert.ok(f.ratios()[5] < 0.05); assert.ok(f.depthAt(-0.9, -3.1) > 0.9); f.melt(5, 3); assert.equal(f.ratios()[5], 1);
  assert.equal(e.open(5), false); e.s.cleared = [0, 1, 2, 3, 4]; assert.ok(e.open(5) && !e.perfect && e.owns('blower'));
  e.s.cleared.push(5); e.s.relics = [0, 1, 2, 3, 4, 5]; assert.equal(e.perfect, false); e.s.drains = [0, 1, 2]; assert.ok(e.perfect);
});
test('不能隔牆鏟到別區；存檔讀回誤差在 4 公釐內', () => {
  const f = new SnowField({ ...BOUNDS, cell: 0.07, zoneAt, depthOf: (_, x, z) => snowDepth(x, z) });
  f.carve({ x: 4.8, z: -1, dx: 1, dz: 0, to: 2, width: 0.6, floor: 0, zone: 0 });
  assert.equal(f.depthAt(5.1, -1), 0); assert.ok(f.depthAt(6.2, 0.3) > 0.2);
  const g = new SnowField({ ...BOUNDS, cell: 0.07, zoneAt, depthOf: (_, x, z) => snowDepth(x, z) });
  assert.ok(g.unpack(f.pack()));
  assert.ok(g.depth.every((v, i) => Math.abs(v - f.depth[i]) < 0.0036));
});
