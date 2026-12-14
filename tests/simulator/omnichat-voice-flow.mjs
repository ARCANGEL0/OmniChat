import fs from 'node:fs';
const base=process.env.OMNICHAT_SIM_URL || 'http://127.0.0.1:9898';
const app=process.env.OMNICHAT_APP_URL || 'http://127.0.0.1:5173';
const out='docs/screenshots/glasses';
fs.mkdirSync(out,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let lastLogID=0;let actionStartID=0;const seenLogs=[];
async function logs(){const payload=await (await fetch(`${base}/api/console?since_id=${lastLogID}`)).json();seenLogs.push(...payload.entries);for(const entry of payload.entries){if(/voice state|review scroll|review tap/.test(entry.message))console.log(`[sim] ${entry.message}`);}if(payload.entries.length)lastLogID=Math.max(...payload.entries.map(entry=>entry.id));return seenLogs;}
async function input(action){await logs();actionStartID=lastLogID;const r=await fetch(`${base}/api/input`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});if(!r.ok)throw new Error(`${action}: ${r.status}`);await wait(250);}
async function until(text,timeout=60000){for(let i=0;i<timeout/250;i++){if((await logs()).some(e=>e.id>actionStartID&&e.message.includes(text)))return;await wait(250);}throw new Error(`missing ${text}`);}
async function untilRecordedOrError(){for(let i=0;i<240;i++){const entries=await logs();if(entries.some(e=>e.id>actionStartID&&(e.message.includes('voice state recorded')||e.message.includes('voice state error'))))return;await wait(250);}throw new Error('recording did not finalize');}
async function shot(name){const r=await fetch(`${base}/api/screenshot/glasses`);fs.writeFileSync(`${out}/${name}.png`,Buffer.from(await r.arrayBuffer()));}
await until('accounts ready');await until('native render complete networks');
await input('click');await until('native render complete chats');await input('click');await until('native render complete conversation');
await input('click');await until('voice state recording');await until('voice pcm received');await shot('voice-recording');
await input('click');await untilRecordedOrError();await until('native render complete dialog rebuilt');await wait(500);await shot('voice-actions');
await input('down');await until('native render complete dialog upgraded');await input('click');await until('voice state transcribing');await until('voice state review');await until('native render complete review rebuilt');await wait(500);await shot('voice-review');
await input('down');await until('native render complete review upgraded');
await input('down');await until('native render complete review upgraded');
await input('click');await until('voice state rewriting');await until('native render complete rewriting rebuilt');await shot('voice-rewrite-loading');
await until('voice state review');await until('native render complete review rebuilt');await wait(500);await shot('voice-rewrite');
await shot('voice-review-actions');await input('click');await until('voice state idle');
const sentResponse=await fetch(`${app}/v1/chats/japanese/messages`,{headers:{Authorization:'Bearer demo-token'}});
const sentMessages=await sentResponse.json();
if(sentMessages.items?.[0]?.text!=='Fixture corrected transcript')throw new Error('corrected transcript was not sent');
await input('click');await until('voice state recording');await until('voice pcm received');await input('click');await untilRecordedOrError();
await until('native render complete dialog rebuilt');await wait(500);await input('click');await until('voice state idle');
const errors=(await logs()).filter(e=>e.level==='error'||/uncaught|unhandled|render failed|Voice action failed/i.test(e.message));
if(errors.length)throw new Error(JSON.stringify(errors,null,2));
console.log('Voice simulator flow passed: PCM recording, transcribe/review/send text, audio upload/send');
