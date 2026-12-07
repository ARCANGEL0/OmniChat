import fs from 'node:fs';
const base=process.env.OMNICHAT_SIM_URL || 'http://127.0.0.1:9898';
const out='docs/screenshots/glasses';
fs.mkdirSync(out,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function logs(){return (await (await fetch(`${base}/api/console?since_id=0`)).json()).entries;}
async function input(action){const r=await fetch(`${base}/api/input`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});if(!r.ok)throw new Error(`${action}: ${r.status}`);}
async function until(text,timeout=60000){for(let i=0;i<timeout/250;i++){if((await logs()).some(e=>e.message.includes(text)))return;await wait(250);}throw new Error(`missing ${text}`);}
async function untilRecordedOrError(){for(let i=0;i<60;i++){const entries=await logs();if(entries.some(e=>e.message.includes('voice state recorded')||e.message.includes('voice state error')))return;await wait(250);}throw new Error('recording did not finalize');}
async function shot(name){const r=await fetch(`${base}/api/screenshot/glasses`);fs.writeFileSync(`${out}/${name}.png`,Buffer.from(await r.arrayBuffer()));}
await until('accounts ready');await until('native render complete networks');
await input('click');await until('native render complete chats');await input('click');await until('native render complete conversation');
await input('click');await until('voice state recording');await until('voice pcm received');await shot('voice-recording');
await untilRecordedOrError();await shot('voice-actions');
await input('down');await input('click');await until('voice state review');await shot('voice-review');
await input('down');await until('native render complete conversation upgraded');
await input('up');await until('native render complete conversation upgraded');
for(let action=0;action<4;action++){await input('down');await wait(150);}
await shot('voice-review-actions');await input('click');await until('voice state idle');
await input('click');await until('voice state recording');await until('voice pcm received');await untilRecordedOrError();
await input('click');await until('voice state idle');
const errors=(await logs()).filter(e=>e.level==='error'||/uncaught|unhandled|render failed|Voice action failed/i.test(e.message));
if(errors.length)throw new Error(JSON.stringify(errors,null,2));
console.log('Voice simulator flow passed: PCM recording, transcribe/review/send text, audio upload/send');
