// 產生 release/別管那雪.exe：把 dist 整個包進單一執行檔。用法：npm run release
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const all = fs.readdirSync('dist', { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => fs.statSync(path.join('dist', f)).isFile());
fs.mkdirSync('release', { recursive: true }); fs.writeFileSync('release/files.json', JSON.stringify(all));
const out = 'release/leave-the-snow.exe';
fs.writeFileSync('release/sea.json', JSON.stringify({ main: 'tools/launcher.cjs', output: out, disableExperimentalSEAWarning: true, assets: { 'files.json': 'release/files.json', ...Object.fromEntries(all.map(f => [f, `dist/${f}`])) } }));
execFileSync(process.execPath, ['--build-sea', 'release/sea.json'], { stdio: 'inherit' });
const b = fs.readFileSync(out), pe = b.readUInt32LE(0x3c); b.writeUInt16LE(2, pe + 0x5c); // 改成視窗程式，不跳黑色主控台
fs.writeFileSync('release/別管那雪.exe', b); for (const f of [out, 'release/sea.json', 'release/files.json']) fs.rmSync(f);
console.log(`release/別管那雪.exe ${(b.length / 1e6).toFixed(0)} MB`);
