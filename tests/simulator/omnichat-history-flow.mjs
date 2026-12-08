const base = process.env.OMNICHAT_SIM_URL || 'http://127.0.0.1:9898';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function input(action) {
  const response = await fetch(`${base}/api/input`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
  if (!response.ok) throw new Error(`${action}: ${response.status}`);
}
async function logs() { return (await (await fetch(`${base}/api/console?since_id=0`)).json()).entries; }
async function until(text, timeout = 60000) {
  for (let index = 0; index < timeout / 250; index++) {
    if ((await logs()).some(entry => entry.message.includes(text))) return;
    await wait(250);
  }
  throw new Error(`missing ${text}`);
}
await fetch(`${base}/api/console`, { method: 'DELETE' });
await until('accounts ready');
await until('native render complete networks');
await input('click');
await until('native render complete chats');
await input('down');
await input('click');
await until('native render complete conversation');
for (let index = 0; index < 25; index++) {
  await input('up');
  await wait(120);
}
await until('older messages loaded');
await until('native render complete conversation');
const errors = (await logs()).filter(entry => entry.level === 'error' || /render failed|Could not load older messages/i.test(entry.message));
if (errors.length) throw new Error(JSON.stringify(errors, null, 2));
console.log('History flow passed: loaded and navigated beyond the initial 20-message page');
