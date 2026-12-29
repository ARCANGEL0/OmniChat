// Voice-note playback. Beeper's API doesn't give the duration (attachments only carry fileName,
// fileSize, mimeType and isVoiceNote, checked live on 02.11.), so it comes from the audio
// element's loadedmetadata after the fetch. The bar is drawn by transportLine in
// pages/MediaViewerPage.ts. On iOS, WKWebView may refuse to play without a real user gesture;
// play() then fails quietly and the bar stays paused.

// Each load gets its own record, so late events from a replaced note can't touch the current one.
interface Note {
  id: string;
  audio?: HTMLAudioElement; // set once the file has been fetched
  objectUrl?: string;
  duration: number;
  ready: boolean;
  playing: boolean;
  ended: boolean;
  blocked: boolean;
  playWhenReady: boolean;
}

let note: Note | null = null;
let speed = 1; // kept from one note to the next

export function voiceDur(): number { return note?.duration ?? 0; }
export function voicePos(): number { return note?.audio?.currentTime || 0; }
export function voicePlaying(): boolean { return note?.playing ?? false; }
export function voiceReady(): boolean { return note?.ready ?? false; }
export function voiceMsgId(): string | null { return note?.id ?? null; }
/** True when the WebView refused playback that a touch did not start. */
export function voiceBlocked(): boolean { return note?.blocked ?? false; }
export function getVoiceSpeed(): number { return speed; }

/** Takes effect on the note that is already playing. */
export function setVoiceSpeed(rate: number): void {
  speed = rate;
  if (note?.audio) note.audio.playbackRate = rate;
}

/** fetchAudio is the caller's fetcher because it knows the Beeper connection. False if the load failed or a newer one took over. */
export async function loadVoice(url: string, id: string, fetchAudio: (url: string) => Promise<Response> = fetch, autoplay = false): Promise<boolean> {
  unloadVoice();
  const current: Note = { id, duration: 0, ready: false, playing: false, ended: false, blocked: false, playWhenReady: autoplay };
  note = current;
  try {
    const response = await fetchAudio(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    if (note !== current) return false;
    attachAudio(current, blob);
    return true;
  } catch (error) {
    if (note === current) unloadVoice();
    console.warn('[voice] load failed:', String(error).slice(0, 140));
    return false;
  }
}

function attachAudio(current: Note, blob: Blob): void {
  const audio = new Audio();
  audio.preload = 'auto';
  audio.addEventListener('loadedmetadata', () => markReady(current, audio));
  audio.addEventListener('play', () => { current.playing = true; });
  audio.addEventListener('pause', () => { if (!current.ended) current.playing = false; });
  audio.addEventListener('ended', () => {
    current.playing = false;
    current.ended = true;
  });
  current.objectUrl = URL.createObjectURL(blob);
  current.audio = audio;
  audio.src = current.objectUrl;
  // A blob the WebView has seen before can have its metadata before the listener gets a chance.
  if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) markReady(current, audio);
}

function markReady(current: Note, audio: HTMLAudioElement): void {
  current.duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  current.ready = true;
  if (!current.playWhenReady) return;
  current.playWhenReady = false;
  void play(current, audio);
}

async function play(current: Note, audio: HTMLAudioElement): Promise<void> {
  // Setting a source resets playbackRate to the default, so apply the speed again here.
  audio.playbackRate = speed;
  try {
    await audio.play();
    current.blocked = false;
    console.log(`[voice] playing, dur=${current.duration.toFixed(1)}s rate=${speed}`);
  } catch (error) {
    current.playing = false;
    current.blocked = true;
    console.warn('[voice] play rejected:', String(error).slice(0, 160));
  }
}

/** A tap before the note has loaded queues playback for when the metadata arrives. */
export function toggleVoice(): 'play' | 'pause' | 'restart' | 'pending' | 'none' {
  const audio = note?.audio;
  if (!note || !audio) return 'none';
  if (!note.ready) {
    note.playWhenReady = true;
    return 'pending';
  }
  if (!note.ended && !audio.paused) {
    audio.pause();
    note.playing = false;
    return 'pause';
  }
  const restart = note.ended;
  if (restart) {
    audio.currentTime = 0;
    note.ended = false;
  }
  // The play event comes later, and the UI reads voicePlaying() straight after the tap.
  note.playing = true;
  void play(note, audio);
  return restart ? 'restart' : 'play';
}

/** Skip forward or back, clamped to the note. */
export function seekVoice(deltaSeconds: number): void {
  const audio = note?.audio;
  if (!note || !audio || !note.ready) return;
  const limit = note.duration || audio.duration || 0;
  audio.currentTime = Math.max(0, Math.min(limit, audio.currentTime + deltaSeconds));
  if (note.ended && audio.currentTime < limit) note.ended = false;
}

export function stopVoice(): void {
  if (!note) return;
  note.playWhenReady = false;
  note.audio?.pause();
  note.playing = false;
  note.ended = false;
}

export function unloadVoice(): void {
  const old = note;
  stopVoice();
  note = null;
  if (!old?.audio) return;
  old.audio.removeAttribute('src');
  if (old.objectUrl) URL.revokeObjectURL(old.objectUrl);
}
