import * as THREE from 'three';
import { Post } from './post.ts';
import { Assets } from './assets.ts';
import { SnowField } from './snow.ts';
import { SnowMesh, buildWorld } from './scene.ts';
import { Particles, clod } from './particles.ts';
import { Sound } from './audio.ts';
import { Tools } from './tools.ts';
import { save as saveSettings, tuning } from './tuning.ts';
import { TASKS, roofDown } from './tasks.ts';
import { actionOf, binds, key, readPad, type Action } from './input.ts';
import { check, got } from './awards.ts';
import * as menus from './menu.ts';
import { Economy, HITS, ICE_VALUE, PICK_PRICE, PRICE, SHOVEL_PRICE, UPGRADES, newSave, shown, type ToolName } from './economy.ts';
import { BINS, BIN_R, BOUNDS, EXIT, ICE, LAST, ROOF, ZONES, lastDepth, opened, pileDepth, plateAt, nearBin, playerZone, walkable, slide, outer, snowDepth, zoneAt } from './world.ts';
import { flyBag, type Bag } from './bag.ts';
import { load, store } from './store.ts';
import { $, award, clockText, drawBook, drawHud, toast, total, type Objective, type Tab } from './ui.ts';

const sound = new Sound(), A = new Assets();
let onSettings = () => { sound.setVolume(tuning); };
const fail = (t: string): never => { $('loadtext').textContent = t; throw new Error(t); };
try { await A.load(f => { $('loadbar').style.width = `${f * 100}%`; $('loadtext').textContent = `載入中 ${Math.round(f * 100)}%`; }); } catch (e) { console.error(e); fail('素材載入失敗，請重新整理再試一次。'); }

let renderer!: THREE.WebGLRenderer;
try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); } catch { fail('這台電腦的顯示卡不支援 WebGL 2，或瀏覽器關閉了硬體加速，沒辦法執行遊戲。'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.5;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(72, 1, 0.04, 400); cam.rotation.order = 'YXZ';

const field = new SnowField({ ...BOUNDS, cell: 0.07, zoneAt, depthOf: (_, x, z) => snowDepth(x, z), calm: (x, z) => Math.min(1, Math.max(0, outer(x, z) - 0.05)), home: playerZone });
const saved = load(field), eco = new Economy(saved?.s ?? newSave());
const snow = new SnowMesh(field, A.tex.snow_02), world = buildWorld(scene, A), fx = new Particles(scene, A.tex.snow_02); scene.add(snow.mesh);
const player = { ...(saved?.pose ?? { x: 0.6, z: 3.5, yaw: 0.12 }), pitch: -0.45, y: 2, vx: 0, vz: 0, vy: 0, air: 0, walk: 0 };

let scale = 1; // 動態解析度
const post = new Post();
function resize() {
  const hi = tuning.quality === 1; fx.setDensity(hi);
  const pr = Math.max(0.6, Math.min(devicePixelRatio, hi ? 1.25 : 1) * scale); renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); post.setSize(renderer.domElement.width, renderer.domElement.height);
  cam.aspect = innerWidth / innerHeight; cam.fov = tuning.fov; cam.updateProjectionMatrix(); fx.setPixels(innerHeight * pr, tuning.fov);
}
addEventListener('resize', resize); resize(); onSettings = () => { sound.setVolume(tuning); scale = 1; resize(); $('fps').hidden = !tuning.fps; }; $('fps').hidden = !tuning.fps;

let playing = false, menu = false, tab: Tab = 'goals', held = false, side = 1, startedAt = 0, nagged = -9, time = 0, tying = -1, leaving = false;
let shownZone = playerZone(player.x, player.z), zoneT = 0, avg = 0.016, calm = -2;
let running = false, taskT = 0, ending = false;
let coins = 0, coinT = 0, saveT = 0, ratioT = 0, hudT = 0, drainT = 0, sway = 0;
let carried: { litres: number; value: number } | undefined;
// 讀檔後還原：開放的門、碎冰、落下的屋頂雪
const pile = (i: number, add: boolean) => field.heap(5, { x0: ROOF.x(i) - 1.1, x1: ROOF.x(i) + 1.1, z0: -4.7, z1: -1.5 }, (x, z) => pileDepth(i, x, z), add);
const lastPile = (add: boolean) => field.heap(6, { x0: LAST.x - 1, x1: LAST.x + 1, z0: LAST.z - 0.7, z1: LAST.z + 0.7 }, lastDepth, add);
eco.s.roof.forEach((v, i) => { if (v >= HITS.roof) pile(i, false); }); if (eco.s.last === 1) lastPile(false);
let snowRatio = field.ratios();
const ratio = ZONES.map(z => (eco.open(z.id) ? eco.ratio(z.id, snowRatio) : 0)), melting = new Set<number>(eco.s.cleared), keys = new Set<string>();
const bags: { b: Bag; o: THREE.Object3D }[] = [];
function addBag(b: Bag) { const o = A.spawn('trashbag', b.rest ? 0.6 : 0); o.scale.setScalar(0.8); o.rotation.y = b.x * 7; o.position.set(b.x, b.y, b.z); scene.add(o); bags.push({ b, o }); }
for (const q of eco.s.bags) addBag({ ...q, y: field.depthAt(q.x, q.z), vx: 0, vy: 0, vz: 0, rest: true, from: [q.x, q.z] });

const tools = new Tools(scene, A, field, fx, sound, cam, {
  stats: n => eco.tool(n), owned: n => eco.owns(n),
  ready: () => { if (!eco.full) return true; if (time - nagged > 1.2) { nagged = time; sound.deny(); } return false; },
  zone: () => -1, wet: (x, z) => !!ZONES[field.zoneOf(x, z)]?.wet,
  collect: (v, x, z) => { const q = field.zoneOf(x, z); eco.collect(v, q < 0 || q > 5 ? playerZone(player.x, player.z) : q); },
  strike, blower: () => ({ rate: eco.value('suction'), width: eco.value('blowWidth') }),
});
const restyle = () => tools.restyle(eco.level('speed'), eco.level('bite'));
restyle(); if (eco.s.shovel) tools.select('shovel');
for (const id of eco.s.cleared) world.openGate(id, true);
for (const id of eco.s.drains) world.fixDrain(id);
const iceDone = (i: number) => (eco.s.ice[i] ?? 0) >= HITS.ice, relicPlate = plateAt(ZONES[3].relic.x, ZONES[3].relic.z), relicRoof = 2;
/** 冰下與屋頂上的遺物，要先敲開才會出現。 */
const relicReady = (id: number) => (id === 3 ? iceDone(relicPlate) : id === 5 ? eco.s.roof[relicRoof] >= HITS.roof : true);
const showRelics = () => world.relics.forEach((r, i) => { r.visible = !eco.s.relics.includes(i) && relicReady(i); });
showRelics(); ICE.forEach((_, i) => world.setIce(i, (eco.s.ice[i] ?? 0) / HITS.ice));
for (const z of ZONES) if (eco.open(z.id)) opened.add(z.id);
if (eco.open(5)) world.crackRoof();
eco.s.roof.forEach((v, i) => { if (v >= HITS.roof) world.dropRoof(i, true); else world.setRoof(i, v / HITS.roof); });
for (const id of eco.s.tasks) world.wake(id);
if (eco.s.last) world.showLast(true); if (eco.s.ending === 2) { fx.calm = 0; world.dawn = 1; }
fx.thick = world.smoke;

/** 破冰斧敲下去：先看屋簷，再看腳前的冰。 */
function strike(): boolean {
  const p = cam.position, d = cam.getWorldDirection(new THREE.Vector3()), t = (ROOF.eaveZ - p.z) / d.z, q = p.clone().addScaledVector(d, t);
  if (d.z < 0 && t < 2.8 && q.y > 2 && q.y < 3.8 && Math.abs(q.x) < 5.7) {
    if (!eco.open(5)) { sound.crack(false); toast('屋頂的雪凍得很實', '等池塘和溫室都清完再說。', 2200); return true; }
    const i = Math.max(0, Math.min(ROOF.n - 1, Math.round((q.x + 4.65) / ROOF.w))); if (eco.s.roof[i] >= HITS.roof) return false;
    const fell = eco.hitRoof(i); world.setRoof(i, eco.s.roof[i] / HITS.roof); sound.crack(fell); fx.spray(q, new THREE.Vector3(0, -0.4, 1.4), 22, 1.4, 0.05, 1.2);
    if (fell) { sound.rumble(); world.dropRoof(i, false, () => land(i)); toast('退後！', '屋頂的雪要下來了。', 1500); goals(); }
    return true;
  }
  const g = -(p.y - 0.06) / d.y; if (d.y >= 0 || g > 3.2) return false; const x = p.x + d.x * g, z = p.z + d.z * g, hit = plateAt(x, z); if (hit < 0) { if (field.depthAt(x, z) < 0.05) sound.clank(); return false; }
  if (field.depthAt(x, z) > 0.06) { toast('冰還埋在雪裡', '先把上面的雪鏟開。', 1600); return false; }
  const reach = eco.value('pickRange'); let any = false, broke = 0;
  ICE.forEach((c, i) => {
    if (iceDone(i) || (i !== hit && Math.hypot(c.x - x, c.z - z) > reach) || field.depthAt(c.x, c.z) > 0.1) return; any = true;
    if (eco.hitIce(i)) { broke++; eco.sell(ICE_VALUE); fx.spray(new THREE.Vector3(c.x, 0.1, c.z), new THREE.Vector3(0, 2.2, 0), 26, 2.6, 0.06, 0.8); }
    world.setIce(i, eco.s.ice[i] / HITS.ice);
  });
  if (any) { sound.crack(broke > 0); fx.spray(new THREE.Vector3(x, 0.08, z), new THREE.Vector3(0, 1.6, 0), 8, 1.8, 0.025, 0.1); } if (broke) { sound.coin(6); showRelics(); goals(); }
  return any;
}
/** 屋頂的雪落進前院。 */
function land(i: number) {
  snow.refresh(pile(i, true)); sound.thud(); tools.kick.y -= 0.06 * tuning.kick; tools.kick.z += 0.03 * tuning.kick; showRelics();
  for (let k = 0; k < 16; k++) fx.puff(new THREE.Vector3(ROOF.x(i) + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 0.6, -3.1 + (Math.random() - 0.5) * 2), new THREE.Vector3((Math.random() - 0.5) * 3, 0.8 + Math.random(), 1.2 + Math.random() * 2), 0.9);
  fx.spray(new THREE.Vector3(ROOF.x(i), 0.9, -3), new THREE.Vector3(0, 2, 1.4), 90, 3.4, 0.09, 1.8); save();
}

/** 滾雪球：往前走就會推著它，越滾越大。 */
let ball: { x: number; z: number; r: number; litres: number; value: number } | undefined, rollT = 0;
const ballMesh = new THREE.Mesh(clod(14, 0.05), new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.9 })); ballMesh.castShadow = ballMesh.receiveShadow = true; ballMesh.visible = false; scene.add(ballMesh);
const ballSize = (l: number) => Math.max(0.2, Math.min(0.62, Math.cbrt(l / 1000 * 3 / (4 * Math.PI))));
function makeBall() {
  if (!eco.canSprint) { toast('還不會滾雪球', '先把車道清到一半。', 1800); return; } if (ball || carried) return;
  const x = player.x - Math.sin(player.yaw) * 0.85, z = player.z - Math.cos(player.yaw) * 0.85; if (field.depthAt(x, z) < 0.12 || !walkable(x, z)) { sound.deny(); return; }
  ball = { x, z, r: 0.2, litres: 0, value: 0 }; sound.dig(0.5, 0.2);
}
function rollBall(was: { x: number; z: number }) {
  if (!ball) { ballMesh.visible = false; return; } const b = ball, reach = b.r + 0.36, dx = b.x - player.x, dz = b.z - player.z, d = Math.hypot(dx, dz) || 1e-3;
  if (d < reach) {
    const ux = dx / d, uz = dz / d, m = reach - d, nx = b.x + ux * m, nz = b.z + uz * m;
    const bin = BINS.some(q => Math.hypot(nx - q.x, nz - q.z) < BIN_R + b.r + 0.2);
    if (!bin && !walkable(nx, nz, Math.max(0.25, b.r * 0.8))) { player.x = was.x; player.z = was.z; } else {
      const v = b.litres < 800 ? field.carve({ x: b.x, z: b.z, dx: ux, dz: uz, to: Math.max(m, 0.08), width: b.r * 1.5, floor: 0 }) : 0;
      if (v > 0) { b.litres += v; b.value += v * PRICE * 1.25 * (ZONES[field.zoneOf(nx, nz)]?.price ?? 1); eco.s.dug += v; b.r = ballSize(b.litres); }
      b.x = nx; b.z = nz; ballMesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(uz, 0, -ux), m / b.r)); if ((rollT += m) > 0.35) { rollT = 0; sound.roll(b.r * 1.6); }
    }
    if (bin) { eco.sell(b.value); sound.thud(); sound.coin(10); for (let i = 0; i < 9; i++) fx.puff(new THREE.Vector3(nx, 0.8, nz), new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2), 0.6); fx.spray(new THREE.Vector3(nx, 0.8, nz), new THREE.Vector3(0, 1.8, 0), 60, 2.4, 0.07, 0.6); ball = undefined; eco.s.balls++; goals(); ballMesh.visible = false; return; }
  }
  ballMesh.visible = true; ballMesh.scale.setScalar(b.r); ballMesh.position.set(b.x, b.r * 0.94, b.z);
}

/** 結局：普通結局可以繼續玩；秘密結局之後雪就停了。 */
function finish(kind: 1 | 2) {
  if (ending) return; ending = true; eco.s.ending = Math.max(eco.s.ending, kind); goals(); save(); sound.chime(); if (kind === 2) { fx.calm = 0; world.dawn = 1; }
  const stats = `\n\n${clockText(eco.s.time)}，${Math.round(eco.s.dug).toLocaleString()} 公升的雪，${eco.s.tasks.length} 盞燈，${eco.s.relics.length} 件被留下的東西。`;
  paper(kind === 2 ? '雪停了' : '工錢結清', (kind === 2
    ? '最後一塊雪底下，是一雙和你一樣的手套，旁邊放著一碗還冒著熱氣的湯。\n\n信上寫著：「雪清完了，進來吧。湯還熱著。」\n\n你抬起頭。老宅的門開了一條縫，燈光落在乾乾淨淨的石板路上。這一次，你沒有再拿起鏟子。'
    : `你把鏟子靠回牆邊，數了數信封裡的 $${Math.floor(eco.s.money).toLocaleString()}，走出大門。身後，雪又開始下了。\n\n隔年冬天，信箱裡躺著一封信：「請在天亮前把雪清完。」\n\n你認得那個筆跡。${eco.perfect ? '' : '\n\n（雪下還有沒找到的東西，或沒修好的排水孔。）'}`) + stats,
  [['在院子裡再待一會兒', () => { ending = false; resume(); }], ['製作名單', () => { ending = false; toTitle(); menus.show('credits'); }]]);
}
/** 一張紙：開場的信、結局。 */
function paper(title: string, text: string, buttons: [string, () => void][]) {
  menu = true; held = false; keys.clear(); document.exitPointerLock(); $('paperTitle').textContent = title; $('paperText').textContent = text;
  $('paperGo').replaceChildren(...buttons.map(([t, act]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { $('paper').hidden = true; act(); }; return b; })); $('paper').hidden = false; ($('paperGo').firstElementChild as HTMLElement).focus();
}
function resume() { menu = false; startedAt = performance.now(); void lock(); }

function save() {
  eco.s.bags = bags.map(({ b }) => ({ x: b.x, z: b.z, litres: b.litres, value: b.value }));
  if (carried) eco.s.bags.push({ x: player.x, z: player.z, ...carried });
  if (ball) eco.s.bags.push({ x: ball.x, z: ball.z, litres: ball.litres, value: ball.value });
  if (store(eco.s, field, { x: player.x, z: player.z, yaw: player.yaw }, total(ratio))) { hasSave = true; $('saved').classList.add('on'); setTimeout(() => $('saved').classList.remove('on'), 1400); }
}
let hasSave = !!saved;
function setPlaying(v: boolean) {
  playing = v; startedAt = performance.now(); held = false; running = false; tying = -1; keys.clear(); $('screen').hidden = v; $('hud').hidden = !v; $('dot').hidden = !v;
  if (v) { sound.start(); sound.setVolume(tuning); if (!eco.s.time) letter(); } else { save(); menus.show('pause'); }
}
function letter() {
  paper('給鏟雪的人', '老宅的雪又積滿了。\n\n請在天亮前把雪清完，每一桶我都付錢。先從大門開始就好，累了就停一下。\n\n你做完一塊，我就替那裡點一盞燈，這樣你抬頭就知道自己走了多遠。', [['開始鏟雪', resume]]);
}
function toTitle() { if (playing) { save(); playing = false; } menu = false; $('screen').hidden = false; $('hud').hidden = true; $('dot').hidden = true; menus.show('title'); }
/** 瀏覽器不給鎖定滑鼠時，仍可用一般滑鼠移動轉頭。 */
async function lock() { try { await renderer.domElement.requestPointerLock(); } catch { /* 改用未鎖定模式 */ } }
const book = () => drawBook(tab, { eco, field, ratio, player, act: purchase, task: goal.task });
function setMenu(v: boolean) {
  menu = v; held = false; tying = -1; keys.clear(); startedAt = performance.now(); $('menu').hidden = !v;
  if (v) { sound.tie(); book(); document.exitPointerLock(); $('close').focus(); } else void lock();
}
function purchase(id: string) {
  if (id === 'shovel' ? eco.buyShovel() : id === 'pick' ? eco.buyPick() : eco.buy(id)) { sound.buy(); restyle(); if (id === 'shovel' || id === 'pick') tools.select(id); goals(); save(); } else sound.deny();
  book();
}
function goals() { for (const a of check(eco.s)) award(a.name); }

/** 每一塊任務範圍裡的雪格，與目前進度。 */
const patch = TASKS.map(t => field.capsule(t.a, t.b, t.r)), taskP = TASKS.map(t => +eco.s.tasks.includes(t.id)), thaw: number[][] = [];
/** 沒有指定任務時，自動把剩下的雪切成小塊。 */
const SPOT_R = 1.25, SPOT_PAY = [10, 14, 16, 30, 60, 60]; let spot: { zone: number; at: [number, number]; cells: number[]; p: number; left: number } | undefined;
const ready = (zone: number) => eco.open(zone) && (zone !== 5 || roofDown(eco.s.roof, HITS.roof));
let goal: Objective = { title: '', why: '', p: -1 };
function tasksTick() {
  const g = field.thawLoose(0.12); if (g) snow.refresh(g);
  const z = goalZone, on = ready(z) && !eco.s.cleared.includes(z) && !TASKS.some(t => t.zone === z && !eco.s.tasks.includes(t.id));
  if (!on || (spot && spot.zone !== z)) spot = undefined;
  if (spot && (spot.p = field.progress(spot.cells, z)) >= 0.92) { const pay = SPOT_PAY[z]; eco.s.money += pay; eco.s.earned += pay; thaw.push(spot.cells); sound.coin(6); spot = undefined; }
  if (on && !spot) { const n = field.nextSpot(z, player.x, player.z, SPOT_R); if (n) spot = { zone: z, at: [n.x, n.z], cells: field.capsule([n.x, n.z], [n.x, n.z], SPOT_R), p: 0, left: n.left }; }
  for (const t of TASKS) {
    if (eco.s.tasks.includes(t.id) || !ready(t.zone)) continue; taskP[t.id] = eco.s.cleared.includes(t.zone) ? 1 : field.progress(patch[t.id], t.zone); if (taskP[t.id] < 0.94) continue;
    taskP[t.id] = 1; eco.s.tasks.push(t.id); eco.s.money += t.pay; eco.s.earned += t.pay; world.wake(t.id); fx.thick = world.smoke; thaw.push(patch[t.id]); sound.lamp(); if (t.id === 5) setTimeout(() => sound.honk(), 900); toast(`${t.title}　完成`, t.note, 6000); goals(); save();
  }
}
/** 現在該做什麼：先看所在區的任務，再看整區，最後指向下一區。 */
function objective(zone: number): Objective {
  const s = eco.s, next = TASKS.find(t => t.zone === zone && ready(zone) && !s.tasks.includes(t.id)), z = ZONES[zone], mid = (t: typeof TASKS[number]) => ({ x: (t.a[0] + t.b[0]) / 2, z: (t.a[1] + t.b[1]) / 2 });
  if (eco.open(5) && !s.cleared.includes(5) && !ready(5) && (zone === 5 || zone === 0)) { const n = s.roof.filter(v => v >= HITS.roof).length, i = s.roof.findIndex(v => v < HITS.roof); return { title: '敲下屋頂的雪', why: '拿破冰斧，站在屋簷下往上敲。', p: n / ROOF.n, at: { x: ROOF.x(i), z: -4 } }; }
  if (next) return { title: next.title, why: next.why, p: taskP[next.id], pay: next.pay, at: mid(next), task: next.id };
  if (zone === 3 && !s.cleared.includes(3)) {
    const i = ICE.map((c, k) => [iceDone(k) ? 1e9 : Math.hypot(c.x - player.x, c.z - player.z), k]).sort((a, b) => a[0] - b[0])[0], n = ICE.filter((_, k) => iceDone(k)).length;
    if (!s.pick) return { title: '買一把破冰斧', why: `打開日誌（${key('book')}），在升級頁買。`, p: Math.min(1, s.money / PICK_PRICE) };
    if (n < ICE.length) return { title: '敲碎池塘的冰', why: `還剩 ${ICE.length - n} 塊，每塊都能賣錢。`, p: n / ICE.length, at: ICE[i[1]] };
  }
  if (!s.cleared.includes(zone) && spot) return { title: spot.left > 1 ? '清掉這一塊' : '清掉最後這一塊', why: `${z.name}還有大約 ${spot.left} 塊`, p: spot.p, pay: SPOT_PAY[zone], at: { x: spot.at[0], z: spot.at[1] } };
  if (!s.cleared.includes(zone)) return { title: `把${z.name}剩下的雪清完`, why: `清完：${z.rewards[1]}`, p: shown(ratio[zone]) };
  const go = ZONES.filter(q => eco.open(q.id) && !s.cleared.includes(q.id)).map(q => ({ q, at: q.id === 5 ? { x: 0, z: -3 } : q.id === 3 ? { x: 0, z: 5.4 } : q.id === 4 ? { x: 8.7, z: -11 } : q.bin! })).sort((a, b) => Math.hypot(a.at.x - player.x, a.at.z - player.z) - Math.hypot(b.at.x - player.x, b.at.z - player.z))[0];
  if (go) return { title: `去${go.q.name}看看`, why: go.q.trait, p: -1, at: go.at };
  if (s.last === 1) return { title: '最後一塊雪', why: '在前院的石板路旁。', p: snowRatio[6], at: LAST };
  if (s.ending < 2 && !eco.perfect) { const d = ZONES.find(q => q.drain && !s.drains.includes(q.id)), f = ZONES.find(q => !s.relics.includes(q.id)); if (f || d) return { title: '領工錢，或再找找看', why: f ? `${f.name}好像還留著什麼。` : `${d!.name}的排水孔還沒修。`, p: -1, at: f ? f.relic : d!.drain }; }
  return { title: '到大門領工錢', why: '整座老宅都清完了。', p: -1, at: EXIT };
}
let goalZone = 0, stay = 0;
const mv = new THREE.Vector3();
/** 目標標記：看得到就貼在上面，看不到就停在畫面邊緣指路。 */
function drawMark() {
  const m = $('mark'), at = goal.at, t = goal.task !== undefined ? TASKS[goal.task] : undefined; if (!at || !tuning.guide) { m.style.opacity = '0'; return; }
  let far = Math.hypot(at.x - player.x, at.z - player.z); if (t) { const bx = t.b[0] - t.a[0], bz = t.b[1] - t.a[1], h = Math.min(1, Math.max(0, ((player.x - t.a[0]) * bx + (player.z - t.a[1]) * bz) / (bx * bx + bz * bz || 1))); far = Math.hypot(player.x - t.a[0] - bx * h, player.z - t.a[1] - bz * h) - t.r; }
  if (far < 1.3) { m.style.opacity = '0'; return; }
  mv.set(at.x, 1.15, at.z).applyMatrix4(cam.matrixWorldInverse); const back = mv.z > -0.1; mv.applyMatrix4(cam.projectionMatrix); let x = back ? -mv.x : mv.x, y = back ? -1 : mv.y; const X = 1 - 60 / innerWidth, Y = 1 - 70 / innerHeight;
  if (back) x = Math.sign(x || 1) * X; x = Math.max(-X, Math.min(X, x)); y = Math.max(-Y, Math.min(Y, y)); if (back) y = -0.2;
  m.style.opacity = '1'; m.style.transform = `translate(${((x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - y) / 2 * innerHeight).toFixed(1)}px)`; m.lastElementChild!.textContent = `${Math.max(1, Math.round(far))} 公尺`;
}

const reload = () => { leaving = true; location.reload(); };
menus.setup({
  play: () => { setPlaying(true); if (!menu) void lock(); }, toTitle, reload, settings: () => onSettings(), hasSave: () => hasSave,
  unstuck: () => { Object.assign(player, { x: 0.3, z: -2.9, yaw: 0, vx: 0, vz: 0, air: 0 }); setPlaying(true); void lock(); },
  quit: new URLSearchParams(location.search).has('app') ? () => { void fetch('/quit', { method: 'POST' }).finally(() => window.close()); } : undefined,
});
menus.show('title');
if (new URLSearchParams(location.search).has('app')) setInterval(() => void fetch('/ping', { method: 'POST' }).catch(() => undefined), 20000);
addEventListener('pagehide', () => { if (!leaving && eco.s.time > 0) save(); });
$('close').onclick = () => setMenu(false);
$('menu').onclick = e => { if (e.target === $('menu')) setMenu(false); };
document.querySelectorAll<HTMLElement>('#tabs button').forEach(b => { b.onclick = () => { tab = b.dataset.tab as Tab; book(); }; });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing && !menu) setPlaying(false); });
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());

/** 玩家正看著、伸手拿得到的雪袋。 */
function lookedBag() { const d = cam.getWorldDirection(new THREE.Vector3()); return bags.find(({ b }) => { const v = new THREE.Vector3(b.x, b.y + 0.2, b.z).sub(cam.position), l = v.length(); return b.rest && l < 2.4 && v.normalize().dot(d) > 0.86; }); }
function pickBag() { const k = lookedBag(); if (!k || carried || tools.busy) return false; scene.remove(k.o); bags.splice(bags.indexOf(k), 1); carried = { litres: k.b.litres, value: k.b.value }; tools.carrying = true; sound.tie(); return true; }
function throwBag() {
  if (!carried) return; const d = cam.getWorldDirection(new THREE.Vector3()), p = cam.position.clone().addScaledVector(d, 0.5);
  addBag({ x: p.x, y: p.y - 0.35, z: p.z, vx: d.x * 6.2 + player.vx, vy: d.y * 6.2 + 2.1 + Math.max(0, player.vy) * 0.6, vz: d.z * 6.2 + player.vz, ...carried, rest: false, from: [player.x, player.z] });
  carried = undefined; tools.carrying = false; sound.toss(1); tools.kick.x -= 0.02 * tuning.kick;
}
renderer.domElement.addEventListener('mousedown', e => {
  if (!playing || menu) return; if (!document.pointerLockElement) void lock();
  if (e.button === 0) { if (carried) throwBag(); else { held = true; tools.press(); } }
  if (e.button === 2) { mouseTie = true; grab(); }
});
let mouseTie = false;
function grab() { if (carried || pickBag()) return; if (!eco.canTie) toast('還不會綁雪袋', '先把前院清到一半。', 2400); else tying = 0; }
function cycle(d: number) { const own = (['hands', 'shovel', 'pick', 'blower'] as ToolName[]).filter(n => eco.owns(n)), i = own.indexOf(tools.name); tools.select(own[(i + d + own.length) % own.length]); }
addEventListener('mouseup', e => { if (e.button === 0) held = false; if (e.button === 2) { tying = -1; mouseTie = false; } });
addEventListener('blur', () => { held = false; tying = -1; keys.clear(); });
addEventListener('wheel', e => { if (playing && !menu && e.deltaY) cycle(e.deltaY > 0 ? 1 : -1); });
addEventListener('mousemove', e => {
  if (!playing || menu) return;
  // 剛開始或切換鎖定時，瀏覽器會送出一次巨大位移，不該甩動視角
  if (performance.now() - startedAt < 150 || Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
  const k = 0.0021 * tuning.sensitivity; player.yaw -= e.movementX * k; sway = Math.max(-0.1, Math.min(0.1, sway + e.movementX * 0.0006));
  player.pitch = Math.max(-1.45, Math.min(1.2, player.pitch - e.movementY * k * (tuning.invert ? -1 : 1)));
});
const has = (a: Action) => +keys.has(a);
function act(a: Action) {
  if (a === 'jump' && player.air === 0) { player.vy = 3.6; player.air = 0.001; }
  if (a === 't1') tools.select('hands'); if (a === 't2') tools.select('shovel'); if (a === 't3') tools.select('pick'); if (a === 't4') tools.select('blower');
  if (a === 'sprint' && tuning.toggleRun) running = !running; if (a === 'ball') makeBall(); if (a !== 'use') return;
  if (atExit()) { finish(1); return; }
  const z = lookedDrain(); if (z !== undefined) { if (eco.repair(z)) { world.fixDrain(z); sound.clank(); toast('排水孔通了', '旁邊的雪會慢慢融掉，也算你的錢。'); goals(); save(); } else sound.deny(); }
}
function turnPage(d: number) { const T: Tab[] = ['goals', 'upgrades', 'found', 'keys']; tab = T[(T.indexOf(tab) + d + 4) % 4]; book(); }
/** 目前畫面上能按的東西，供方向鍵與手把移動焦點。 */
function focusMove(d: number) {
  const box = !$('paper').hidden ? $('paper') : !$('menu').hidden ? $('book') : $('screen'), b = [...box.querySelectorAll<HTMLElement>('button:not(:disabled),input')].filter(e => e.offsetParent && !e.closest('#tabs')), i = b.indexOf(document.activeElement as HTMLElement);
  b[(i + d + b.length) % b.length]?.focus();
}
addEventListener('keydown', e => {
  if (menus.isWaiting()) return; const a = actionOf(e.code), slider = (document.activeElement as HTMLInputElement | null)?.type === 'range';
  if (!playing || menu) {
    const dy = +(e.code === 'ArrowDown') - +(e.code === 'ArrowUp'), dx = +(e.code === 'ArrowRight') - +(e.code === 'ArrowLeft');
    if (dy) { e.preventDefault(); focusMove(dy); } if (dx && !$('menu').hidden) turnPage(dx); else if (dx && !slider) focusMove(dx);
    if (!$('menu').hidden) { if (a === 'book' || e.code === 'Escape') { e.preventDefault(); if (!e.repeat) setMenu(false); } } else if (e.code === 'Escape' && !playing && !e.repeat) menus.back();
    return;
  }
  if (e.code === 'Escape') { if (!document.pointerLockElement) setPlaying(false); return; } if (!a) return; e.preventDefault(); if (e.repeat) return;
  if (a === 'book') { setMenu(true); return; } keys.add(a); act(a);
});
addEventListener('keyup', e => { const a = actionOf(e.code); if (a) keys.delete(a); });
let pad: ReturnType<typeof readPad>, stickT = 0, padDig = false;
/** 手把：左搖桿走、右搖桿看，RT 鏟、LT 綁袋，A 跳、X 互動、B 雪球、Y 日誌，LB／RB 換工具，Start 暫停。 */
function padTick(dt: number) {
  pad = readPad(); if (!pad) return; const { held: h, hit } = pad;
  if (!playing || menu) {
    stickT -= dt; const d = hit.has(13) || (pad.y > 0.6 && stickT <= 0) ? 1 : hit.has(12) || (pad.y < -0.6 && stickT <= 0) ? -1 : 0; if (d) { stickT = 0.22; focusMove(d); }
    const f = document.activeElement as HTMLInputElement | null, dx = +hit.has(15) - +hit.has(14); if (dx && f?.type === 'range') { f.value = `${+f.value + dx * +f.step}`; f.dispatchEvent(new Event('input')); } else if (dx) focusMove(dx);
    if (hit.has(0)) f?.click(); if (!$('menu').hidden) { if (hit.has(1) || hit.has(3)) setMenu(false); else if (hit.has(5)) turnPage(1); else if (hit.has(4)) turnPage(-1); } else if (!playing && (hit.has(1) || hit.has(9))) menus.back(); return;
  }
  const k = 2.6 * tuning.sensitivity * dt; player.yaw -= pad.lx * k; player.pitch = Math.max(-1.45, Math.min(1.2, player.pitch - pad.ly * k * 0.7 * (tuning.invert ? -1 : 1)));
  if (hit.has(7)) { if (carried) throwBag(); else { held = true; padDig = true; tools.press(); } } else if (padDig && !h.has(7)) { held = false; padDig = false; }
  if (hit.has(6)) grab(); else if (tying >= 0 && !h.has(6) && !mouseTie) tying = -1;
  if (hit.has(0)) act('jump'); if (hit.has(2)) act('use'); if (hit.has(1)) act('ball'); if (hit.has(10)) running = !running; if (hit.has(5)) cycle(1); if (hit.has(4)) cycle(-1); if (hit.has(3)) setMenu(true); if (hit.has(9)) setPlaying(false);
}
const atExit = () => eco.s.cleared.length === ZONES.length && playerZone(player.x, player.z) === 1 && player.z > 8;
function lookedDrain(): number | undefined { return ZONES.find(z => z.drain && !eco.s.drains.includes(z.id) && Math.hypot(player.x - z.drain.x, player.z - z.drain.z) < 1.8 && field.depthAt(z.drain.x, z.drain.z) < 0.02)?.id; }

function milestones() {
  snowRatio = field.ratios();
  for (const z of ZONES) {
    if (!eco.open(z.id)) continue; ratio[z.id] = eco.ratio(z.id, snowRatio); if (eco.s.cleared.includes(z.id)) continue;
    for (const m of eco.progress(z.id, ratio[z.id])) {
      sound.chime(); toast(m ? `${z.name}清完了` : `${z.name}清了一半`, z.rewards[m] + (m && z.id < 2 ? '開了' : ''), 4500);
      if (!m && z.id === 3) eco.s.money += 300; if (!m && z.id === 5) eco.s.money += 500;
      if (m) {
        world.openGate(z.id); melting.add(z.id); if (z.id === 4) tools.select('blower');
        for (const q of ZONES) if (eco.open(q.id) && !opened.has(q.id)) { opened.add(q.id); if (q.id === 5) { world.crackRoof(); sound.rumble(); setTimeout(() => toast('屋頂的雪裂開了', '拿破冰斧，站在屋簷下往上敲。', 6000), 4800); } }
        if (eco.s.cleared.length === ZONES.length) setTimeout(() => toast('整座老宅都清完了', '車道盡頭可以領工錢離開。', 7000), 4800);
      }
      save();
    }
  }
  if (eco.perfect && !eco.s.last) { eco.s.last = 1; world.showLast(true); snow.refresh(lastPile(true)); setTimeout(() => toast('院子裡還剩最後一塊雪', '在前院，石板路旁邊。', 8000), 9500); save(); }
  if (eco.s.last === 1 && snowRatio[6] > 0.9) { eco.s.last = 2; setTimeout(() => finish(2), 1600); }
  goals();
}

/** 目前所在區；屋頂的雪落在前院靠屋子那側。 */
function here() { const z = playerZone(player.x, player.z); return z === 0 && player.z < -0.9 && eco.open(5) && !eco.s.cleared.includes(5) ? 5 : z; }
function work(dt: number) {
  const s = eco.s, near = nearBin(player.x, player.z), zone = here(); s.time += dt; s.zoneTime[zone] += dt;
  if ((taskT += dt) > 0.2) { taskT = 0; tasksTick(); }
  for (const c of [...thaw]) { const q = field.meltCells(c, dt * 0.45); if (q.litres > 0) snow.refresh(q.region); else thaw.splice(thaw.indexOf(c), 1); }
  if (tying >= 0 && !tools.busy && (tying += dt) > 0.4) { tying = -1; const b = eco.tie(); if (b) { carried = b; tools.carrying = true; sound.tie(); } else { sound.deny(); toast('雪太少，綁不起來', '至少要裝一成滿。', 1800); } }
  if (near && s.carry > 0 && !tools.busy) {
    eco.dump(Math.max(eco.capacity * 1.3, 400) * dt);
    if ((coinT -= dt) <= 0) {
      coinT = 0.08; sound.coin(coins++); const from = cam.localToWorld(new THREE.Vector3(0, -0.45, -0.55)), to = new THREE.Vector3(near.x, 1.2, near.z);
      fx.spray(from, to.sub(from).multiplyScalar(2).add(new THREE.Vector3(0, 2.2, 0)), Math.ceil(6 * tuning.chunks), 0.6, 0.045);
    }
  } else if (!near) coins = 0;
  if (tools.name === 'blower' && eco.full) { const b = eco.tie(); if (b) { const y = player.yaw; addBag({ x: player.x + Math.cos(y) * 0.6, z: player.z - Math.sin(y) * 0.6, y: 0.9, vx: Math.cos(y) * 0.6 + Math.sin(y) * 1.2, vz: -Math.sin(y) * 0.6 + Math.cos(y) * 1.2, vy: 1.4, ...b, rest: false, from: [player.x, player.z] }); sound.tie(); } }
  for (const k of [...bags]) {
    const { b, o } = k; if (b.rest) { b.y += (field.depthAt(b.x, b.z) - 0.04 - b.y) * Math.min(1, dt * 6); o.position.y = b.y; continue; }
    const vy = b.vy; if (flyBag(b, dt, field.depthAt(b.x, b.z) - 0.02)) {
      const far = Math.hypot(b.from[0] - b.x, b.from[1] - b.z); eco.sell(b.value); scene.remove(o); bags.splice(bags.indexOf(k), 1); sound.clank(); sound.thud(); sound.coin(8); for (let i = 0; i < 7; i++) fx.puff(new THREE.Vector3(b.x, 1.2, b.z), new THREE.Vector3((Math.random() - 0.5) * 1.2, 1 + Math.random(), (Math.random() - 0.5) * 1.2), 0.5);
      if (far >= 5 && !s.longThrow) s.longThrow = true; else if (far >= 4) toast(`${far.toFixed(1)} 公尺，進！`, '', 1600); goals(); continue;
    }
    if (vy < -2 && b.vy >= 0) { sound.thud(); fx.puff(o.position, new THREE.Vector3(0, 0.4, 0), 0.5); }
    o.position.set(b.x, b.y, b.z); o.rotation.x += b.rest ? -o.rotation.x : dt * 1.6;
  }
  if ((drainT += dt) > 0.1) { for (const id of s.drains) { const q = ZONES[id].drain!, r = field.drain(q.x, q.z, 1.6, 0.012 * drainT); if (r.litres > 0) { snow.refresh(r.region); eco.sell(r.litres * 0.023); s.dug += r.litres; } } drainT = 0; }
  for (const r of ZONES) {
    if (s.relics.includes(r.id) || !relicReady(r.id) || !eco.open(r.id) || Math.hypot(player.x - r.relic.x, player.z - r.relic.z) > 1.7 || field.depthAt(r.relic.x, r.relic.z) > 0.02) continue;
    s.relics.push(r.id); world.relics[r.id].visible = false; sound.find(); toast(r.relic.name, r.relic.text, 8000); save();
  }
  for (const id of melting) if (field.melt(id, dt * 0.22) <= 0) melting.delete(id); else { // 收尾：殘雪自動融化
    const r = ZONES[id].rect, g = (v: number, o: number) => Math.round((v - o) / field.cell);
    snow.refresh({ x0: Math.max(0, g(r.x0, field.x0) - 1), x1: Math.min(field.nx - 1, g(r.x1, field.x0) + 1), z0: Math.max(0, g(r.z0, field.z0) - 1), z1: Math.min(field.nz - 1, g(r.z1, field.z0) + 1) });
  }
  snow.hint.uRect.value.set(BOUNDS.x0, BOUNDS.z0, BOUNDS.x1, BOUNDS.z1);
  snow.hint.uHint.value += ((keys.has('hint') ? 0.8 + Math.sin(time * 5) * 0.2 : 0) - snow.hint.uHint.value) * Math.min(1, dt * 10);
  if ((ratioT += dt) > 0.4) { ratioT = 0; milestones(); }
  if ((saveT += dt) > 15) { saveT = 0; save(); }
}

function step(dt: number) {
  time += dt;
  let f = has('fwd') - has('back') - (pad?.y ?? 0), r = has('right') - has('left') + (pad?.x ?? 0); const l = Math.max(1, Math.hypot(f, r)); if (!f && !r) running = false; f /= l; r /= l;
  const depth = field.depthAt(player.x, player.z), run = eco.canSprint && ((has('sprint') && !tuning.toggleRun) || running) && !tools.busy ? 1.55 : 1;
  const speed = eco.walk * run * (1 - Math.min(0.42, depth)) * (tools.slowsPlayer ? 0.45 : 1) * (tools.running ? 0.62 : 1) * (ball && Math.hypot(ball.x - player.x, ball.z - player.z) < ball.r + 0.5 ? 0.8 : 1) * (carried ? 0.88 : 1), sn = Math.sin(player.yaw), cs = Math.cos(player.yaw), k = 1 - Math.exp(-(player.air ? 2 : 11) * dt);
  player.vx += ((-sn * f + cs * r) * speed - player.vx) * k; player.vz += ((-cs * f - sn * r) * speed - player.vz) * k;
  const before = { x: player.x, z: player.z }, nx = player.x + player.vx * dt, nz = player.z + player.vz * dt;
  const to = slide(player.x, player.z, nx - player.x, nz - player.z); player.x = to.x; player.z = to.z;
  if (dt > 0) { const hit = Math.hypot(to.x - nx, to.z - nz) > 1e-5; if (hit) { player.vx = (to.x - before.x) / dt; player.vz = (to.z - before.z) / dt; } }
  rollBall(before);
  if (player.air) { player.vy -= 9.8 * dt; player.air += player.vy * dt; if (player.air <= 0) { player.air = 0; tools.kick.y -= 0.05 * tuning.kick; sound.step(depth); player.vy = 0; } }
  const v = Math.hypot(player.vx, player.vz), was = Math.floor(player.walk); if (!player.air) player.walk += v * dt / 0.78;
  if (Math.floor(player.walk) !== was && v > 0.3) { side = -side; sound.step(depth); const ux = player.vx / v, uz = player.vz / v; snow.refresh(field.stamp(player.x - uz * 0.13 * side, player.z + ux * 0.13 * side, ux, uz)); }
  player.y += (1.64 + depth * 0.45 - player.y) * (1 - Math.exp(-9 * dt)); sway *= Math.exp(-7 * dt);
  const m = Math.min(1, v / 2.5), bob = Math.sin(player.walk * Math.PI * 2) * 0.016 * m, lat = Math.sin(player.walk * Math.PI) * 0.012 * m, q = tuning.kick, K = tools.kick;
  const bend = tools.lean * (tools.name === 'shovel' ? 0.2 : 0.34); // 彎腰
  cam.position.set(player.x + cs * lat * q - sn * bend * 0.6, player.y + player.air + bob * q + K.y - bend, player.z - sn * lat * q - cs * bend * 0.6); cam.rotation.set(player.pitch + K.x, player.yaw + K.w * 0.35, K.z * 0.5 - lat * 0.25 * q);
  tools.update(dt, held, bob, -sway + lat); { const q = !carried && tuning.guide ? tools.target() : undefined, h = snow.hint; h.uAimS.value.z += ((q ? 1 : 0) - h.uAimS.value.z) * Math.min(1, dt * 14); if (h.uAimS.value.z < 0.01) h.uAimS.value.z = 0; if (q) { h.uAim.value.set(q.x, q.z, q.dx, q.dz); h.uAimS.value.x = q.l; h.uAimS.value.y = q.w; } } for (const g of field.settle(dt)) snow.refresh(g);
  work(dt); ambient(dt); hudTick(dt);
}
function ambient(dt: number) { fx.update(dt, cam.position, (x, z) => field.depthAt(x, z)); world.follow(player.x, player.z); world.update(dt, performance.now() / 1000, cam.position); }
function hudTick(dt: number) {
  if ((hudT += dt) < 0.08) return; hudT = 0; const d = lookedDrain(), at = here();
  if (at === shownZone) zoneT = 0; else if (++zoneT > 6) { shownZone = at; zoneT = 0; } // 站在交界時不讓區名跳來跳去
  const z = shownZone;
  if (z === goalZone) stay = 0; else if ((stay += dt) > 2.5 || !eco.open(goalZone) || eco.s.cleared.includes(goalZone)) { goalZone = z; stay = 0; }
  goal = objective(goalZone); const t = !tuning.guide ? undefined : goal.task !== undefined ? TASKS[goal.task] : spot && goal.at?.x === spot.at[0] ? { a: spot.at, b: spot.at, r: SPOT_R } : undefined; snow.hint.uTaskR.value = t ? t.r : 0; if (t) snow.hint.uTask.value.set(t.a[0], t.a[1], t.b[0], t.b[1]);
  const s = eco.s, near = nearBin(player.x, player.z), rich = UPGRADES.some(u => u.group !== '徒手' && eco.available(u.id) && eco.price(u.id) !== undefined && s.money >= eco.price(u.id)!);
  drawHud(eco, goal, z, ratio, tools.name, !!carried, atExit() ? `${key('use')} 領工錢，離開老宅` : carried ? '左鍵丟出去' : lookedBag() ? '右鍵抱起雪袋' : d !== undefined ? `${key('use')} 修好排水孔 $${ZONES[d].drain!.cost}` : eco.full ? (eco.canTie ? '裝滿了：按住右鍵綁起來，或走到垃圾桶旁倒掉' : '裝滿了，走到垃圾桶旁倒掉')
    : !s.dug ? `按住左鍵鏟雪，${key('fwd')} ${key('left')} ${key('back')} ${key('right')} 走動` : !s.shovel && s.money >= SHOVEL_PRICE ? `錢夠了，按 ${key('book')} 打開日誌買雪鏟` : !s.earned && s.carry > 40 ? '走到垃圾桶旁，雪會自己倒進去換錢' : !s.shovel && near && s.carry === 0 && eco.level('capacity') === 0 && s.money >= 15 ? `按 ${key('book')} 打開日誌，換個大一點的雪桶` : near && rich && s.shovel && s.carry === 0 ? `${key('book')} 打開日誌升級`
    : z === 1 && eco.canSprint && !s.balls && !ball && !s.cleared.includes(1) ? `${key('ball')} 滾一顆雪球` : goal.task === undefined && !s.cleared.includes(z) && shown(ratio[z]) > 0.75 ? `按住 ${key('hint')} 看剩下的雪在哪` : '');
}
/** 開始畫面：鏡頭緩緩掃過老宅。 */
function idle(dt: number) { const t = performance.now() / 1000; cam.position.set(2.9 + Math.sin(t * 0.07) * 0.8, 1.9, 3.1); cam.rotation.set(0.05, 0.34 + Math.sin(t * 0.07) * 0.07, 0); ambient(dt); }
function render() { if (tuning.quality) post.render(renderer, scene, cam); else renderer.render(scene, cam); }

tools.update(0.001, false, 0, 0);
renderer.shadowMap.autoUpdate = false; let frame = 0, last = performance.now();
renderer.setAnimationLoop(now => {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
  padTick(dt); if (playing && !menu) { step(dt); drawMark(); } else if (!playing && $('screen').dataset.root !== 'pause') idle(dt); else ambient(dt);
  sound.music(eco.s.tasks.length / TASKS.length); if (tuning.fps && frame % 20 === 0) $('fps').textContent = `${Math.round(1 / avg)} FPS`;
  if (frame++ % 2 === 0) renderer.shadowMap.needsUpdate = true;
  render();
  // 依實際速度微調解析度，維持流暢；降到底仍太慢就關掉較耗的效果
  if (raw < 0.25 && document.hasFocus()) {
    avg += (raw - avg) * 0.04;
    if ((calm += raw) > 1.5) {
      if (avg > 0.0215 && scale > 0.56) { scale = Math.max(0.55, scale * 0.86); resize(); calm = 0; avg = 0.016; }
      else if (avg > 0.03 && tuning.quality && playing) { tuning.quality = 0; scale = 0.9; saveSettings(); resize(); calm = 0; avg = 0.016; toast('改用流暢畫質', '可以在設定裡調回來。'); }
    }
  }
});

// 僅開發模式：供自動檢查用
if (import.meta.env.DEV) Object.assign(window, { game: { field, tools, player, step, snow, renderer, scene, cam, eco, ratio, bags, milestones, land, strike, makeBall, finish, world, fx, ball: () => ball, setMenu, setPlaying, purchase, throwBag, render, keys, tuning, resize, setHeld: (v: boolean) => { held = v; }, setTying: () => { tying = 0; }, tasksTick, objective, taskP, slide, walkable, finishTask: (id: number) => { for (const k of patch[id]) field.depth[k] = -0.05; snow.refreshAll(); }, drawMark, goal: () => goal, letter, toTitle, menus, got, binds, act, sound, setTab: (t: Tab) => { tab = t; book(); }, carried: () => carried } });
