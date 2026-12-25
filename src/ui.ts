import { PICK_PRICE, SHOVEL_PRICE, UPGRADES, shown, type Economy, type ToolName } from './economy.ts';
import type { SnowField } from './snow.ts';
import { BOUNDS, ZONES, yard } from './world.ts';
import { TASKS } from './tasks.ts';
import { key } from './input.ts';

export const $ = (id: string) => document.getElementById(id)!;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
export const money = (v: number) => `$${v < 100 ? v.toFixed(2) : Math.floor(v).toLocaleString()}`;
export const clockText = (t: number) => (t >= 3600 ? `${Math.floor(t / 3600)} 小時 ${Math.floor(t / 60) % 60} 分` : `${Math.floor(t / 60)} 分 ${Math.floor(t % 60)} 秒`);

let toastTimer = 0, busy = 0; const queue: [string, string, number][] = [];
/** 重要的訊息會排隊；短提示（2.5 秒以內）只在空檔出現。 */
export function toast(title: string, text = '', ms = 3600) {
  if (performance.now() < busy) { if (ms > 2500 && queue.length < 6) queue.push([title, text, ms]); return; }
  $('toast').replaceChildren(el('strong', '', title), el('span', '', text)); $('toast').classList.add('on'); clearTimeout(toastTimer); busy = ms > 2500 ? performance.now() + ms : 0;
  toastTimer = window.setTimeout(() => { $('toast').classList.remove('on'); busy = 0; toastTimer = window.setTimeout(() => { const n = queue.shift(); if (n) toast(...n); }, 350); }, ms);
}
let awardTimer = 0; const awardQ: string[] = [];
export function award(name: string) { awardQ.push(name); if (awardQ.length === 1) nextAward(); }
function nextAward() { $('award').replaceChildren(el('small', '', '成就'), el('b', '', awardQ[0])); $('award').classList.add('on'); clearTimeout(awardTimer); awardTimer = window.setTimeout(() => { $('award').classList.remove('on'); awardQ.shift(); if (awardQ.length) setTimeout(nextAward, 400); }, 3800); }
export function total(ratio: number[]) { return ratio.reduce((a, r) => a + shown(r), 0) / ratio.length; }

let lastMoney = -1, gainT = 0, gain = 0;
export interface Objective { title: string; why: string; p: number; pay?: number; at?: { x: number; z: number }; task?: number }
export function drawHud(e: Economy, obj: Objective, zone: number, ratio: number[], tool: ToolName, carrying: boolean, tip: string) {
  const z = ZONES[zone], s = e.s, p = shown(ratio[zone]);
  if (lastMoney >= 0 && Math.abs(s.money - lastMoney) > 0.001) {
    const d = s.money - lastMoney; if (performance.now() - gainT > 900 || Math.sign(d) !== Math.sign(gain)) gain = 0;
    gain += d; gainT = performance.now(); $('gain').textContent = `${gain < 0 ? '−' : '+'}${money(Math.abs(gain))}`; $('gain').className = gain < 0 ? 'on out' : 'on';
  } else if (performance.now() - gainT > 1300) $('gain').className = '';
  lastMoney = s.money;
  $('money').textContent = money(s.money); $('found').textContent = `${s.relics.length}/${ZONES.length}`; $('all').textContent = `${Math.floor(total(ratio) * 100)}%`;
  if ($('obj').textContent !== obj.title) { $('obj').textContent = obj.title; $('tl').classList.remove('fresh'); void $('tl').offsetWidth; $('tl').classList.add('fresh'); }
  $('why').textContent = obj.why; $('opct').textContent = obj.p >= 0 ? `${Math.floor(obj.p * 100)}%` : ''; $('obar').style.width = `${Math.max(0, obj.p) * 100}%`; $('obar').parentElement!.hidden = obj.p < 0; $('opay').textContent = obj.pay ? `完成 +$${obj.pay}` : '';
  $('zone').textContent = z.name; $('trait').textContent = z.trait; $('pct').textContent = `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`; $('zbar').style.width = `${p * 100}%`;
  $('r0').className = s.half.includes(zone) ? 'got' : ''; $('r1').className = s.cleared.includes(zone) ? 'got' : '';
  $('r0').lastElementChild!.textContent = z.rewards[0]; $('r1').lastElementChild!.textContent = z.rewards[1];
  $('load').textContent = Math.round(s.carry).toLocaleString(); $('cap').textContent = `/ ${e.capacity.toLocaleString()} 公升`;
  const f = Math.min(1, s.carry / e.capacity); $('fill').setAttribute('y', `${40 - 27 * f}`); $('fill').setAttribute('height', `${27 * f}`); $('bl').classList.toggle('full', e.full);
  (['hands', 'shovel', 'pick', 'blower'] as const).forEach((n, i) => { $(`t${i + 1}`).className = !e.owns(n) ? 'no' : tool === n && !carrying ? 'on' : ''; });
  $('tb').className = !e.canTie ? 'no' : carrying ? 'on' : '';
  $('tip').textContent = tip;
}

export type Tab = 'goals' | 'upgrades' | 'found' | 'keys';
export interface BookData { eco: Economy; field: SnowField; ratio: number[]; player: { x: number; z: number; yaw: number }; act: (id: string) => void; task?: number }
export function drawBook(tab: Tab, d: BookData) {
  document.querySelectorAll<HTMLElement>('#tabs button').forEach(b => { b.setAttribute('aria-selected', String(b.dataset.tab === tab)); });
  const L = $('left'), R = $('right'), s = d.eco.s, focus = (document.activeElement as HTMLElement | null)?.dataset?.id;
  L.replaceChildren(); R.replaceChildren(); $('purse').textContent = money(s.money);
  if (tab === 'goals') {
    L.append(el('h2', '', '今晚的事'), el('p', 'dim', `點亮 ${s.tasks.length}/${TASKS.length} 盞燈。想先做哪一件都可以。`));
    for (const z of ZONES) {
      const list = TASKS.filter(t => t.zone === z.id); if (!d.eco.open(z.id)) { const r = el('div', 'goal lock'); r.append(el('b', '', `${z.name}：清完${z.needs.map(n => ZONES[n].name).join('和')}就會開`)); L.append(r); continue; }
      L.append(el('h3', '', z.name)); for (const t of list) { const ok = s.tasks.includes(t.id), r = el('div', ok ? 'goal ok' : t.id === d.task ? 'goal now' : 'goal'); r.append(el('b', '', t.title)); if (ok) r.append(el('small', '', t.note)); else r.append(el('small', '', `${t.why}　+$${t.pay}`)); L.append(r); }
    }
    L.append(el('p', 'stats', `鏟了 ${Math.round(s.dug).toLocaleString()} 公升的雪，花了 ${clockText(s.time)}`));
    R.append(map(d));
    for (const z of ZONES) { const r = el('div', d.eco.open(z.id) ? 'zr' : 'zr shut'); r.append(el('span', '', z.name), el('b', '', `${Math.floor(shown(d.ratio[z.id]) * 100)}%`), el('span', s.half.includes(z.id) ? 'got' : '', `50% ${z.rewards[0]}`), el('span', s.cleared.includes(z.id) ? 'got' : '', `100% ${z.rewards[1]}`)); R.append(r); }
  }
  if (tab === 'upgrades') {
    const button = (id: string, price: number | undefined, label: string) => {
      const b = el('button', 'buy', price === undefined ? '已滿級' : `$${price.toLocaleString()}`) as HTMLButtonElement; b.dataset.id = id; b.setAttribute('aria-label', `${label} ${b.textContent}`);
      if (price === undefined) b.disabled = true; else if (s.money < price) b.classList.add('poor'); b.onclick = () => d.act(id); return b;
    };
    const group = (name: string) => {
      const box = el('section'); box.append(el('h2', '', name));
      if (name === '破冰斧' && !s.pick) { const r = el('div', 'row'), t = el('div'); t.append(el('b', '', '買一把破冰斧'), el('small', '', '敲開池塘的冰，也敲得動屋頂的雪')); r.append(t, button('pick', PICK_PRICE, '買一把破冰斧')); box.append(r); return box; }
      if (name === '吹雪機' && !d.eco.owns('blower')) { const r = el('div', 'row lock'), t = el('div'); t.append(el('b', '', '還在溫室裡'), el('small', '', '清完溫室就歸你用')); r.append(t); box.append(r); return box; }
      if (name === '雪鏟' && !s.shovel) { const r = el('div', 'row'), t = el('div'); t.append(el('b', '', '買一把雪鏟'), el('small', '', '一鏟抵徒手四五把')); r.append(t, button('shovel', SHOVEL_PRICE, '買一把雪鏟')); box.append(r); return box; }
      for (const u of UPGRADES.filter(q => q.group === name)) {
        const lv = d.eco.level(u.id), r = el('div', 'row'), t = el('div'), n = el('b', '', u.name), dots = el('i'); dots.textContent = '●'.repeat(lv) + '○'.repeat(u.prices.length - lv); n.append(dots);
        t.append(n, el('small', '', lv < u.prices.length ? `${u.show(u.values[lv])} → ${u.show(u.values[lv + 1])}` : u.show(u.values[lv]))); r.append(t, button(u.id, d.eco.price(u.id), u.name)); box.append(r);
      }
      return box;
    };
    L.append(group('雪鏟'), group('徒手'), group('破冰斧')); R.append(group('隨身裝備'), group('吹雪機'));
    const a = el('section'); a.append(el('h2', '', '學會的事'));
    for (const [ok, n, t] of [[d.eco.canTie, '綁雪袋', '按住右鍵綁好，左鍵丟出去'], [d.eco.canSprint, '衝刺和滾雪球', `按 ${key('sprint')} 跑；對著厚雪按 ${key('ball')}`], [s.half.includes(2), '走得更穩', '走路 +0.3 公尺/秒'], [s.cleared.includes(2), '加價回收', '賣價 +25%']] as const) { const r = el('div', ok ? 'row' : 'row lock'), q = el('div'); q.append(el('b', '', ok ? n : '還沒學會'), el('small', '', ok ? t : '清雪清到一半或清完時會學到')); r.append(q); a.append(r); }
    R.append(a);
  }
  if (tab === 'found') {
    L.append(el('h2', '', '雪下找到的東西'), el('p', 'dim', `${s.relics.length}/${ZONES.length}`));
    ZONES.forEach((z, i) => { const ok = s.relics.includes(z.id), c = el('div', ok ? 'card' : 'card none'); c.append(el('b', '', ok ? z.relic.name : '？'), el('p', '', ok ? z.relic.text : `還埋在${z.name}的某個地方。`)); (i < 3 ? L : R).append(c); });
  }
  if (tab === 'keys') {
    L.append(el('h2', '', '操作')); const keys: [string, string][] = [['左鍵', '按住就會一直鏟；抱著雪袋時丟出去'], ['右鍵', '按住把雪綁成一袋；看著地上的雪袋時抱起來'], [`${key('fwd')} ${key('left')} ${key('back')} ${key('right')}`, '走動'], [key('sprint'), '衝刺（要先學會）'], [key('jump'), '跳'], [`${key('t1')} ${key('t2')} ${key('t3')} ${key('t4')}`, '徒手、雪鏟、破冰斧、吹雪機（滾輪也可以）'], [key('ball'), '滾雪球，走過去就能推'], [key('use'), '修排水孔、離開老宅'], [key('hint'), '按住標示剩下的雪'], [key('book'), '打開或闔上這本日誌'], ['Esc', '暫停、設定']];
    for (const [k, t] of keys) { const r = el('div', 'key'); r.append(el('kbd', '', k), el('span', '', t)); L.append(r); }
    R.append(el('h2', '', '小訣竅')); for (const t of ['站到垃圾桶旁邊，手上的雪會自己倒進去。', '雪袋可以先堆著，等拿到「加價回收」再丟，會多賺 25%。', '邊衝邊跳再丟，雪袋飛得最遠。', '排水孔修好後，旁邊的雪會慢慢融掉，也算你的錢。', '柴房的雪又濕又重，鏟得慢，但比較值錢。', '雪球推進垃圾桶，比散裝的雪多賣 25%。', '吹雪機裝滿後會自己吐出一袋雪。', '屋頂的雪要站在屋簷下往上敲，敲鬆了記得退後。']) R.append(el('p', 'hint', t));
  }
  if (focus) document.querySelector<HTMLElement>(`#book [data-id="${focus}"]`)?.focus();
}
/** 手繪風地圖，雪的範圍直接取自雪地。 */
function map({ field, player, eco }: BookData): HTMLCanvasElement {
  const c = document.createElement('canvas'), S = 18; c.width = 27.4 * S; c.height = 35.8 * S; c.setAttribute('role', 'img'); c.setAttribute('aria-label', '老宅地圖');
  const g = c.getContext('2d')!, X = (x: number) => (x - BOUNDS.x0 + 0.5) * S, Z = (z: number) => (z - BOUNDS.z0 + 0.5) * S; g.lineJoin = 'round';
  const cells = (f: (k: number, x: number, z: number) => void) => { for (let j = 0; j < field.nz; j += 2) for (let i = 0; i < field.nx; i += 2) { const x = field.x0 + i * field.cell, z = field.z0 + j * field.cell; if (yard(x, z) > 0.05) f(j * field.nx + i, X(x), Z(z)); } };
  g.fillStyle = '#4a3b2b'; cells((_, x, z) => g.fillRect(x - 2.5, z - 2.5, 8, 8));
  cells((k, x, z) => { const d = field.depth[k]; g.fillStyle = field.zone[k] < 0 || d <= 0.01 ? '#b99f78' : d > 0.25 ? '#fbfaf5' : '#e6e0d1'; g.fillRect(x, z, 3.3, 3.3); });
  g.strokeStyle = '#4a3b2b'; g.lineWidth = 2.5;
  g.fillStyle = '#8a4a36'; g.fillRect(X(-5.1), Z(-10.4), 10.2 * S, 5.2 * S); g.strokeRect(X(-5.1), Z(-10.4), 10.2 * S, 5.2 * S); g.beginPath(); g.moveTo(X(-5.1), Z(-7.8)); g.lineTo(X(5.1), Z(-7.8)); g.stroke();
  g.textAlign = 'center'; g.font = '700 24px DFKai-SB,"Microsoft JhengHei"'; const label = (t: string, x: number, z: number, col = '#33271a') => { g.lineWidth = 5; g.strokeStyle = 'rgba(247,240,224,.9)'; g.strokeText(t, X(x), Z(z)); g.fillStyle = col; g.fillText(t, X(x), Z(z)); };
  label('老宅', 0, -8.4, '#5b2417'); label('前院', 0, 0.4); label('車道', 8.7, 0.4); label('柴房', -9.7, 0.4); label('池塘', -0.6, 10.9, eco.open(3) ? '#33271a' : '#9a8a72'); label('溫室', 8.7, -15.8, eco.open(4) ? '#33271a' : '#9a8a72');
  for (const z of ZONES) { if (z.bin) { g.fillStyle = '#c8501e'; g.beginPath(); g.arc(X(z.bin.x), Z(z.bin.z), 7, 0, 7); g.fill(); } if (z.drain && eco.s.drains.includes(z.id)) { g.fillStyle = '#37637a'; g.fillRect(X(z.drain.x) - 6, Z(z.drain.z) - 6, 12, 12); } }
  for (const t of TASKS) { if (!eco.open(t.zone)) continue; const ok = eco.s.tasks.includes(t.id); g.fillStyle = ok ? '#e8a33a' : 'rgba(0,0,0,0)'; g.strokeStyle = '#a8641a'; g.lineWidth = 2; g.beginPath(); g.arc(X(t.lamp[0]), Z(t.lamp[1]), 5, 0, 7); g.fill(); g.stroke(); }
  for (const b of eco.s.bags) { g.fillStyle = '#2b2622'; g.beginPath(); g.arc(X(b.x), Z(b.z), 5, 0, 7); g.fill(); }
  g.save(); g.translate(X(player.x), Z(player.z)); g.rotate(-player.yaw); g.fillStyle = '#b3261e'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
  return c;
}
