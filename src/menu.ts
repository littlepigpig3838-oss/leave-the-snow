/** 主選單、暫停、設定、存檔、成就與製作名單。 */
import { $, clockText, money } from './ui.ts';
import { ACTIONS, binds, keyName, rebind, resetBinds, type Action } from './input.ts';
import { DEFAULTS, SECTIONS, row, save as saveSettings, tuning } from './tuning.ts';
import { AWARDS, got } from './awards.ts';
import { SLOTS, erase, info, slot, useSlot } from './store.ts';
export type View = 'title' | 'pause' | 'settings' | 'keys' | 'slots' | 'awards' | 'credits';
export interface Hooks { play(): void; toTitle(): void; unstuck(): void; settings(): void; reload(): void; hasSave(): boolean; quit?: () => void }
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
export let view: View = 'title';
let root: View = 'title', H: Hooks, waiting: Action | undefined;

export function setup(h: Hooks) {
  H = h;
  addEventListener('keydown', e => { // 改按鍵時攔下第一個按下的鍵
    if (!waiting) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.code !== 'Escape') rebind(waiting, e.code); const a = waiting; waiting = undefined; show('keys'); document.querySelector<HTMLElement>(`[data-key="${a}"]`)?.focus();
  }, true);
}
export const isWaiting = () => waiting !== undefined;
export function back() { if (view === root) { if (root === 'pause') H.play(); } else show(view === 'keys' ? 'settings' : root); }
/** 按兩次才執行的危險動作。 */
function twice(b: HTMLElement, text: string, act: () => void) { const was = b.textContent!; let armed = false; b.onclick = () => { if (armed) { act(); return; } armed = true; b.textContent = text; b.classList.add('warn'); setTimeout(() => { armed = false; b.textContent = was; b.classList.remove('warn'); }, 3500); }; }
export function show(v: View) {
  if (v === 'title' || v === 'pause') root = v; view = v; const box = $('panel'); box.replaceChildren(); $('screen').dataset.view = v; $('screen').dataset.root = root;
  const nav = el('nav'), item = (text: string, act: () => void, cls = '') => { const b = el('button', cls, text); b.onclick = act; nav.append(b); return b; }, head = (t: string) => box.append(el('h2', '', t));
  if (v === 'title') {
    box.append(el('h1', '', '別管那雪'));
    if (H.hasSave()) { const i = info(slot); item('繼續', H.play, 'main'); if (i) nav.append(el('small', '', `存檔 ${slot + 1}　清了 ${Math.floor(i.done * 100)}%　${clockText(i.time)}`)); } else item('開始', H.play, 'main');
    item('選擇存檔', () => show('slots')); item('設定', () => show('settings')); item(`成就　${got.size}/${AWARDS.length}`, () => show('awards')); item('製作名單', () => show('credits')); if (H.quit) item('離開遊戲', H.quit);
    box.append(nav);
  }
  if (v === 'pause') { head('暫停'); item('繼續', H.play, 'main'); item('設定', () => show('settings')); item(`成就　${got.size}/${AWARDS.length}`, () => show('awards')); item('卡住了，回到大門前', H.unstuck); item('存檔並回主選單', H.toTitle); box.append(nav); }
  if (v === 'settings') {
    head('設定'); const grid = el('div', 'sets');
    for (const [name, rows] of SECTIONS) { const s = el('section'); s.append(el('h3', '', name), ...rows.map(r => row(r, H.settings))); grid.append(s); } box.append(grid);
    item('返回', back, 'main'); item('更改按鍵', () => show('keys')); item(document.fullscreenElement ? '離開全螢幕' : '全螢幕', () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).then(() => show('settings')).catch(() => undefined); });
    item('恢復預設', () => { Object.assign(tuning, DEFAULTS); saveSettings(); H.settings(); show('settings'); }); box.append(nav);
  }
  if (v === 'keys') {
    head('更改按鍵'); const g = el('div', 'binds');
    for (const a of Object.keys(ACTIONS) as Action[]) { const r = el('div', 'bind'), b = el('button', 'cap', keyName(binds[a])); b.dataset.key = a; b.setAttribute('aria-label', `${ACTIONS[a]}：${b.textContent}`); b.onclick = () => { waiting = a; b.textContent = '按一個鍵…'; b.classList.add('wait'); }; r.append(el('span', '', ACTIONS[a]), b); g.append(r); }
    box.append(g, el('p', 'dim', '左鍵鏟雪、右鍵綁袋或抱袋，這兩個固定不變。也可以接手把玩。')); item('返回', () => show('settings'), 'main'); item('恢復預設', () => { resetBinds(); show('keys'); }); box.append(nav);
  }
  if (v === 'slots') {
    head('選擇存檔'); const g = el('div', 'slots');
    for (let n = 0; n < SLOTS; n++) {
      const i = info(n), c = el('div', n === slot ? 'slot cur' : 'slot'), t = el('div'); t.append(el('b', '', `存檔 ${n + 1}`), el('span', '', i ? `清了 ${Math.floor(i.done * 100)}%　${money(i.money)}　${clockText(i.time)}${i.ending ? '　已看過結局' : ''}` : '空的'), el('small', '', i ? new Date(i.when).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' }) : ''));
      const go = el('button', 'cap', i ? '讀取' : '從這裡開始'); go.onclick = () => { if (n === slot && !!i === H.hasSave()) H.play(); else { useSlot(n); H.reload(); } }; c.append(t, go);
      if (i) { const d = el('button', 'cap', '刪除'); twice(d, '確定刪除？', () => { erase(n); if (n === slot) H.reload(); else show('slots'); }); c.append(d); } g.append(c);
    }
    box.append(g); item('返回', back, 'main'); box.append(nav);
  }
  if (v === 'awards') { head(`成就　${got.size}/${AWARDS.length}`); const g = el('div', 'awards'); for (const a of AWARDS) { const c = el('div', got.has(a.id) ? 'aw got' : 'aw'); c.append(el('b', '', a.name), el('span', '', a.text)); g.append(c); } box.append(g); item('返回', back, 'main'); box.append(nav); }
  if (v === 'credits') {
    head('製作名單'); const c = el('div', 'credits');
    for (const [a, b] of [['構想與監製', '《別管那雪》作者'], ['程式、美術整合、音樂與音效', '以 Claude Code 協作完成'], ['模型、材質與天空', 'Poly Haven（CC0）'], ['引擎', 'three.js（MIT）'], ['靈感', '《Leaf it Alone》']]) c.append(el('small', '', a), el('p', '', b));
    c.append(el('p', 'end', '謝謝你把雪清完。\n外面冷，早點進來。')); box.append(c); item('返回', back, 'main'); box.append(nav);
  }
  if (!$('screen').hidden) nav.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true });
}
