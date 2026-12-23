// Notes for improvement: saved on this device first, then in the family table gen_notes when signed in,
// so every note has an open / done status that the next round of work can read.
import * as store from './store.js';

const KEY = 'speech.notes.v1';
const PROJECT = 'Speech Therapy';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let notes = [];
try { notes = JSON.parse(localStorage.getItem(KEY)) || []; } catch (_) { /* start empty */ }
let draft = '';
let filter = 'open';
let error = '';
let card = null; // the panel on screen, if the drawer is open

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(notes)); } catch (_) { error = 'This browser would not save the note on this device.'; }
}
const row = (n) => ({ identifier: n.id, project: PROJECT, sub_project: n.page, status: n.status, description: n.text.slice(0, 2000),
  item: n.label.slice(0, 200), identifiers: {}, version: n.version, noted_at: n.at });

function add(text, ctx, version) {
  notes.unshift({ id: `ST-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`.toUpperCase(), at: new Date().toISOString(),
    status: 'open', text, page: ctx.page, label: ctx.label, version, synced: false, changed: false });
  persist(); paint(); sync();
}
function setStatus(id, status) {
  const n = notes.find((x) => x.id === id);
  if (!n) return;
  n.status = status; n.changed = true;
  persist(); paint(); sync();
}

/* ---------- the family list ---------- */
let running = null;
let again = false;
export function sync() {
  if (running) { again = true; return running; }
  running = doSync().finally(() => { running = null; if (again) { again = false; sync(); } });
  return running;
}
async function doSync() {
  const sb = store.client();
  if (!sb) return paint();
  try {
    for (const n of notes.filter((x) => !x.synced)) {
      const status = n.status;
      const res = await sb.from('gen_notes').insert(row(n));
      if (res.error && res.error.code !== '23505') throw res.error; // 23505: it is already there
      n.synced = true;
      if (!res.error && n.status === status) n.changed = false;
    }
    for (const n of notes.filter((x) => x.synced && x.changed)) {
      const status = n.status;
      const res = await sb.from('gen_notes').update({ status }).eq('identifier', n.id);
      if (res.error) throw res.error;
      if (n.status === status) n.changed = false;
    }
    const res = await sb.from('gen_notes').select('identifier,sub_project,status,description,item,version,noted_at')
      .eq('project', PROJECT).order('noted_at', { ascending: false }).limit(300);
    if (res.error) throw res.error;
    for (const r of res.data) {
      const have = notes.find((x) => x.id === r.identifier);
      const fresh = { id: r.identifier, at: r.noted_at, status: r.status, text: r.description, page: r.sub_project, label: r.item, version: r.version, synced: true, changed: false };
      if (!have) notes.push(fresh);
      else if (!have.changed) Object.assign(have, fresh);
    }
    error = '';
  } catch (e) { error = 'The family list did not answer: ' + (e.message || e); }
  persist(); paint();
}

/* ---------- the panel ---------- */
function paint() {
  if (!card?.isConnected) return;
  const signedIn = store.syncState.signedIn;
  const waiting = notes.filter((n) => !n.synced || n.changed).length;
  card.querySelector('#n-status').innerHTML = error ? `<span class="tw-bad">⚠ ${esc(error)}</span>`
    : signedIn ? (waiting ? `Sending ${waiting}…` : '☁️ Saved in the family list.')
      : `On this device only${waiting ? ` (${waiting} waiting)` : ''}. <button class="btn small mint" id="n-signin">Sign in to save to the family list</button>`;
  const shown = notes.filter((n) => filter === 'all' || n.status === 'open')
    .sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || Date.parse(b.at) - Date.parse(a.at));
  card.querySelector('#n-list').innerHTML = shown.length ? shown.map((n) => `<li>
      <div class="note">${n.status === 'open' ? '📝 open' : `✅ ${esc(n.status)}`} · ${esc(n.label || n.page)} · ${new Date(n.at).toLocaleDateString()}${n.synced ? '' : ' · on this device only'}</div>
      <div class="n-text">${esc(n.text)}</div>
      <button class="btn small" data-note="${esc(n.id)}" data-to="${n.status === 'open' ? 'done' : 'open'}">${n.status === 'open' ? 'Mark done' : 'Reopen'}</button>
    </li>`).join('') : `<li class="note">${filter === 'open' ? 'No open notes.' : 'No notes yet.'}</li>`;
}
export function notesCardHTML(ctx) {
  return `<div class="card" id="n-card"><h2>📝 Notes for improvement</h2>
    <p class="note">About: ${esc(ctx.label)}</p>
    <textarea id="n-box" rows="3" placeholder="What would make this better?">${esc(draft)}</textarea>
    <div class="row wrap" style="margin-top:8px"><button class="btn mint" id="n-save">Save note</button>
      <button class="btn small" id="n-copy">Copy notes</button>
      <select id="n-filter" aria-label="Which notes"><option value="open"${filter === 'open' ? ' selected' : ''}>Open</option><option value="all"${filter === 'all' ? ' selected' : ''}>All</option></select></div>
    <p class="note" id="n-status"></p>
    <ul class="log" id="n-list"></ul></div>`;
}
// getContext: what is on screen now. onSignIn: take the person to the sign-in form.
export function wireNotes(root, { getContext, version, onSignIn, toast }) {
  card = root.querySelector('#n-card');
  const box = card.querySelector('#n-box');
  box.addEventListener('input', () => { draft = box.value; });
  card.querySelector('#n-filter').addEventListener('change', (e) => { filter = e.target.value; paint(); });
  card.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'n-save') {
      const text = box.value.trim();
      if (!text) return toast('Write the note first.', true);
      box.value = draft = '';
      add(text, getContext(), version);
      toast('Note saved.');
    } else if (b.id === 'n-copy') {
      const out = JSON.stringify(notes, null, 2);
      if (navigator.clipboard) navigator.clipboard.writeText(out).then(() => toast('Notes copied.'), () => window.prompt('Copy the notes:', out));
      else window.prompt('Copy the notes:', out);
    } else if (b.id === 'n-signin') onSignIn();
    else if (b.dataset.note) setStatus(b.dataset.note, b.dataset.to);
  });
  paint();
  sync();
}
