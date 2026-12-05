// LectureNotes Web (lite): drop a recording, get notes, flashcards and a quiz, all inside this browser.
// The recording is decoded into memory, transcribed, and released. It is never saved; only the notes are kept
// (IndexedDB, on this device). Mandatory by design (ADR-064).
const $ = (s, r = document) => r.querySelector(s);
const SR = 16000;
const MODELS = {
  fast: { asr: 'onnx-community/whisper-base.en', label: 'Fast (Whisper base, about 80 MB)' },
  better: { asr: 'onnx-community/whisper-small.en', label: 'Better (Whisper small, about 250 MB)' },
};
let LLM = 'onnx-community/Qwen3.5-0.8B-Text-ONNX';   // the worker reports the one it uses on this device

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
const fmt = (s) => { s = Math.max(0, Math.round(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : ''; };

// ---------------------------------------------------------------- storage (notes only, never audio)
const DB = {
  db: null,
  async open() {
    if (this.db) return this.db;
    this.db = await new Promise((res, rej) => {
      const r = indexedDB.open('lecturenotes-web', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('lectures', { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this.db;
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('lectures', mode);
      const out = fn(t.objectStore('lectures'));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  },
  all() { return this.tx('readonly', (s) => s.getAll()); },
  get(id) { return this.tx('readonly', (s) => s.get(id)); },
  put(l) { return this.tx('readwrite', (s) => s.put(l)); },
  del(id) { return this.tx('readwrite', (s) => s.delete(id)); },
};

// ---------------------------------------------------------------- the worker
let worker = null;
const waiting = new Map();
let onEvent = () => {};
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if ((m.type === 'generated' || m.type === 'error') && waiting.has(m.id)) {
      const { res, rej } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.type === 'error') rej(new Error(m.message)); else res(m.text);
      return;
    }
    onEvent(m);
  };
  return worker;
}
let nextId = 1;
function ask(messages, max) {
  const id = nextId++;
  return new Promise((res, rej) => {
    waiting.set(id, { res, rej });
    getWorker().postMessage({ type: 'generate', id, model: LLM, messages, max_new_tokens: max });
  });
}

// ---------------------------------------------------------------- reading the recording into memory
async function decode(file) {
  const buf = await file.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  let audio;
  try { audio = await ctx.decodeAudioData(buf); } finally { ctx.close(); }
  const off = new OfflineAudioContext(1, Math.ceil(audio.duration * SR), SR);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return out.getChannelData(0).slice();   // our own copy; the decoded original is released with `audio`
}

// ---------------------------------------------------------------- notes from the transcript
function sections(segs) {
  const out = [];
  let cur = [], words = 0;
  for (const s of segs) {
    cur.push(s);
    words += s.text.split(/\s+/).length;
    if (words >= 850) { out.push(cur); cur = []; words = 0; }
  }
  if (cur.length) {
    if (out.length && words < 250) out[out.length - 1].push(...cur); else out.push(cur);
  }
  return out;
}
function parseJSON(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let s = text.slice(a, b + 1);
  for (let i = 0; i < 2; i++) {
    try { return JSON.parse(s); } catch { s = s.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"'); }
  }
  return null;
}
const SYSTEM = 'You write clear study notes from a lecture transcript for a student. Use only what the transcript says. Never invent facts. Reply with JSON only.';
async function noteSection(seg) {
  const text = seg.map((s) => s.text).join(' ');
  const user = `Transcript part:\n"""${text}"""\n\nWrite JSON with these keys:\n` +
    '{"heading": "4 to 8 words naming the topic", "summary": "one or two sentences", ' +
    '"points": ["the key points, one short sentence each, 4 to 8 items"], ' +
    '"terms": [{"term": "a term the lecturer explains", "meaning": "its meaning in a few words"}], ' +
    '"compare_names": ["thing A", "thing B"], "compare": [{"aspect": "what differs", "first": "for thing A", "second": "for thing B"}], ' +
    '"questions": [{"q": "a question to test yourself", "a": "its short answer"}]}\n' +
    'Leave "compare" empty if the part compares nothing. Give 2 or 3 questions.';
  const raw = await ask([{ role: 'system', content: SYSTEM }, { role: 'user', content: user }], 700);
  const j = parseJSON(raw) || {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  let points = arr(j.points).map(String).map((s) => s.trim()).filter(Boolean);
  if (!points.length) points = raw.split('\n').map((l) => l.replace(/^[\s*•-]+/, '').trim()).filter((l) => l.length > 12 && !/[{}]/.test(l)).slice(0, 8);
  return {
    heading: String(j.heading || '').trim() || `Part starting ${fmt(seg[0].start)}`,
    summary: String(j.summary || '').trim(),
    points,
    terms: arr(j.terms).filter((t) => t && t.term && t.meaning).map((t) => ({ term: String(t.term), meaning: String(t.meaning) })),
    names: arr(j.compare_names).slice(0, 2).map(String),
    compare: arr(j.compare).filter((c) => c && c.aspect && (c.first || c.second)).map((c) => ({ aspect: String(c.aspect), first: String(c.first || ''), second: String(c.second || '') })),
    questions: arr(j.questions).filter((q) => q && q.q && q.a).map((q) => ({ q: String(q.q), a: String(q.a) })),
    start: seg[0].start, end: seg[seg.length - 1].end,
  };
}
async function overview(parts) {
  const user = 'Part summaries of one lecture:\n' + parts.map((p, i) => `${i + 1}. ${p.heading}: ${p.summary}`).join('\n') +
    '\n\nWrite JSON: {"title": "a short title for the lecture", "overview": "two or three sentences", "takeaways": ["3 to 5 key takeaways"]}';
  const j = parseJSON(await ask([{ role: 'system', content: SYSTEM }, { role: 'user', content: user }], 300)) || {};
  return { title: String(j.title || '').trim(), overview: String(j.overview || '').trim(), takeaways: (Array.isArray(j.takeaways) ? j.takeaways : []).map(String) };
}

// ---------------------------------------------------------------- the run (new lecture)
const state = { file: null, busy: false };
function setStep(key, status, text) {
  const li = document.querySelector(`[data-step="${key}"]`);
  if (!li) return;
  li.className = 'step ' + status;
  if (text != null) li.querySelector('.st').textContent = text;
}
async function run() {
  if (state.busy || !state.file) return;
  state.busy = true;
  const title0 = $('#title').value.trim();
  const quality = $('#quality').value;
  const started = Date.now();
  const clock = setInterval(() => { $('#elapsed').textContent = fmt((Date.now() - started) / 1000); }, 1000);
  $('#progress').hidden = false;
  $('#make').disabled = true;
  ['read', 'models', 'asr', 'notes', 'cards', 'delete'].forEach((k) => setStep(k, '', ''));
  let file = state.file;
  let audio = null;
  const downloads = {};
  onEvent = (m) => {
    if (m.type === 'download') {
      downloads[m.file] = [m.loaded, m.total];
      const [l, t] = Object.values(downloads).reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
      setStep('models', 'run', `${(l / 1e6).toFixed(0)} of ${(t / 1e6).toFixed(0)} MB (first time only)`);
    } else if (m.type === 'asr-progress') {
      setStep('models', 'done', 'ready');
      setStep('asr', 'run', `${Math.round(m.done * 100)}%`);
    } else if (m.type === 'llm') {
      LLM = m.model;
    } else if (m.type === 'tokens') {
      $('#tokens').textContent = `${m.n} words written`;
    }
  };
  try {
    setStep('read', 'run', file.name);
    audio = await decode(file);
    const duration = audio.length / SR;
    setStep('read', 'done', `${fmt(duration)} of audio`);
    setStep('models', 'run', 'loading');
    const segs = await new Promise((res, rej) => {
      const prev = onEvent;
      onEvent = (m) => {
        if (m.type === 'transcript') { onEvent = prev; res(m); } else if (m.type === 'error') { onEvent = prev; rej(new Error(m.message)); } else prev(m);
      };
      const copy = audio;
      audio = null;                                                // hand the only copy to the worker
      getWorker().postMessage({ type: 'transcribe', model: MODELS[quality].asr, audio: copy }, [copy.buffer]);
    });
    // the recording is now gone: transferred to the worker, transcribed and dropped there
    file = null; state.file = null; $('#file').value = '';
    setStep('asr', 'done', `${segs.segments.length} lines · ${segs.device === 'webgpu' ? 'graphics card' : 'processor'}`);
    setStep('delete', 'done', 'deleted from this tab (it was only ever in memory)');
    if (!segs.segments.length) throw new Error('No speech was found in the recording.');
    const groups = sections(segs.segments);
    const parts = [];
    for (let i = 0; i < groups.length; i++) {
      setStep('notes', 'run', `part ${i + 1} of ${groups.length}`);
      parts.push(await noteSection(groups[i]));
    }
    setStep('notes', 'done', `${parts.length} parts`);
    setStep('cards', 'run', 'overview');
    const ov = await overview(parts);
    setStep('cards', 'done', `${parts.reduce((n, p) => n + p.terms.length + p.questions.length, 0)} cards`);
    const all = await DB.all();
    const lec = {
      id: `${Date.now()}`, title: title0 || ov.title || `Lecture ${all.length + 1}`, date: today(), created: Date.now(),
      duration, overview: ov.overview, takeaways: ov.takeaways, sections: parts, transcript: segs.segments,
      models: { speech: MODELS[quality].asr, notes: LLM, device: segs.device }, source: state.fileName || '',
    };
    await DB.put(lec);
    clearInterval(clock);
    $('#progress').hidden = true;
    resetNew();
    location.hash = '#lecture/' + lec.id;
  } catch (e) {
    clearInterval(clock);
    audio = null; file = null; state.file = null; $('#file').value = '';
    setStep('delete', 'done', 'deleted from this tab');
    const net = /fetch|network|load|404|403|CORS/i.test(e.message);
    $('#run-error').textContent = 'That did not work: ' + e.message +
      (net ? ' The models could not be downloaded: check the connection (the first run needs about 1 GB), or open the full website if this is a preview.' : '');
  } finally {
    state.busy = false;
    $('#make').disabled = !canMake();
  }
}

// ---------------------------------------------------------------- views
const canMake = () => !!state.file && $('#consent').checked && !state.busy;
function resetNew() {
  $('#title').value = '';
  $('#consent').checked = false;
  $('#file-name').textContent = '';
  $('#drop').classList.remove('has-file');
  $('#make').disabled = true;
}
function chooseFile(f) {
  if (!f) return;
  state.file = f;
  state.fileName = f.name;
  $('#file-name').textContent = `${f.name} · ${(f.size / 1048576).toFixed(1)} MB`;
  $('#drop').classList.add('has-file');
  $('#make').disabled = !canMake();
}

async function showLibrary() {
  $('#lecture').hidden = true;
  $('#home').hidden = false;
  const list = (await DB.all()).sort((a, b) => b.created - a.created);
  const box = $('#saved');
  box.replaceChildren(...(list.length ? list.map((l) => h('a', { class: 'card', href: '#lecture/' + l.id },
    h('strong', null, l.title), h('span', { class: 'date' }, niceDate(l.date)),
    h('span', { class: 'meta' }, `${fmt(l.duration)} · ${l.sections.length} parts · audio deleted`))) : [h('p', { class: 'muted' }, 'Lectures you make here are saved in this browser, without their recordings.')]));
}

function md(l) {
  const lines = [`# ${l.title}`, '', `${niceDate(l.date)} · ${fmt(l.duration)}`, ''];
  if (l.overview) lines.push(l.overview, '');
  if (l.takeaways.length) lines.push('## Key takeaways', ...l.takeaways.map((t) => `- ${t}`), '');
  for (const s of l.sections) {
    lines.push(`## ${s.heading} (${fmt(s.start)})`, '');
    if (s.summary) lines.push(`*In short:* ${s.summary}`, '');
    lines.push(...s.points.map((p) => `- ${p}`), '');
    if (s.compare.length) {
      lines.push(`| | ${s.names[0] || 'First'} | ${s.names[1] || 'Second'} |`, '|---|---|---|', ...s.compare.map((c) => `| ${c.aspect} | ${c.first} | ${c.second} |`), '');
    }
    if (s.terms.length) lines.push('**Terms**', ...s.terms.map((t) => `- **${t.term}**: ${t.meaning}`), '');
    if (s.questions.length) lines.push('**Test yourself**', ...s.questions.map((q) => `- ${q.q} *(${q.a})*`), '');
  }
  return lines.join('\n');
}

async function showLecture(id) {
  const l = await DB.get(id);
  if (!l) { location.hash = ''; return; }
  $('#home').hidden = true;
  const v = $('#lecture');
  v.hidden = false;
  const pages = [['Overview', overviewPage(l)], ...l.sections.map((s, i) => [`${i + 1} ${s.heading}`, partPage(s, i)]), ['Flashcards', cardsPage(l)], ['Quiz', quizPage(l)], ['Transcript', transcriptPage(l)]];
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div', { class: 'pages' });
  const show = (k) => {
    [...tabs.children].forEach((t, j) => t.classList.toggle('on', j === k));
    body.replaceChildren(pages[k][1]);
  };
  pages.forEach(([name], k) => tabs.append(h('button', { type: 'button', role: 'tab', onclick: () => show(k) }, name)));
  const title = h('h1', { contenteditable: 'true', spellcheck: 'false', title: 'Click to rename' }, l.title);
  title.addEventListener('blur', async () => { const t = title.textContent.trim(); if (t && t !== l.title) { l.title = t; await DB.put(l); } });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  const exportBtn = h('a', { class: 'btn', download: `${l.title.replace(/[^\w -]+/g, '')}.md`, href: URL.createObjectURL(new Blob([md(l)], { type: 'text/markdown' })) }, 'Export notes (Markdown)');
  v.replaceChildren(
    h('a', { href: '#', class: 'back' }, '← All lectures'),
    title, h('p', { class: 'date' }, niceDate(l.date)),
    h('p', { class: 'meta' }, `${fmt(l.duration)} · `, h('span', { class: 'ok' }, 'recording deleted'), ` · made in this browser with ${l.models.device === 'webgpu' ? 'the graphics card' : 'the processor'}`),
    h('div', { class: 'actions' }, exportBtn, h('button', { class: 'btn danger', type: 'button', onclick: async () => {
      if (confirmDel.hidden) { confirmDel.hidden = false; return; }
      await DB.del(l.id); location.hash = '';
    } }, 'Delete lecture'), confirmDel),
    tabs, body);
  show(0);
}
const confirmDel = h('span', { class: 'muted', hidden: true }, 'Press again to delete for good.');

function overviewPage(l) {
  return h('section', { class: 'page' },
    l.overview ? h('p', { class: 'lead' }, l.overview) : null,
    l.takeaways.length ? [h('h3', null, 'Key takeaways'), h('ol', null, l.takeaways.map((t) => h('li', null, t)))] : null,
    h('h3', null, 'At a glance'),
    h('div', { class: 'scroll' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Part'), h('th', null, 'Time'), h('th', null, 'In short'))),
      h('tbody', null, l.sections.map((s, i) => h('tr', null, h('th', null, `${i + 1}. ${s.heading}`), h('td', null, fmt(s.start)), h('td', null, s.summary)))))),
    h('p', { class: 'ai' }, 'Written by a small AI model running in your browser. Check important points against the transcript.'));
}
function partPage(s, i) {
  return h('section', { class: 'page' },
    h('p', { class: 'eyebrow' }, `Part ${i + 1} · ${fmt(s.start)} to ${fmt(s.end)}`),
    h('h2', null, s.heading),
    s.summary ? h('p', { class: 'inshort' }, h('b', null, 'In short '), s.summary) : null,
    h('ul', { class: 'points' }, s.points.map((p) => h('li', null, p))),
    s.compare.length ? [h('h3', null, 'Compared'), h('div', { class: 'scroll' }, h('table', { class: 'cmp' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, s.names[0] || 'First'), h('th', null, s.names[1] || 'Second'))),
      h('tbody', null, s.compare.map((c) => h('tr', null, h('th', null, c.aspect), h('td', null, c.first), h('td', null, c.second))))))] : null,
    s.terms.length ? [h('h3', null, 'Terms'), h('dl', { class: 'terms' }, s.terms.map((t) => [h('dt', null, t.term), h('dd', null, t.meaning)]))] : null,
    s.questions.length ? [h('h3', null, 'Test yourself'), h('ul', { class: 'qs' }, s.questions.map((q) => h('li', null, h('details', null, h('summary', null, q.q), h('p', null, q.a)))))] : null);
}
function cardsPage(l) {
  const cards = l.sections.flatMap((s) => [...s.terms.map((t) => [t.term, t.meaning]), ...s.questions.map((q) => [q.q, q.a])]);
  if (!cards.length) return h('section', { class: 'page' }, h('p', { class: 'muted' }, 'No flashcards in this lecture.'));
  let k = 0, back = false;
  const face = h('button', { type: 'button', class: 'flash', onclick: () => { back = !back; draw(); } });
  const count = h('span', { class: 'muted' });
  const draw = () => { face.textContent = cards[k][back ? 1 : 0]; face.classList.toggle('back', back); count.textContent = `${k + 1} of ${cards.length} · ${back ? 'answer' : 'question'}`; };
  const go = (d) => { k = (k + d + cards.length) % cards.length; back = false; draw(); };
  draw();
  return h('section', { class: 'page' }, face, h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => go(-1) }, 'Previous'), count, h('button', { class: 'btn', type: 'button', onclick: () => go(1) }, 'Next')));
}
function quizPage(l) {
  const qs = l.sections.flatMap((s) => s.questions);
  if (!qs.length) return h('section', { class: 'page' }, h('p', { class: 'muted' }, 'No questions in this lecture.'));
  let knew = 0, done = 0;
  const score = h('p', { class: 'score' }, `0 of ${qs.length} answered`);
  return h('section', { class: 'page' }, h('p', null, 'Answer each question out loud, then check and be honest.'), score,
    h('ol', { class: 'quiz' }, qs.map((q) => {
      const li = h('li', null, h('p', null, h('b', null, q.q)));
      const ans = h('p', { class: 'ans', hidden: true }, q.a);
      const rate = h('div', { class: 'actions', hidden: true },
        h('button', { class: 'btn', type: 'button', onclick: () => mark(true) }, 'I knew it'), h('button', { class: 'btn', type: 'button', onclick: () => mark(false) }, 'Not yet'));
      const mark = (ok) => { rate.hidden = true; done++; if (ok) knew++; li.classList.add(ok ? 'right' : 'wrong'); score.textContent = `${done} of ${qs.length} answered · ${knew} known`; };
      li.append(h('button', { class: 'btn', type: 'button', onclick: (e) => { e.target.remove(); ans.hidden = false; rate.hidden = false; } }, 'Check'), ans, rate);
      return li;
    })));
}
function transcriptPage(l) {
  return h('section', { class: 'page transcript' }, l.transcript.map((s) => h('p', null, h('span', { class: 'ts' }, fmt(s.start)), s.text)));
}

function route() {
  const m = /^#lecture\/(\w+)/.exec(location.hash);
  if (m) showLecture(m[1]); else showLibrary();
}

// ---------------------------------------------------------------- wiring
const drop = $('#drop');
$('#file').addEventListener('change', () => chooseFile($('#file').files[0]));
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); chooseFile(e.dataTransfer.files && e.dataTransfer.files[0]); });
$('#consent').addEventListener('change', () => { $('#make').disabled = !canMake(); });
$('#make').addEventListener('click', run);
$('#quality').replaceChildren(...Object.entries(MODELS).map(([k, v]) => h('option', { value: k }, v.label)));
window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', (e) => { if (state.busy) { e.preventDefault(); e.returnValue = ''; } });
(async () => {
  let gpu = false;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch { /* none */ }
  $('#device').textContent = gpu ? 'Your browser can use the graphics card: fastest.' : 'No graphics card access in this browser: it will use the processor, which is slower. Chrome or Edge on a laptop is fastest.';
  route();
})();
