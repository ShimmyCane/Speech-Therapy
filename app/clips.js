// Family voice clips for the Twisters tab: record, keep, share and play.
// A grown-up's recording of a line is kept on this device (IndexedDB) and, when signed in, shared through
// the private 'speech-therapy' bucket so other devices get it. The child's own tries are never passed here.
import * as store from './store.js';

const BUCKET = 'speech-therapy';
const FOLDER = 'twisters';
const DB_NAME = 'speech-clips';
const STORE = 'clips';

const cache = new Map(); // key -> { blob, remoteAt, dirty }  (dirty = not yet sent to the family)
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
export const onClips = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const clipState = { error: '', persistent: true };

/* ---------- on this device ---------- */
let dbp = null;
const openDB = () => (dbp ||= new Promise((res, rej) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE);
  req.onsuccess = () => res(req.result);
  req.onerror = () => rej(req.error);
}));
const notKept = () => { clipState.persistent = false; clipState.error = 'This browser will not keep recordings after the page closes.'; };

const loaded = (async () => {
  try {
    const db = await openDB();
    await new Promise((res, rej) => {
      const req = db.transaction(STORE).objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return res();
        const v = c.value;
        cache.set(c.key, { blob: new Blob([v.buf], { type: v.type }), remoteAt: v.remoteAt, dirty: v.dirty });
        c.continue();
      };
      req.onerror = () => rej(req.error);
    });
  } catch (_) { notKept(); }
  emit();
})();

async function keep(key, rec) {
  cache.set(key, rec);
  try {
    const buf = await rec.blob.arrayBuffer(); // stored as bytes: older iPads lose Blobs in IndexedDB
    const db = await openDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ buf, type: rec.blob.type, remoteAt: rec.remoteAt, dirty: rec.dirty }, key);
      tx.oncomplete = res;
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  } catch (_) { notKept(); }
}

export const hasClip = (key) => cache.has(key);
export const getClip = (key) => cache.get(key)?.blob || null;
export const isShared = (key) => cache.has(key) && !cache.get(key).dirty;
export async function saveClip(key, blob) {
  await loaded;
  await keep(key, { blob, remoteAt: cache.get(key)?.remoteAt || null, dirty: true });
  emit();
  sync();
}

/* ---------- shared with the family ---------- */
let running = null;
let again = false;
export function sync() {
  if (running) { again = true; return running; }
  running = doSync().finally(() => { running = null; if (again) { again = false; sync(); } });
  return running;
}
async function doSync() {
  await loaded;
  const sb = store.client();
  if (!sb) return;
  try {
    // Send first, so a new recording made here is not replaced by an older shared one.
    const sent = [];
    for (const [key, r] of cache) {
      if (!r.dirty) continue;
      const { error } = await sb.storage.from(BUCKET).upload(`${FOLDER}/${key}`, r.blob, { upsert: true, contentType: r.blob.type || 'audio/mp4', cacheControl: '0' });
      if (error) throw error;
      sent.push([key, r.blob]);
    }
    const { data, error } = await sb.storage.from(BUCKET).list(FOLDER, { limit: 1000 });
    if (error) throw error;
    const remote = new Map(data.filter((f) => f.id).map((f) => [f.name, f.updated_at]));
    for (const [key, blob] of sent) {
      if (cache.get(key)?.blob === blob) await keep(key, { blob, remoteAt: remote.get(key) || null, dirty: false });
    }
    emit();
    for (const [key, at] of remote) {
      const have = cache.get(key);
      if (have && (have.dirty || have.remoteAt === at)) continue;
      const got = await sb.storage.from(BUCKET).download(`${FOLDER}/${key}`);
      if (got.error) throw got.error;
      if (cache.get(key) !== have) continue; // recorded again while downloading
      await keep(key, { blob: got.data, remoteAt: at, dirty: false });
      emit();
    }
    if (clipState.persistent) clipState.error = '';
  } catch (e) { clipState.error = 'Could not share recordings: ' + (e.message || e); }
  emit();
}

/* ---------- microphone ---------- */
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
// Starts recording. Returns { stop, done }: done resolves with the sound when stopped (or after maxMs).
export async function record(maxMs) {
  if (!canRecord()) throw new Error('This browser cannot record. Open the app from its https web address in Safari or Chrome.');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  try {
    const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks = [];
    let timer = null;
    const done = new Promise((res, rej) => {
      rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      rec.onerror = (e) => { clearTimeout(timer); release(); rej(e.error || new Error('The recorder stopped with an error.')); };
      rec.onstop = () => { clearTimeout(timer); release(); res(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' })); };
    });
    const stop = () => { if (rec.state !== 'inactive') rec.stop(); };
    rec.start();
    timer = setTimeout(stop, maxMs);
    return { stop, done };
  } catch (e) { release(); throw e; }
}

/* ---------- playback: one player, so an iPad lets it carry on after the first tap ---------- */
const audio = new Audio();
let finishCurrent = null;
export function stopPlay() { audio.pause(); finishCurrent?.(false); }
// Resolves true when the clip played to the end, false when it was stopped or could not play.
// Slow speed changes the pace only; the voice keeps its pitch.
export function play(blob, rate = 1) {
  stopPlay();
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const finish = (ok) => { if (finishCurrent !== finish) return; finishCurrent = null; audio.onended = audio.onerror = null; URL.revokeObjectURL(url); resolve(ok); };
    finishCurrent = finish;
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.src = url;
    audio.preservesPitch = true;
    audio.webkitPreservesPitch = true;
    audio.defaultPlaybackRate = audio.playbackRate = rate;
    audio.play().catch(() => finish(false));
  });
}
