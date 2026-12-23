// Twisters tab: S and SH tongue twisters, poems and short stories in English and Mandarin.
// Two modes. "Record our voices": a grown-up records each line once. "Listen & copy": the child hears a
// family voice (never a computer voice), has a turn, and hears both back to back.
import { TWISTERS } from './twisters_data.js';
import * as clips from './clips.js';
import * as store from './store.js';
import { currentLang } from './data.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = { open: null, mode: 'listen', rec: null, starting: false, now: null, tries: new Map() };
let box = null;
let hooks = { toast: () => {}, setLang: () => {} };

const items = () => TWISTERS[currentLang()];
const current = () => items().find((x) => x.id === view.open) || null;
const keyOf = (item, i) => `${item.id}-${i + 1}`;
const lineCount = (item) => item.lines.filter((_, i) => clips.hasClip(keyOf(item, i))).length;

/* ---------- the text, with S and SH coloured ---------- */
function enHTML(line) {
  return esc(line).replace(/\[([^\]]+)\]/g, '<mark class="s">$1</mark>').replace(/\{([^}]+)\}/g, '<mark class="sh">$1</mark>');
}
function zhHTML([hanzi, pinyin]) {
  const syl = pinyin.split(' ');
  const out = [];
  let k = 0;
  let lead = '';
  for (const c of hanzi) {
    if (/[一-鿿]/.test(c)) {
      const p = syl[k++] || '';
      const cls = p.startsWith('sh') ? ' sh' : p.startsWith('s') ? ' s' : '';
      out.push({ html: `${lead}<span class="zc${cls}"><small>${esc(p)}</small><b>${c}</b></span>` });
      lead = '';
    } else if (c === '“' || !out.length) lead += `<span class="zp">${c}</span>`;
    else out[out.length - 1].html += `<span class="zp">${c}</span>`; // punctuation stays with its character
  }
  return out.map((o) => `<span class="zg">${o.html}</span>`).join('');
}
const textHTML = (line) => (Array.isArray(line) ? `<div class="tw-text zh" lang="zh">${zhHTML(line)}</div>` : `<div class="tw-text" lang="en">${enHTML(line)}</div>`);
const soundBadge = (f) => `<span><mark class="s">S</mark>${f === 'both' ? ' <mark class="sh">SH</mark>' : ''}</span>`;

/* ---------- screens ---------- */
function langHTML() {
  const zh = currentLang() === 'zh';
  return `<div class="toggle2 tw-toggle"><button class="btn lang${zh ? '' : ' on'}" data-tw="lang" data-v="en">English</button><button class="btn lang${zh ? ' on' : ''}" data-tw="lang" data-v="zh">中文</button></div>`;
}
function modeHTML() {
  return `<div class="toggle2 tw-toggle"><button class="btn lang${view.mode === 'listen' ? ' on' : ''}" data-tw="mode" data-v="listen">👂 Listen &amp; copy</button><button class="btn lang${view.mode === 'record' ? ' on' : ''}" data-tw="mode" data-v="record">🎙️ Record our voices</button></div>`;
}
function statusHTML() {
  if (clips.clipState.error) return `<p class="note tw-bad">⚠ ${esc(clips.clipState.error)}</p>`;
  if (view.mode !== 'record') return '';
  return `<p class="note">${store.syncState.signedIn ? '☁️ Signed in: recordings are shared with the family.' : 'Recordings stay on this device. Sign in under ⚙️ Settings to share them.'}</p>`;
}
function listHTML() {
  const name = esc(store.active().name);
  return `<div class="card">
      <h2>Tongue twisters</h2>
      <p class="note">${view.mode === 'record' ? 'Open one and record it line by line, slowly and clearly.' : `Pick one. ${name} listens to our voice, then copies it.`}</p>
      ${langHTML()}
      ${modeHTML()}
      <p class="tw-key"><mark class="s">S</mark> snake sound &nbsp; <mark class="sh">SH</mark> hush sound</p>
      ${statusHTML()}
    </div>
    <div class="tw-list">${items().map((it) => {
      const n = lineCount(it);
      return `<button class="tw-item" data-tw="open" data-v="${it.id}">
        <span class="tw-icon">${it.icon}</span>
        <span class="tw-name"><b>${esc(it.title)}</b><small>${it.gloss ? esc(it.gloss) + ' · ' : ''}${esc(it.kind)}</small></span>
        <span class="tw-meta">${soundBadge(it.focus)}<small>${n === it.lines.length ? '✅ ready' : n ? `🎙️ ${n}/${it.lines.length}` : 'not recorded'}</small></span>
      </button>`;
    }).join('')}</div>`;
}
function lineHTML(item, i) {
  const key = keyOf(item, i);
  const has = clips.hasClip(key);
  const rec = view.rec?.key === key ? view.rec.kind : null;
  let buttons;
  let note = '';
  if (view.mode === 'record') {
    buttons = `<button class="btn pink tw-big" data-tw="rec" data-v="${i}">${rec === 'model' ? '⏹ Stop' : has ? '🎙️ Record again' : '🎙️ Record'}</button>
      <button class="btn sky" data-tw="listen" data-v="${i}"${has ? '' : ' disabled'}>▶ Check it</button>`;
    note = rec ? 'Recording… tap Stop when done.' : has ? (clips.isShared(key) ? '✓ saved and shared' : '✓ saved on this device') : '';
  } else {
    const mine = view.tries.has(key);
    buttons = `<button class="btn sky tw-big" data-tw="listen" data-v="${i}"${has ? '' : ' disabled'}>▶ Listen</button>
      <button class="btn" data-tw="slow" data-v="${i}"${has ? '' : ' disabled'}>🐢 Slow</button>
      <button class="btn mint tw-big" data-tw="turn" data-v="${i}">${rec === 'try' ? '⏹ Stop' : '🎤 My turn'}</button>
      ${mine ? `<button class="btn sun tw-big" data-tw="both" data-v="${i}">👂 ${has ? 'Us, then me' : 'Hear me'}</button>` : ''}`;
    note = rec ? 'Your turn! Say it, then tap Stop.' : has ? '' : 'Not recorded yet. A grown-up can read it out loud.';
  }
  return `<div class="card tw-line${view.now === key ? ' now' : ''}${rec ? ' rec' : ''}">
    ${textHTML(item.lines[i])}
    <div class="row tw-btns">${buttons}</div>
    ${note ? `<p class="note">${note}</p>` : ''}
  </div>`;
}
function itemHTML(item) {
  const list = items();
  const at = list.indexOf(item);
  const next = list[(at + 1) % list.length];
  const any = lineCount(item) > 0;
  return `<div class="card">
      <div class="row between"><button class="btn small" data-tw="back">◀ All</button><button class="btn small" data-tw="open" data-v="${next.id}">Next ▶</button></div>
      <h2 class="tw-title">${item.icon} ${esc(item.title)}</h2>
      <p class="note center">${item.gloss ? esc(item.gloss) + ' · ' : ''}${esc(item.kind)} · ${esc(item.source)} · ${soundBadge(item.focus)}</p>
      ${modeHTML()}
      ${view.mode === 'listen' && any ? '<div class="row tw-btns"><button class="btn sun tw-big" data-tw="all">▶ Play it all</button></div>' : ''}
      ${statusHTML()}
    </div>
    ${item.lines.map((_, i) => lineHTML(item, i)).join('')}`;
}
function draw() {
  if (!box?.isConnected) return;
  const item = current();
  box.innerHTML = item ? itemHTML(item) : listHTML();
}

/* ---------- actions ---------- */
function cancelRec() {
  if (view.rec) { view.rec.cancelled = true; view.rec.handle.stop(); view.rec = null; }
}
function quiet() { clips.stopPlay(); view.now = null; }
async function toggleRec(key, kind) {
  if (view.starting) return;
  const running = view.rec;
  if (running) {
    running.handle.stop();
    if (running.key === key && running.kind === kind) return;
    await running.finished;
  }
  quiet();
  view.starting = true;
  try {
    const handle = await clips.record(kind === 'model' ? 20000 : 15000);
    const rec = { key, kind, handle };
    view.rec = rec;
    rec.finished = handle.done.then(async (blob) => {
      if (view.rec === rec) view.rec = null;
      if (rec.cancelled) return;
      if (!blob.size) hooks.toast('That came out empty. Check the microphone and try again.', true);
      else if (kind === 'model') await clips.saveClip(key, blob);
      else view.tries.set(key, blob);
      draw();
    }).catch((e) => { view.rec = null; hooks.toast(e.message, true); draw(); });
  } catch (e) {
    hooks.toast(e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site in the browser settings.' : e.message, true);
  }
  view.starting = false;
  draw();
}
async function playLines(parts) {
  for (const [key, blob, rate] of parts) {
    view.now = key; draw();
    const ok = await clips.play(blob, rate);
    if (view.now !== key) return; // something else was tapped
    if (!ok) break;
  }
  view.now = null; draw();
}
function onTap(e) {
  const b = e.target.closest('[data-tw]');
  if (!b) return;
  const act = b.dataset.tw;
  const v = b.dataset.v;
  if (act === 'lang') { if (v !== currentLang()) { leave(); hooks.setLang(v); } return; }
  if (act === 'mode') { cancelRec(); quiet(); view.mode = v; return draw(); }
  if (act === 'open' || act === 'back') { leave(); view.open = act === 'open' ? v : null; draw(); window.scrollTo({ top: 0 }); return; }
  const item = current();
  if (!item) return;
  if (act === 'all') {
    cancelRec();
    return playLines(item.lines.map((_, i) => keyOf(item, i)).filter(clips.hasClip).map((k) => [k, clips.getClip(k), 1]));
  }
  const key = keyOf(item, Number(v));
  if (act === 'rec') return toggleRec(key, 'model');
  if (act === 'turn') return toggleRec(key, 'try');
  cancelRec();
  if (act === 'listen' || act === 'slow') return playLines([[key, clips.getClip(key), act === 'slow' ? 0.75 : 1]]);
  if (act === 'both') return playLines([clips.getClip(key), view.tries.get(key)].filter(Boolean).map((blob) => [key, blob, 1]));
}

/* ---------- used by main.js ---------- */
export function renderTwisters(root, h) {
  hooks = h;
  box = document.createElement('div');
  box.addEventListener('click', onTap);
  root.appendChild(box);
  draw();
}
// Stop sound and microphone, and forget the child's tries.
export function leave() { cancelRec(); quiet(); view.tries.clear(); }
export const noteLabel = () => `Twisters · ${current()?.title || 'the list'}`;
clips.onClips(() => { if (!view.rec) draw(); });
