#!/usr/bin/env node
// Fixed-angle screenshots for the devlog: the same camera spots every milestone, so eras compare side by side.
//
//   npm run dev                                   # in another terminal
//   node tools/snapshot.mjs <name> [url]          # writes docs/devlog/img/<name>/<spot>.jpg
//   LOOK=toon node tools/snapshot.mjs <name> [url]   # same, forcing the toon look (default: whatever the game picks)
//
// Saved as JPEG (quality 85) to keep the repo small over many milestones.
// <name> is usually the milestone tag, e.g. v0.4-timed-run. url defaults to http://localhost:5199.
// Needs Google Chrome. Uses the dev-only ?preview flag and the window.game handle from src/main.ts.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [name, base = 'http://localhost:5199'] = process.argv.slice(2);
if (!name) {
  console.error('usage: node tools/snapshot.mjs <name> [url]');
  process.exit(1);
}

/** Camera spots: feet position, yaw (0 = looking down -z, the length of the facility), pitch. */
const SPOTS = [
  { id: 'spawn', pos: [0, 0.05, 9.5], yaw: 0, pitch: 0 },
  { id: 'range', pos: [-13, 0.05, 10], yaw: 0, pitch: 0 },
  { id: 'room1-door', pos: [10, 0.05, -1], yaw: -0.49, pitch: 0 },
  { id: 'overwatch', pos: [15, 1.25, 0.5], yaw: 1.22, pitch: -0.15 },
  { id: 'room2', pos: [9.5, 0.05, 8], yaw: -2.12, pitch: 0 },
];

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9334;
const outDir = join('docs', 'devlog', 'img', name);
mkdirSync(outDir, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--window-size=1280,720', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'killhouse-snap-'))}`, 'about:blank',
], { stdio: 'ignore' });
const bail = (msg) => { console.error(msg); chrome.kill(); process.exit(1); };
setTimeout(() => bail('timed out'), 90_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let page;
for (let i = 0; i < 40 && !page; i++) {
  await sleep(250);
  try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {}
}
if (!page) bail('could not reach Chrome');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  pending.get(m.id)?.(m);
  pending.delete(m.id);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;

await send('Page.navigate', { url: `${base}/?preview` });
for (let i = 0; i < 40 && !(await run('!!window.game')); i++) await sleep(250);
if (!(await run('!!window.game'))) bail('game did not load (is the dev server running?)');

if (process.env.LOOK) await run(`window.game.look?.set(${JSON.stringify(process.env.LOOK)})`);

for (const s of SPOTS) {
  await run(`(() => {
    const g = window.game, p = g.player;
    p.body.setTranslation({ x: ${s.pos[0]}, y: ${s.pos[1]}, z: ${s.pos[2]} }, true);
    p.yaw = ${s.yaw}; p.pitch = ${s.pitch};
    g.run?.abort(); g.level.resetTargets?.(); // targets standing, whatever era
  })()`);
  await sleep(900);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  writeFileSync(join(outDir, `${s.id}.jpg`), Buffer.from(shot.result.data, 'base64'));
  console.log('wrote', join(outDir, `${s.id}.jpg`));
}
ws.close();
chrome.kill();
process.exit(0);
