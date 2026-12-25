// 雙擊執行：在本機開一個小伺服器，再用 Edge 或 Chrome 的獨立視窗開啟遊戲。只聽 127.0.0.1，不連外網。
const http = require('node:http'), path = require('node:path'), fs = require('node:fs'), { spawn } = require('node:child_process'), sea = require('node:sea');
const PORT = 47361, ORIGIN = `http://127.0.0.1:${PORT}`, URL_ = `${ORIGIN}/?app=1`, dir = path.dirname(process.execPath);
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', webp: 'image/webp', glb: 'model/gltf-binary', hdr: 'application/octet-stream', wasm: 'application/wasm', json: 'application/json' };
const files = new Set(JSON.parse(sea.getAsset('files.json', 'utf8')));
let last = Date.now();
const server = http.createServer((q, r) => {
  last = Date.now(); if (q.headers.host !== `127.0.0.1:${PORT}`) { r.writeHead(403).end(); return; }
  if (q.method === 'POST') { if (q.headers.origin !== ORIGIN) { r.writeHead(403).end(); return; } r.writeHead(204).end(); if (q.url === '/quit') setTimeout(() => process.exit(0), 400); return; }
  const f = decodeURIComponent(q.url.split('?')[0]).slice(1) || 'index.html'; if (!files.has(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'Content-Type': TYPE[f.split('.').pop()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(Buffer.from(sea.getRawAsset(f)));
});
function open(own) {
  if (process.env.SNOW_NO_WINDOW) return;
  const exe = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].flatMap(k => (process.env[k] ? ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe'].map(p => path.join(process.env[k], p)) : [])).sort((a, b) => +b.includes('Edge') - +a.includes('Edge')).find(p => fs.existsSync(p));
  if (!exe) { spawn('cmd', ['/c', 'start', '', URL_], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); return; }
  const born = Date.now(), c = spawn(exe, [`--app=${URL_}`, `--user-data-dir=${path.join(dir, 'save-data')}`, '--no-first-run', '--no-default-browser-check', '--start-maximized', '--autoplay-policy=no-user-gesture-required'], { stdio: 'ignore', detached: !own });
  if (own) c.on('exit', () => { if (Date.now() - born > 6000) process.exit(0); }); else { c.unref(); setTimeout(() => process.exit(0), 800); }
}
server.on('error', e => { if (e.code === 'EADDRINUSE') open(false); else process.exit(1); });
server.listen(PORT, '127.0.0.1', () => open(true));
setInterval(() => { if (Date.now() - last > 180000) process.exit(0); }, 15000); // 視窗關了就跟著結束
