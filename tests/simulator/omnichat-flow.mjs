import fs from 'node:fs';
const base = process.env.OMNICHAT_SIM_URL || 'http://127.0.0.1:9898';
const out = 'docs/screenshots/glasses';
fs.mkdirSync(out, { recursive: true });
let lastLog = 0;
let menuEvents = 0;
let menuCloses = 0;
async function input(action) {
  const response = await fetch(`${base}/api/input`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
  if (!response.ok) throw new Error(`${action}: ${response.status} ${await response.text()}`);
}
async function logs() {
  const response = await fetch(`${base}/api/console?since_id=0`);
  return (await response.json()).entries;
}
async function shot(name) {
  const response = await fetch(`${base}/api/screenshot/glasses`);
  if (!response.ok) throw new Error(`screenshot ${name}: ${response.status}`);
  fs.writeFileSync(`${out}/${name}.png`, Buffer.from(await response.arrayBuffer()));
}
async function waitMenuOpen() {
  for (let attempt = 0; attempt < 240; attempt++) {
    const opens = (await logs()).filter(entry => entry.message.includes('"sysEvent":{"eventType":4}'));
    if (opens.length > menuEvents) { menuEvents = opens.length; return; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Context menu did not open');
}
async function waitMenuClose() {
  for (let attempt = 0; attempt < 240; attempt++) {
    const closes = (await logs()).filter(entry => entry.message.includes('"sysEvent":{"eventType":5}'));
    if (closes.length > menuCloses) { menuCloses = closes.length; await new Promise(resolve => setTimeout(resolve, 350)); return; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Context menu did not close');
}
async function waitRoute(route, screenshot) {
  for (let attempt = 0; attempt < 240; attempt++) {
    const entries = await logs();
    const match = entries.find(entry => entry.id > lastLog && entry.message.startsWith(`[OmniChat] native render complete ${route} `));
    const latest = entries.filter(entry => entry.id > lastLog && entry.message.startsWith(`[OmniChat] native render complete ${route} `));
    if (match || latest.length) {
      lastLog = Math.max(lastLog, ...(match ? [match.id] : latest.map(entry => entry.id)));
      await shot(screenshot);
      console.log(`confirmed ${route}: ${screenshot}`);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`No ${route} render observed`);
}
async function waitUpgrade(route, kind) {
  for (let attempt = 0; attempt < 240; attempt++) {
    const match = (await logs()).find(entry => entry.id > lastLog && entry.message === `[OmniChat] native render complete ${route} ${kind}`);
    if (match) { lastLog = match.id; return; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`No ${route} ${kind} render observed`);
}
await waitRoute('networks', 'networks');
for (let attempt = 0; attempt < 240; attempt++) {
  if ((await logs()).some(entry => entry.message.startsWith('[OmniChat] accounts ready '))) break;
  if (attempt === 239) throw new Error('Accounts did not load');
  await new Promise(resolve => setTimeout(resolve, 250));
}
await input('click');
await waitRoute('chats', 'chats');
await input('down');
await waitUpgrade('chats', 'upgraded');
await input('up');
await waitUpgrade('chats', 'upgraded');
await input('click');
await waitRoute('conversation', 'conversation');
await input('context_menu');
await waitMenuOpen();
// Conversation menu: View message, Reply, Change app, Archive.
await input('down');
await input('down');
await input('down');
await input('click');
await waitMenuClose();
await waitRoute('chats', 'after-archive');
await input('context_menu');
await waitMenuOpen();
await input('down');
await input('click');
await waitMenuClose();
await waitRoute('chats', 'archived-chats');
await input('context_menu');
await waitMenuOpen();
await input('click');
await waitRoute('networks', 'change-app');
const errors = (await logs()).filter(entry => entry.level === 'error' || /uncaught|unhandled|render failed/i.test(entry.message));
if (errors.length) throw new Error(JSON.stringify(errors, null, 2));
console.log('Simulator flow complete with no console errors');
