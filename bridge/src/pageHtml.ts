/** The Bridge page. Plain HTML with a little script that polls /state. */
export function pageHtml(key: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OmniChat Bridge</title>
<style>
  :root { color-scheme: dark; --bg: #0b0b0c; --card: #151517; --line: #26262a; --text: #f4f4f5; --muted: #9a9aa1; --amber: #f5b74e; --green: #6cffa0; --red: #ff7a7a; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 880px; margin: 0 auto; padding: 40px 24px 56px; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 28px; }
  h1 { margin: 0; font-size: 22px; letter-spacing: -0.01em; }
  h1 span { color: var(--amber); }
  .pills { display: flex; flex-wrap: wrap; gap: 8px; }
  .pill { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); font-size: 13px; }
  .pill i { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
  .pill.good i { background: var(--green); } .pill.bad i { background: var(--red); } .pill.wait i { background: var(--amber); }
  .steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
  section { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 22px; }
  h2 { margin: 0 0 4px; font-size: 16px; }
  h2 small { color: var(--amber); font-weight: 600; margin-right: 6px; }
  p { margin: 8px 0; color: var(--muted); }
  .button { display: inline-block; margin-top: 10px; padding: 10px 16px; border: 0; border-radius: 10px; background: var(--amber); color: #1b1305; font: 600 14px/1 inherit; text-decoration: none; cursor: pointer; }
  .button.quiet { background: transparent; color: var(--muted); border: 1px solid var(--line); }
  details { margin-top: 14px; color: var(--muted); }
  summary { cursor: pointer; }
  input[type=password] { width: 100%; margin-top: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); color: var(--text); font: inherit; }
  .qr { display: grid; place-items: center; margin: 14px 0; padding: 14px; background: #fff; border-radius: 14px; }
  .qr img { width: 100%; max-width: 240px; image-rendering: pixelated; }
  .code { font: 600 15px/1.6 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0.06em; color: var(--text); word-spacing: 0.3em; }
  .ok { color: var(--green); }
  footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; color: var(--muted); font-size: 14px; }
  label { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<main>
  <header>
    <h1>OmniChat <span>Bridge</span></h1>
    <div class="pills">
      <span class="pill" id="beeper-pill"><i></i><b>Beeper Desktop</b></span>
      <span class="pill" id="relay-pill"><i></i><b>Relay</b></span>
      <span class="pill" id="phone-pill"><i></i><b>Phone</b></span>
    </div>
  </header>

  <div class="steps">
    <section>
      <h2><small>1</small>Beeper Desktop</h2>
      <div id="beeper-ok" hidden><p class="ok">Signed in. The Bridge can read and send your chats for OmniChat.</p></div>
      <div id="beeper-unreachable" hidden>
        <p>Beeper Desktop isn't answering. Open it, then turn on <b>Settings → Integrations → Allow connections</b>.</p>
      </div>
      <div id="beeper-signin" hidden>
        <p>Let the Bridge use Beeper Desktop on this computer. Your phone never gets this permission, only the Bridge.</p>
        <a class="button" href="/signin?key=${key}">Sign in with Beeper</a>
        <details>
          <summary>Use an access token instead</summary>
          <p>In Beeper Desktop, open <b>Settings → Integrations</b>, select <b>+</b> next to Approved connections, create a token and paste it here. Turn on <b>Allow sensitive actions</b> so you can send replies.</p>
          <form id="token-form"><input type="password" id="token" placeholder="Beeper access token" autocomplete="off"><button class="button" type="submit">Save token</button></form>
        </details>
      </div>
    </section>

    <section>
      <h2><small>2</small>Pair your phone</h2>
      <p>Open OmniChat on your phone, tap <b>Scan pairing code</b> and point the camera at this code.</p>
      <div class="qr"><img id="qr" alt="Pairing code" src="/qr.svg?key=${key}"></div>
      <p>Can't scan it? Type this code instead:</p>
      <p class="code" id="typed"></p>
    </section>
  </div>

  <footer>
    <label><input type="checkbox" id="start-at-login"> Start OmniChat Bridge when I log in</label>
    <button class="button quiet" id="new-code" type="button">Make a new pairing code</button>
  </footer>
</main>
<script>
  const key = ${JSON.stringify(key)};
  const call = (path, body) => fetch(path, { method: body ? 'POST' : 'GET', headers: { 'X-Bridge-Key': key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const pill = (id, tone, label) => { const el = document.getElementById(id); el.className = 'pill ' + tone; el.querySelector('b').textContent = label; };
  const show = (id, visible) => { document.getElementById(id).hidden = !visible; };
  let lastCode = '';

  async function refresh() {
    let state;
    try { state = await (await call('/state')).json(); } catch { return pill('relay-pill', 'bad', 'Bridge stopped'); }
    const beeper = { ok: ['good', 'Beeper connected'], 'signed-out': ['wait', 'Beeper sign-in needed'], unreachable: ['bad', 'Beeper not running'] }[state.beeper];
    const relay = { online: ['good', 'Relay online'], connecting: ['wait', 'Connecting to relay'], offline: ['bad', 'Relay offline, retrying'], unauthorized: ['bad', 'Relay refused this code'], paused: ['wait', 'Relay paused for maintenance, retrying'] }[state.relay];
    pill('beeper-pill', ...beeper);
    pill('relay-pill', ...relay);
    pill('phone-pill', state.phones ? 'good' : 'wait', state.phones ? 'Phone connected' : 'Waiting for your phone');
    show('beeper-ok', state.beeper === 'ok');
    show('beeper-unreachable', state.beeper === 'unreachable');
    show('beeper-signin', state.beeper === 'signed-out');
    document.getElementById('typed').textContent = state.typedCode;
    document.getElementById('start-at-login').checked = state.startAtLogin;
    if (lastCode && lastCode !== state.typedCode) document.getElementById('qr').src = '/qr.svg?key=' + key + '&t=' + Date.now();
    lastCode = state.typedCode;
  }

  document.getElementById('token-form').addEventListener('submit', async event => {
    event.preventDefault();
    await call('/token', { token: document.getElementById('token').value });
    document.getElementById('token').value = '';
    refresh();
  });
  document.getElementById('start-at-login').addEventListener('change', event => call('/start-at-login', { enabled: event.target.checked }));
  document.getElementById('new-code').addEventListener('click', async () => {
    if (!confirm('Make a new pairing code? Phones paired with the old one will need to scan the new one.')) return;
    await call('/new-code', {});
    refresh();
  });
  refresh();
  setInterval(refresh, 2000);
</script>
</body>
</html>`;
}
