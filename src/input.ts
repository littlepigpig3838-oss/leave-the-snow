/** 按鍵設定與手把。動作名稱固定，實際按鍵可在設定裡更改。 */
export const ACTIONS = { fwd: '往前', back: '往後', left: '往左', right: '往右', sprint: '衝刺', jump: '跳', use: '互動', ball: '滾雪球', hint: '標示殘雪', book: '日誌', t1: '徒手', t2: '雪鏟', t3: '破冰斧', t4: '吹雪機' };
export type Action = keyof typeof ACTIONS;
const DEF: Record<Action, string> = { fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space', use: 'KeyE', ball: 'KeyF', hint: 'KeyV', book: 'Tab', t1: 'Digit1', t2: 'Digit2', t3: 'Digit3', t4: 'Digit4' };
const ALT: Record<string, Action> = { ArrowUp: 'fwd', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right', ShiftRight: 'sprint' };
const KEY = 'leave-the-snow-keys';
export const binds: Record<Action, string> = { ...DEF };
try { Object.assign(binds, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* 用預設 */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(binds)); } catch { /* 略過 */ } };
export const actionOf = (code: string): Action | undefined => (Object.keys(binds) as Action[]).find(a => binds[a] === code) ?? ALT[code];
/** 換鍵；若和別的動作重複就互換。 */
export function rebind(a: Action, code: string) { const other = (Object.keys(binds) as Action[]).find(k => binds[k] === code); if (other) binds[other] = binds[a]; binds[a] = code; store(); }
export function resetBinds() { Object.assign(binds, DEF); store(); }
const NAMES: Record<string, string> = { Space: '空白鍵', ShiftLeft: 'Shift', ShiftRight: '右 Shift', ControlLeft: 'Ctrl', AltLeft: 'Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Backquote: '`' };
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, '數字鍵 ');
export const key = (a: Action) => keyName(binds[a]);

export interface Pad { x: number; y: number; lx: number; ly: number; held: Set<number>; hit: Set<number> }
let before = new Set<number>();
/** 讀取第一支標準手把；沒有接就回傳 undefined。 */
export function readPad(): Pad | undefined {
  const g = [...(navigator.getGamepads?.() ?? [])].find(p => p && p.mapping === 'standard'); if (!g) { before.clear(); return; }
  const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84), held = new Set(g.buttons.flatMap((b, i) => (b.value > 0.4 ? [i] : []))), hit = new Set([...held].filter(i => !before.has(i)));
  before = held; return { x: dead(g.axes[0]), y: dead(g.axes[1]), lx: dead(g.axes[2]), ly: dead(g.axes[3]), held, hit };
}
