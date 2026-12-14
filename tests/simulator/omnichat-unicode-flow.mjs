import fs from 'node:fs';
const base = process.env.OMNICHAT_SIM_URL || 'http://127.0.0.1:9898';
const out = 'docs/screenshots/glasses';
fs.mkdirSync(out, { recursive: true });
let lastLog = 0;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function input(action) {
  const response = await fetch(`${base}/api/input`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
  if (!response.ok) throw new Error(`${action}: ${response.status}`);
}
async function logs() { return (await (await fetch(`${base}/api/console?since_id=0`)).json()).entries; }
async function shot(name) {
  const response = await fetch(`${base}/api/screenshot/glasses`);
  if (!response.ok) throw new Error(`screenshot ${name}: ${response.status}`);
  fs.writeFileSync(`${out}/${name}.png`, Buffer.from(await response.arrayBuffer()));
}
async function until(text, timeout = 20000) {
  for (let i = 0; i < timeout / 250; i++) {
    const match = (await logs()).find(entry => entry.id > lastLog && entry.message.includes(text));
    if (match) { lastLog = match.id; return match; }
    await wait(250);
  }
  throw new Error(`missing ${text}`);
}
async function rendered(route, images = false) {
  await until(`native render complete ${route}`);
  if (images) await until('image jobs complete');
}
await until('accounts ready');
await rendered('networks');
await input('click');
await rendered('chats', true);
await shot('unicode-chats');
await input('click');
await rendered('conversation', true);
await shot('unicode-conversation');
await input('up');
await rendered('conversation');
await input('down');
await rendered('conversation');
await input('long_press');
await rendered('message-card');
await shot('message-card');
await input('long_press_release');
await input('click');
await rendered('focused-image', true);
await shot('focused-image');
await input('up');
await rendered('focused-image', true);
await shot('focused-image-zoom');
await input('double_click');
await rendered('message-card');
await shot('message-card-back');
await input('context_menu');
await until('"sysEvent":{"eventType":4}');
await input('down');
await input('click');
await rendered('conversation', true);
await input('up');
await rendered('conversation');
await input('long_press');
await rendered('message-card');
await shot('text-action-card');
await input('long_press_release');
await input('click');
await rendered('conversation', true);
const errors = (await logs()).filter(entry => entry.level === 'error' || /render failed|image update failed|unhandled/i.test(entry.message));
if (errors.length) throw new Error(JSON.stringify(errors, null, 2));
console.log('Unicode flow passed: Japanese list, action cards, image zoom, and Reply');
