export const DEFAULTS = { kick: 1, chunks: 1, volume: 0.7, sfx: 1, wind: 0.8, music: 0.6, sensitivity: 1, invert: 0, fov: 72, quality: 1, guide: 1, toggleRun: 0, fps: 0 };
export type Tuning = typeof DEFAULTS;
const KEY = 'leave-the-snow-settings';
export const tuning: Tuning = { ...DEFAULTS };
try { Object.assign(tuning, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* 無法讀取時用預設 */ }
export function save() { try { localStorage.setItem(KEY, JSON.stringify(tuning)); } catch { /* 略過 */ } }
const pct = (v: number) => `${Math.round(v * 100)}%`, on = (v: number) => (v ? '開' : '關');
type Row = [keyof Tuning, string, number, number, number, (v: number) => string];
export const SECTIONS: [string, Row[]][] = [
  ['聲音', [['volume', '總音量', 0, 1, 0.05, pct], ['music', '音樂', 0, 1, 0.05, pct], ['sfx', '音效', 0, 1, 0.05, pct], ['wind', '風聲', 0, 1, 0.05, pct]]],
  ['畫面', [['quality', '畫質', 0, 1, 1, v => (v ? '高' : '流暢')], ['fov', '視野', 60, 95, 1, v => `${v}°`], ['kick', '鏡頭晃動', 0, 2, 0.1, pct], ['fps', '顯示每秒張數', 0, 1, 1, on]]],
  ['操作', [['sensitivity', '滑鼠靈敏度', 0.3, 2.5, 0.1, v => v.toFixed(1)], ['invert', '上下反轉', 0, 1, 1, on], ['toggleRun', '衝刺按一下切換', 0, 1, 1, on], ['guide', '任務標示', 0, 1, 1, on]]],
];
export function row([k, name, min, max, step, show]: Row, onChange: () => void): HTMLElement {
  const label = document.createElement('label'), t = document.createElement('span'), out = document.createElement('output'), input = document.createElement('input'); label.className = 'set'; t.textContent = name;
  const onoff = max === 1 && step === 1;
  Object.assign(input, onoff ? { type: 'checkbox', checked: !!tuning[k] } : { type: 'range', min: `${min}`, max: `${max}`, step: `${step}` }); if (!onoff) input.value = String(tuning[k]); out.textContent = show(tuning[k]);
  input.oninput = () => { tuning[k] = onoff ? +input.checked : +input.value; out.textContent = show(tuning[k]); save(); onChange(); };
  label.append(t, input, out); return label;
}
