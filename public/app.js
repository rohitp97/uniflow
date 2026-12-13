import { understand, keytermsAhead } from './lib/understand.js';
import { boardingIndex, fareFor, progressFromGps } from './lib/route.js';
import { label, typeName, say, stopName, readback, passName, ask, nearest, LANGUAGE_NAMES } from './lib/i18n.js';
import { recordRequest } from './lib/audio.js';
import { reply } from './lib/reply.js';

const TYPES = ['adult', 'child', 'senior', 'ladies_free'];
const CONCESSIONS = new Set(['child', 'senior', 'ladies_free']);
const SILENCE_MS = 6000;
const DICTATION_MS = 20000; // Wispr Flow types only after the speaker finishes
const SETTLE_MS = 700; // Wispr Flow pastes the whole sentence at once
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

const SAMPLES = [
  'Silk Board ge eradu ticket', 'Electronic City, do adult ek bachcha', 'Madiwala ondu senior citizen, ondu child',
  'ಸಿಲ್ಕ್ ಬೋರ್ಡ್ ಗೆ ಎರಡು ಟಿಕೆಟ್', 'मडिवाला दो टिकट', 'மடிவாளா ஒரு டிக்கெட்', 'సిల్క్ బోర్డ్ కి రెండు టికెట్',
  'hospital ke paas ek ticket', 'Infosys ondu ticket', 'Kudlu Gate ondu ladies ticket',
  'arre phone kaun utha raha tha Silk Board do ticket kal milte office mein',
  'Silk Board two adults, no, one adult one child', 'silk bode eradu', 'Majestic ondu ticket', 'Whitefield ek ticket', 'kal office mein meeting tha yaar',
  'ondu daily pass', 'pass ide', 'Silk Board kitna hai?', 'me and my wife to Madiwala', 'next stop', 'BTM Layout ge ondu',
];

const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

const state = {
  data: null, routes: [], sarvam: false, progress: 0, gps: null,
  settings: { screenLang: 'en', listenLang: 'hi-IN', engine: 'auto', mute: false, route: null, ...stored('bolo.settings', {}) },
  trip: stored('bolo.trip', []), misheard: stored('bolo.misheard', []),
  order: null, fails: 0, stopListening: null,
};
const screen = document.getElementById('screen');
const panel = document.getElementById('panel');
const machine = document.getElementById('machine');

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}
function svg(markup) {
  const holder = document.createElement('div');
  holder.innerHTML = markup; // static markup only, never speech
  return holder.firstElementChild;
}
const t = (key) => label(state.settings.screenLang, key);
// Every screen but the start and the printed ticket has one Back, always in the top-left corner.
const backBar = (onclick) => h('div', { class: 'backbar' }, h('button', { class: 'back-link', type: 'button', 'data-key': 'back', onclick }, '‹ ', t('back')));
const button = (text, onclick, kind = '', key = null) => h('button', { class: `btn ${kind}`, type: 'button', onclick, ...(key && { 'data-key': key }) }, text);
// A new screen slides in once; a redraw of the same screen (a counter tap) changes in place.
const redraw = (...children) => screen.replaceChildren(...children.flat().filter(Boolean));
const show = (...children) => {
  redraw(...children);
  screen.scrollTop = 0;
  screen.classList.remove('swap');
  void screen.offsetWidth;
  screen.classList.add('swap');
};
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp(node, from, to, ms = 320) {
  if (calm() || from === to) return;
  const begin = performance.now();
  node.textContent = `₹${from}`;
  const frame = (now) => {
    if (!node.isConnected) return;
    const p = Math.min(1, (now - begin) / ms);
    node.textContent = `₹${Math.round(from + (to - from) * (1 - (1 - p) ** 3))}`;
    if (p < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
const stopById = (id) => state.data.stops.find((stop) => stop.id === id);
const boarding = () => state.data.stops[Math.min(boardingIndex(state.progress), state.data.stops.length - 1)];
const stopsAhead = () => state.data.stops.slice(boardingIndex(state.progress) + 1);
const nameFor = (stop) => stopName(stop, state.settings.screenLang);

async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'failed');
  return response.json();
}
const post = (path, body) => api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/* ---------- speaking back ---------- */

let playing = null;
const voiceCache = new Map();
async function speak(text, lang, english = text) {
  if (state.settings.mute) return;
  playing?.pause();
  window.speechSynthesis?.cancel();
  if (state.sarvam && Date.now() > (state.sarvamDownUntil || 0)) {
    try {
      // A readback already heard this session ("Madivala, 2 adult, 70 rupees") plays at once.
      const cacheKey = `${lang}|${text}`;
      let clip = voiceCache.get(cacheKey);
      if (!clip) {
        const { audio, format } = await post('/api/tts', { text, language: `${lang}-IN` });
        if (audio) {
          clip = `data:audio/${format === 'mp3' ? 'mpeg' : 'wav'};base64,${audio}`;
          voiceCache.set(cacheKey, clip);
          if (voiceCache.size > 40) voiceCache.delete(voiceCache.keys().next().value);
        }
      }
      if (clip) { playing = new Audio(clip); await playing.play(); return; }
    } catch (error) {
      // A refused autoplay is not a Sarvam failure; anything else rests Sarvam so the next readback is instant.
      if (error?.name !== 'NotAllowedError') state.sarvamDownUntil = Date.now() + SARVAM_REST_MS;
    }
  }
  if (!window.speechSynthesis) return;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
  const utterance = new SpeechSynthesisUtterance(voice || lang === 'en' ? text : english);
  utterance.lang = voice ? voice.lang : 'en-IN';
  if (voice) utterance.voice = voice;
  speechSynthesis.speak(utterance);
}

/* ---------- listening ---------- */

const SARVAM_REST_MS = 120000; // after a Sarvam failure, give it two minutes before trying again

function engine() {
  const wanted = state.settings.engine;
  const sarvamUp = state.sarvam && navigator.mediaDevices && Date.now() > (state.sarvamDownUntil || 0);
  if (wanted === 'sarvam' || wanted === 'auto') { if (sarvamUp) return 'sarvam'; }
  if (wanted === 'flow') return 'flow';
  return Recognition ? 'browser' : 'flow';
}

// By default the words are a ticket request; the confirm and pay screens pass their own reader for short answers.
function listen({ onText = handle, back = home, keyterms = null } = {}) {
  state.stopListening?.();
  const mode = engine();
  const abort = new AbortController();
  let settle, silence, finished = false;
  const box = h('textarea', { 'aria-label': t('listening'), placeholder: mode === 'flow' ? 'Dictate with Wispr Flow here' : '', spellcheck: false });
  const fill = h('i');
  const meter = h('div', { class: 'meter', hidden: mode !== 'sarvam' }, fill);
  const wave = h('div', { class: 'wave', 'aria-hidden': 'true' },
    [0.55, 0.8, 1, 0.7, 0.95, 0.6, 0.85].map((k, i) => h('i', { style: `--i:${i};--k:${k}` })));
  const note = h('p', { class: 'small center' }, t('hold'));

  const stop = () => { finished = true; clearTimeout(settle); clearTimeout(silence); abort.abort(); state.stopListening = null; };
  // What the "How it decided" panel reports about hearing: which engine, how long, what went wrong.
  const meta = { engine: mode, sttMs: null, events: [] };
  const finish = (text, heardLanguage) => {
    if (finished) return;
    stop();
    if (text.trim()) onText(text, heardLanguage, meta);
    else if (onText === handle) heardNothing();
    else back();
  };
  state.stopListening = stop;

  // Wispr Flow, or a keyboard, types straight into the box.
  box.addEventListener('input', () => {
    if (meta.engine !== 'browser') meta.engine = 'typed';
    abort.abort();
    clearTimeout(silence); clearTimeout(settle);
    settle = setTimeout(() => finish(box.value), SETTLE_MS);
  });
  box.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); finish(box.value); } });

  show(backBar(() => { stop(); back(); }), wave, h('p', { class: 'mid center' }, h('span', { class: 'rec', 'aria-hidden': 'true' }), t('listening')), note, box, meter, h('div', { class: 'grow' }),
    h('div', { class: 'row' }, button(t('cancel'), () => { stop(); back(); }, '', 'cancel'), button(t('submit'), () => finish(box.value), 'go')));
  box.focus();

  const waitInBox = (message) => { if (message) note.textContent = message; clearTimeout(silence); silence = setTimeout(() => finish(box.value), DICTATION_MS); };

  const startBrowser = () => {
    const recognition = new Recognition();
    recognition.lang = state.settings.listenLang;
    recognition.interimResults = true;
    let heard = '';
    abort.signal.addEventListener('abort', () => recognition.abort());
    recognition.onresult = (event) => {
      clearTimeout(silence);
      heard = [...event.results].map((result) => result[0].transcript).join(' ');
      box.value = heard;
    };
    recognition.onerror = (event) => { if (!finished && !['aborted', 'no-speech'].includes(event.error)) waitInBox(`Voice unavailable (${event.error}). Type or dictate here.`); };
    recognition.onend = () => { if (heard && !abort.signal.aborted) finish(heard, state.settings.listenLang.slice(0, 2)); };
    silence = setTimeout(() => finish(heard), SILENCE_MS);
    try { recognition.start(); } catch { waitInBox('Voice unavailable. Type or dictate here.'); }
  };

  // Sarvam, then browser speech, then the text box, then the keypad: ticketing never stops on one failure.
  const sarvamFailed = (error) => {
    if (finished || abort.signal.aborted) return;
    if (error?.name === 'NotAllowedError') return waitInBox(t('micBlocked'));
    state.sarvamDownUntil = Date.now() + SARVAM_REST_MS;
    meta.events.push(`Sarvam failed (${error.message}). Switched to browser speech for 2 minutes.`);
    meta.engine = 'browser';
    drawPanel();
    if (!Recognition) return waitInBox(`Voice unavailable (${error.message}). Type or dictate here.`);
    note.textContent = t('fallback');
    meter.hidden = true;
    startBrowser();
  };

  if (mode === 'sarvam') {
    recordRequest({
      silenceMs: SILENCE_MS, signal: abort.signal,
      onLevel: (rms, open) => {
        fill.style.width = `${Math.min(100, rms * 400)}%`;
        meter.classList.toggle('open', open);
        wave.classList.add('live');
        wave.style.setProperty('--lvl', Math.min(1, rms * 6).toFixed(2));
      },
    }).then(async (audio) => {
      if (finished || abort.signal.aborted) return;
      if (!audio) return finish('');
      const headers = { 'content-type': 'audio/wav', 'x-keyterms': encodeURIComponent(JSON.stringify(keyterms ?? keytermsAhead(state.data, state.progress))) };
      const began = performance.now();
      const { transcript, language } = await api('/api/stt', { method: 'POST', headers, body: audio });
      meta.sttMs = Math.round(performance.now() - began);
      finish(transcript, language);
    }).catch(sarvamFailed);
  } else if (mode === 'browser') {
    startBrowser();
  } else {
    waitInBox();
  }
}

/* ---------- understanding ---------- */

function logMisheard(transcript, status, chosen = null) {
  state.misheard = [...state.misheard, { transcript, status, chosen, at: boarding().id, time: new Date().toISOString() }].slice(-100);
  store('bolo.misheard', state.misheard);
}

async function handle(transcript, heardLanguage, meta = { engine: 'sample', sttMs: null, events: [] }) {
  state.stopListening?.();
  const result = understand(transcript, state.data, state.progress, heardLanguage);
  state.trace = { transcript, meta, result, fare: null, ai: null };
  drawTrace();
  const lang = result.language;

  if (result.status === 'empty') return heardNothing();
  if (result.status === 'cancel') return home();
  if (result.status === 'fare') { state.fails = 0; return fareAnswer({ ...result, transcript }); }
  if (result.status === 'pass_sale') { state.fails = 0; return passSale({ ...result, transcript }); }
  if (result.status === 'pass_check') { state.fails = 0; return passCheck({ ...result, transcript }); }
  if (result.status === 'ok') { state.fails = 0; return confirm({ ...result, transcript }); }
  if (result.status === 'choose') { state.fails = 0; return choose({ ...result, transcript }); }
  if (result.status === 'passed' || result.status === 'off_route') {
    state.fails = 0;
    logMisheard(transcript, result.status);
    return refuse({ ...result, transcript });
  }

  // The local parser found no place. A model may suggest stops, but the conductor still picks.
  if (state.sarvam && navigator.onLine) {
    try {
      show(h('div', { class: 'grow' }), h('div', { class: 'pulse' }), h('p', { class: 'small center' }, `${t('heard')}: “${transcript}”`), h('div', { class: 'grow' }));
      // Hand-made landmarks come first in the file, then OpenStreetMap ones by how well known they are: keep the prompt short.
      const marks = (stop) => state.data.landmarks.filter((mark) => Math.hypot(mark.lat - stop.lat, mark.lng - stop.lng) < 0.01).slice(0, 8).map((mark) => mark.name);
      const stops = stopsAhead().map((stop) => ({ id: stop.id, names: Object.values(stop.name), also: stop.aliases, near: marks(stop) }));
      const began = performance.now();
      const { stopIds } = await post('/api/understand', { transcript, stops });
      state.trace.ai = { ms: Math.round(performance.now() - began), stopIds };
      drawTrace();
      if (stopIds.length) return choose({ ...result, transcript, options: stopIds.map((stopId) => ({ stopId, distance: 0, via: null })) });
    } catch { /* keep going without it */ }
  }

  logMisheard(transcript, 'no_match');
  state.fails++;
  if (state.fails >= 2) {
    state.fails = 0;
    state.trace.meta.events.push('Second miss in a row: opened the keypad.');
    drawTrace();
    return keypad(result.passengers, lang);
  }
  speak(say(lang).retry, lang, say('en').retry);
  show(backBar(home), h('div', { class: 'grow' }), h('p', { class: 'small' }, `${t('heard')}: “${transcript}”`), h('p', { class: 'mid' }, say(lang).retry),
    lang !== state.settings.screenLang && h('p', { class: 'small' }, say(state.settings.screenLang).retry), h('div', { class: 'grow' }),
    button(t('speak'), listen, 'go'), h('div', { class: 'row' }, button(t('keypad'), () => keypad(result.passengers, lang)), button(t('cancel'), home, '', 'cancel')));
}

/* ---------- screens ---------- */

function home() {
  state.stopListening?.();
  state.order = null;
  drawStrip();
  const ahead = stopsAhead();
  const online = navigator.onLine;
  show(
    h('div', { class: 'row' },
      h('div', { class: 'card' }, h('div', { class: 'small' }, t('from')), h('div', { class: 'mid' }, nameFor(boarding()))),
      h('div', { class: 'card' }, h('div', { class: 'small' }, t('next')), h('div', { class: 'mid' }, ahead[0] ? nameFor(ahead[0]) : '—'))),
    h('div', { class: 'grow' }),
    !ahead.length ? h('p', { class: 'note center' }, t('lastStop'))
      : online ? h('div', { class: 'speak-wrap' }, h('button', { class: 'speak', type: 'button', onclick: () => { state.fails = 0; listen(); } },
        svg('<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'), t('speak')))
        : h('p', { class: 'note center' }, t('offline')),
    h('div', { class: 'grow' }),
    h('p', { class: 'small center' }, 'Speech is used only to read this request. Uniflow stores no audio.'),
  );
}

function heardNothing() {
  const lang = state.settings.screenLang;
  show(backBar(home), h('div', { class: 'grow' }), h('p', { class: 'big center' }, say(lang).silence), h('div', { class: 'grow' }),
    button(t('retry'), listen, 'go'), h('div', { class: 'row' }, button(t('keypad'), () => keypad()), button(t('cancel'), home, '', 'cancel')));
}

const ICONS = {
  adult: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4.5" r="3"/><path d="M8 9h8l-1 7h-2v6h-2v-6H9z"/></svg>',
  ladies_free: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4.5" r="3"/><path d="M9.5 9h5l3.5 9h-4v4h-4v-4H6z"/></svg>',
  child: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="9" r="2.6"/><path d="M9.3 13h5.4l-.9 5h-1.1v4h-1.4v-4h-1.1z"/></svg>',
  senior: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="10.5" cy="4.5" r="3"/><path d="M6.5 9h7.5l-1 7h-2v6H9v-6H7.5z"/><rect x="16" y="11" width="1.6" height="11" rx=".8"/></svg>',
};

// Free travel for women (Shakti in Karnataka, Mahalakshmi in Telangana) is set per route.
// It is never issued from speech alone: the conductor taps it, and the app never guesses gender.
function confirm(order, { silent = false, tapped = false, editing = false } = {}) {
  state.order = order;
  const scheme = state.data.fare.womenFree;
  const counts = Object.fromEntries(TYPES.map((type) => [type, 0]));
  for (const { type, count } of order.passengers) counts[type === 'ladies_free' && !scheme ? 'adult' : type] += count;
  let womenTapped = tapped || !counts.ladies_free;
  const stop = stopById(order.stopId);
  drawStrip(stop.id);
  const lang = order.language || state.settings.screenLang;
  let first = true, bumped = null, shownTotal = null;
  const passengers = () => TYPES.filter((type) => counts[type]).map((type) => ({ type, count: counts[type] }));
  // Only what was heard is shown; Modify opens all four counters. Nothing heard opens them straight away.
  if (!passengers().length) editing = true;
  const each = Object.fromEntries(fareFor(state.data, boarding(), stop, TYPES.map((type) => ({ type, count: 1 }))).lines.map((line) => [line.type, line.each]));
  if (!silent) {
    const total = fareFor(state.data, boarding(), stop, passengers()).total;
    speak(readback(lang, stop, passengers(), total, order.via), lang, readback('en', stop, passengers(), total, order.via));
  }

  const typeLabel = (type) => (type === 'adult' ? t(scheme ? 'man' : 'adult') : t({ ladies_free: 'woman', child: 'half', senior: 'senior' }[type]));
  const tapWoman = () => h('button', { class: 'tap', type: 'button', onclick: () => { womenTapped = true; draw(); } }, `✓ ${t('tapWoman')}`);

  // The compact view: one line per kind of passenger that was heard.
  const stepper = (type) => (by) => () => {
    counts[type] = Math.min(50, Math.max(0, counts[type] + by));
    bumped = type;
    if (type === 'ladies_free') womenTapped = by > 0 || !counts.ladies_free || womenTapped;
    if (!passengers().length) editing = true; // the last one removed: open every counter to pick again
    draw();
  };
  const party = () => h('ul', { class: 'party', 'aria-label': t('passengers') }, passengers().map(({ type, count }) => {
    const waiting = type === 'ladies_free' && !womenTapped;
    const name = typeLabel(type);
    const step = stepper(type);
    return h('li', { class: waiting ? 'pending' : '' },
      svg(ICONS[type]),
      h('span', { class: 'who' }, h('strong', {}, name), h('span', { class: 'price' }, `₹${each[type]} ${t('each')} · ₹${each[type] * count}`), waiting && tapWoman()),
      h('div', { class: 'step' },
        h('button', { type: 'button', 'aria-label': `${name} −`, onclick: step(-1) }, '−'),
        h('output', { class: `count${bumped === type ? ' bump' : ''}`, 'aria-label': `${count} ${name}` }, String(count)),
        h('button', { type: 'button', 'aria-label': `${name} +`, onclick: step(1) }, '+')));
  }));

  // While modifying, a spoken "ondu child, eradu ladies" replaces the counts; a stop name is a new request.
  const sayPassengers = () => listen({
    back: () => confirm({ ...order, passengers: passengers() }, { silent: true, tapped: womenTapped, editing: true }),
    onText: (text, heardLanguage, meta) => {
      const heard = understand(text, state.data, state.progress, heardLanguage);
      const list = (items) => items.map((p) => `${p.count} × ${typeName('en', p.type)}`).join(', ') || 'none';
      // Spoken changes in Modify join the open request's "How it decided" record, like spoken yes/no.
      const note = (outcome) => {
        if (!state.trace) return;
        (state.trace.replies ??= []).push({ where: 'Modify', text, engine: meta.engine, sttMs: meta.sttMs, understood: heard.trace?.words ?? [], outcome });
        drawTrace();
      };
      // "Madiwala" while modifying changes only the stop; "Madiwala ondu child" also changes the child count.
      if (heard.status === 'ok' && heard.stopId) {
        const merged = { ...counts };
        if (heard.passengersSaid) for (const { type, count } of heard.passengers) merged[type === 'ladies_free' && !scheme ? 'adult' : type] = count;
        const kept = TYPES.filter((type) => merged[type]).map((type) => ({ type, count: merged[type] }));
        const women = merged.ladies_free || 0;
        note(`Stop changed to ${stopById(heard.stopId).name.en}${heard.via ? ` (nearest to ${heard.via})` : ''}; passengers ${heard.passengersSaid ? 'now' : 'kept'}: ${list(kept)}.`);
        return confirm({ ...order, stopId: heard.stopId, via: heard.via, options: heard.options, transcript: text, language: heard.language, passengers: kept },
          { tapped: !women || (womenTapped && women <= counts.ladies_free) });
      }
      if (!['no_match', 'empty'].includes(heard.status)) { note('Read as a new request.'); return handle(text, heardLanguage, meta); }
      const keep = { ...order, passengers: passengers() };
      if (!heard.passengersSaid) { note('No stop or passengers heard: nothing changed.'); confirm(keep, { silent: true, tapped: womenTapped, editing: true }); return noteOnScreen(`${t('heard')}: “${text}”. ${t('notAnswer')}`); }
      // "Ondu child" on top of two men is two men and a child: only the kinds named change.
      const merged = { ...counts };
      for (const { type, count } of heard.passengers) merged[type === 'ladies_free' && !scheme ? 'adult' : type] = count;
      const women = merged.ladies_free || 0;
      const kept = TYPES.filter((type) => merged[type]).map((type) => ({ type, count: merged[type] }));
      note(`Changed ${list(heard.passengers)}; passengers now: ${list(kept)}.`);
      confirm({ ...order, passengers: kept }, { tapped: !women || (womenTapped && women <= counts.ladies_free), editing: true });
    },
  });

  const card = (type) => {
    const name = typeLabel(type);
    const waiting = type === 'ladies_free' && counts.ladies_free && !womenTapped;
    const step = (by) => () => {
      counts[type] = Math.min(50, Math.max(0, counts[type] + by));
      bumped = type;
      if (type === 'ladies_free') womenTapped = by > 0 || !counts.ladies_free || womenTapped;
      draw();
    };
    return h('div', { class: `kpi${waiting ? ' pending' : counts[type] ? ' on' : ''}` },
      svg(ICONS[type]),
      h('span', { class: 'label' }, name),
      h('span', { class: 'price' }, `₹${each[type]}`),
      h('div', { class: 'step' },
        h('button', { type: 'button', 'aria-label': `${name} −`, onclick: step(-1) }, '−'),
        h('output', { class: `count${bumped === type ? ' bump' : ''}` }, String(counts[type])),
        h('button', { type: 'button', 'aria-label': `${name} +`, onclick: step(1) }, '+')),
      waiting ? tapWoman()
        : counts[type] > 0 && CONCESSIONS.has(type) && h('span', { class: 'tag' }, t('check')));
  };

  const go = (ticketOrder, fare) => (fare.total ? pay(ticketOrder, fare) : issue(ticketOrder, fare, 'free'));

  // "Haan" / "houdu" / "sari" goes on, "no" asks again, and a stop name is read as a corrected request.
  // A spoken yes never stands in for the ✓ tap on a free ticket for women.
  const answer = (text, heardLanguage, meta) => {
    const ticketOrder = { ...order, passengers: passengers() };
    const fare = fareFor(state.data, boarding(), stop, ticketOrder.passengers);
    const back = (note) => { confirm(ticketOrder, { silent: true, tapped: womenTapped }); if (note) noteOnScreen(note); };
    const said = reply(text);
    const log = (outcome) => noteReply('Confirm screen', text, meta, said, outcome);
    if (said.extra.length) {
      // "Haan, Silk Board" while Silk Board is on screen is still a yes; any other stop is a new request.
      const asRequest = understand(text, state.data, state.progress, heardLanguage);
      const same = asRequest.status === 'ok' && asRequest.stopId === stop.id;
      if (!same && !['empty', 'no_match'].includes(asRequest.status)) { log('Read as a new request.'); return handle(text, heardLanguage, meta); }
      // "Silk Board ke liye teen ticket" with Silk Board on screen: the same stop, a new count.
      if (same && !['yes', 'no'].includes(said.kind) && asRequest.passengers.length) {
        log('Same stop, new passengers: updated the ticket.');
        return confirm({ ...order, passengers: asRequest.passengers }, { tapped: !asRequest.passengers.some((p) => p.type === 'ladies_free') });
      }
    }
    if (said.kind === 'yes') {
      if (!womenTapped) { log('Yes, but the free ticket for women still needs the ✓ tap.'); return back(); }
      if (!ticketOrder.passengers.length) { log('Yes, but no passengers are counted.'); return back(); }
      log(fare.total ? 'Yes: moved to payment.' : 'Yes: free ticket printed.');
      return go(ticketOrder, fare);
    }
    if (said.kind === 'no') { log('No: listening for the request again.'); return listen(); }
    log('Not a yes or no: stayed on this screen.');
    return back(`${t('heard')}: “${text}”. ${t('notAnswer')}`);
  };
  const askByVoice = () => {
    const ticketOrder = { ...order, passengers: passengers() };
    listen({ onText: answer, back: () => confirm(ticketOrder, { silent: true, tapped: womenTapped }), keyterms: ['haan', 'houdu', 'sari', 'yes', 'no', 'illa', 'nahi'] });
  };

  const draw = () => {
    const fare = fareFor(state.data, boarding(), stop, passengers());
    noteFare(stop, fare);
    const ready = passengers().length > 0 && womenTapped;
    const ticketOrder = { ...order, passengers: passengers() };
    const totalNumber = h('span', { 'aria-hidden': 'true' }, `₹${fare.total}`);
    (first ? show : redraw)(
      backBar(() => { if (editing) { editing = false; first = true; draw(); } else home(); }),
      heardLine(order),
      h('div', { class: 'big', id: 'stop-name' }, nameFor(stop)),
      lang !== state.settings.screenLang && h('div', { class: 'small' }, stopName(stop, lang)),
      nearNote(order, stop),
      order.corrected && h('p', { class: 'note' }, t('changed')),
      order.bigGroup && h('p', { class: 'note' }, t('bigGroup')),
      // While modifying, the mic comes first: saying the change is quicker than tapping it.
      editing && navigator.onLine && voiceButton(t('sayPassengers'), sayPassengers),
      editing ? h('div', { class: 'kpis' }, TYPES.filter((type) => type !== 'ladies_free' || scheme).map(card)) : party(),
      editing
        ? button(t('changeStop'), () => pickStop(ticketOrder))
        : button(`✎ ${t('modify')}`, () => { editing = true; first = true; draw(); screen.querySelector('.kpi button')?.focus(); }, 'modify'),
      h('div', { class: 'line' }, h('span', { class: 'mid' }, t('total')), h('span', { class: 'total' }, totalNumber, h('span', { class: 'sr' }, `₹${fare.total}`))),
      !womenTapped && h('p', { class: 'note' }, t('confirmWomen')),
      h('div', { class: 'grow' }),
      // The yellow Talk key asks for "haan" / "no"; the screen does not draw a button for it.
      !editing && navigator.onLine && h('button', { class: 'btn voice talk-only', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: askByVoice }),
      h('button', { class: 'btn go', type: 'button', disabled: !ready, onclick: () => go(ticketOrder, fare) }, t('correct')),
    );
    if (shownTotal !== null) countUp(totalNumber, shownTotal, fare.total);
    shownTotal = fare.total;
    first = false;
    bumped = null;
  };
  draw();
}

const MIC = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const voiceButton = (text, onclick) => h('button', { class: 'btn voice', type: 'button', onclick }, svg(MIC), text);
const noteOnScreen = (text) => screen.querySelector('.grow')?.before(h('p', { class: 'note', role: 'status' }, text));

// Spoken answers are added to the open request's "How it decided" record.
function noteReply(where, text, meta, said, outcome) {
  if (!state.trace) return;
  (state.trace.replies ??= []).push({ where, text, engine: meta.engine, sttMs: meta.sttMs, words: said.words, outcome });
  drawTrace();
}

// "Silk Board" is a landmark, not a stop: say plainly which stop the ticket is for and how far it is.
function nearNote(order, stop) {
  if (!order.via) return null;
  const metres = order.options?.find((o) => o.stopId === stop.id)?.distance || null;
  return h('p', { class: 'note near' }, nearest(state.settings.screenLang).show(order.via, nameFor(stop), metres));
}

const heardLine = (order) => order.transcript && h('p', { class: 'small heard' }, `${t('heard')} (${LANGUAGE_NAMES[order.language]}): “${order.transcript}” `,
  h('button', { class: 'why', type: 'button', onclick: showTrace }, 'How it decided'));

// On a phone the panel sits below the machine; a smooth scroll there stalled mid-way, so jump straight to it.
function showTrace() {
  setPanel(true);
  traceSection.open = true;
  window.scrollTo({ top: traceSection.getBoundingClientRect().top + window.scrollY - 12, behavior: 'auto' });
}

// "How much to Silk Board?" gets an answer, not a ticket. The conductor can still issue one.
function fareAnswer(order) {
  const stop = stopById(order.stopId);
  drawStrip(stop.id);
  const lang = order.language;
  const each = Object.fromEntries(fareFor(state.data, boarding(), stop, TYPES.map((type) => ({ type, count: 1 }))).lines.map((line) => [line.type, line.each]));
  noteFare(stop, fareFor(state.data, boarding(), stop, [{ type: 'adult', count: 1 }]));
  const nearBit = (l) => (order.via ? `${nearest(l).say(order.via)} ` : '');
  speak(nearBit(lang) + ask(lang).fare(stopName(stop, lang), each.adult), lang, nearBit('en') + ask('en').fare(stop.name.en, each.adult));
  show(
    backBar(home),
    heardLine(order),
    h('div', { class: 'small' }, t('fareTitle')),
    h('div', { class: 'big' }, nameFor(stop)),
    nearNote(order, stop),
    h('div', { class: 'line' }, h('span', { class: 'mid' }, t('perTicket')), h('span', { class: 'total' }, `₹${each.adult}`)),
    h('div', { class: 'card small' }, `${t('half')} ₹${each.child} · ${t('senior')} ₹${each.senior}`),
    h('div', { class: 'grow' }),
    h('div', { class: 'row' }, button(t('cancel'), home, '', 'cancel'), button(t('issueTicket'), () => confirm({ ...order, status: 'ok' }, { silent: true }), 'go')),
  );
}

const endOfValidity = (days) => { const end = new Date(); end.setDate(end.getDate() + days - 1); end.setHours(23, 59, 0, 0); return end; };

function passSale(order) {
  const lang = order.language;
  const pass = state.data.passes[order.passType];
  const total = pass.price * order.count;
  const validTill = endOfValidity(pass.days);
  const said = (inLang) => `${order.count > 1 ? `${order.count} × ` : ''}${passName(inLang, order.passType)}, ${total} ${say(inLang).rupees}`;
  speak(said(lang), lang, said('en'));
  const passOrder = { ...order, pass: { type: order.passType, count: order.count, validTill: validTill.toISOString() } };
  show(
    backBar(home),
    heardLine(order),
    h('div', { class: 'big' }, `${order.count > 1 ? `${order.count} × ` : ''}${passName(state.settings.screenLang, order.passType)}`),
    h('div', { class: 'small' }, `${t('validTill')} ${validTill.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`),
    h('div', { class: 'line' }, h('span', { class: 'mid' }, t('total')), h('span', { class: 'total' }, `₹${total}`)),
    h('div', { class: 'row' }, Object.keys(state.data.passes).map((type) => h('button', { class: `chip${type === order.passType ? ' on' : ''}`, type: 'button', onclick: () => passSale({ ...order, passType: type }) }, passName(state.settings.screenLang, type)))),
    h('div', { class: 'grow' }),
    h('div', { class: 'row' }, button(t('cancel'), home, '', 'cancel'), button(t('correct'), () => pay(passOrder, { total }), 'go')),
  );
}

// "Pass ide": nothing to sell, the conductor looks at the pass.
function passCheck(order) {
  const lang = order.language;
  speak(ask(lang).showPass, lang, ask('en').showPass);
  const record = () => {
    state.trip = [...state.trip, { number: `${state.data.route.id}-P${String(state.trip.length + 1).padStart(4, '0')}`, kind: 'check', from: boarding().id, total: 0, paidBy: 'pass', byVoice: Boolean(order.transcript), time: new Date().toISOString() }];
    store('bolo.trip', state.trip);
    home();
  };
  show(
    backBar(home),
    heardLine(order),
    h('div', { class: 'big' }, t('passHolder')),
    h('p', { class: 'note' }, t('checkPassNote')),
    h('div', { class: 'grow' }),
    button(t('passValid'), record, 'go'),
    h('div', { class: 'row' }, button(t('passInvalid'), () => keypad([{ type: 'adult', count: 1 }], lang)), button(t('cancel'), home, '', 'cancel')),
  );
}

function choose(order) {
  const lang = order.language;
  show(
    backBar(home),
    heardLine(order),
    h('div', { class: 'big' }, t('choose')),
    order.options.map((option) => {
      const stop = stopById(option.stopId);
      const detail = [lang !== state.settings.screenLang && stopName(stop, lang), option.via && `${option.via}, ${option.distance} ${t('away')}`].filter(Boolean).join(' · ');
      return h('button', { class: 'btn left', type: 'button', onclick: () => { logMisheard(order.transcript, 'choose', stop.id); confirm({ ...order, stopId: stop.id, via: option.via }); } },
        nameFor(stop), detail && h('span', { class: 'small' }, detail));
    }),
    h('div', { class: 'grow' }),
    h('div', { class: 'row' }, button(t('retry'), listen), button(t('keypad'), () => keypad(order.passengers, lang))),
  );
}

function refuse(order) {
  const lang = order.language;
  const suggestion = order.suggestion && stopById(order.suggestion);
  // Spoken in the passenger's language with names in their script: "...already passed X. Please get down at the next stop, Y."
  const message = (inLang) => {
    const place = order.placeStopId ? stopName(stopById(order.placeStopId), inLang) : order.place;
    const next = order.status === 'passed' && suggestion ? stopName(suggestion, inLang) : null;
    return say(inLang)[order.status](place, next);
  };
  speak(message(lang), lang, message('en'));
  show(
    backBar(home),
    heardLine(order),
    h('div', { class: 'note bad mid' }, message(lang)),
    lang !== state.settings.screenLang && h('p', { class: 'small' }, message(state.settings.screenLang)),
    h('div', { class: 'grow' }),
    suggestion && h('button', { class: 'btn left', type: 'button', onclick: () => confirm({ ...order, stopId: suggestion.id, via: null }) }, nameFor(suggestion), h('span', { class: 'small' }, t('suggest'))),
    h('div', { class: 'row' }, button(t('retry'), listen, 'go'), button(t('cancel'), home, '', 'cancel')),
  );
}

function keypad(passengers = [{ type: 'adult', count: 1 }], language = state.settings.screenLang) {
  state.stopListening?.();
  pickStop({ passengers, language });
}

function pickStop(order) {
  show(backBar(() => (order.stopId ? confirm(order, { silent: true }) : home())), h('div', { class: 'mid' }, t('pick')),
    stopsAhead().map((stop) => h('button', { class: 'btn left', type: 'button', onclick: () => confirm({ ...order, stopId: stop.id, via: stop.id === order.stopId ? order.via : null }, { silent: true }) }, nameFor(stop))),
    button(t('cancel'), home, '', 'cancel'));
}

/* ---------- payment and printing ----------
   One sale moves through fixed steps, and each step has exactly one way forward and one way back:
   method → (UPI: waiting for payment | cash: money tendered) → payment confirmed → printing → printed.
   The ticket prints only after the conductor confirms the payment; a spoken "UPI aaytu" or "cash" is that confirmation. */

const QR = '<svg class="qr" viewBox="0 0 21 21" aria-hidden="true"><path fill="#10201a" fill-rule="evenodd" d="M0 0h7v7H0zm1 1v5h5V1zm1 1h3v3H2zM14 0h7v7h-7zm1 1v5h5V1zm1 1h3v3h-3zM0 14h7v7H0zm1 1v5h5v-5zm1 1h3v3H2zM9 1h2v3H9zm1 5h3v2h-3zM1 9h3v2H1zm5 0h2v3H6zm4 1h2v2h-2zm4-1h3v1h-3zm5 1h2v3h-2zM9 14h2v2H9zm4-1h2v3h-2zm3 3h3v2h-3zm-6 2h3v3h-3zm9 1h2v2h-2z"/></svg>';
const TICK = '<svg class="tick" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#0b7a4b"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const amountLine = (fare) => h('div', { class: 'line' }, h('span', { class: 'mid' }, t('total')), h('span', { class: 'total' }, `₹${fare.total}`));

// The conductor says how it was paid: "UPI aaytu", "GPay done", "cash", "nagadu".
function pay(order, fare) {
  const answer = (text, heardLanguage, meta) => {
    const said = reply(text);
    const log = (outcome) => noteReply('Payment screen', text, meta, said, outcome);
    if (said.kind === 'upi' || said.kind === 'cash') {
      log(`Paid by ${said.kind === 'upi' ? 'UPI' : 'cash'}: payment confirmed by voice, ticket printed.`);
      return issue(order, fare, said.kind === 'upi' ? 'UPI' : 'cash');
    }
    if (said.kind === 'no') { log('No: the sale was cancelled.'); return home(); }
    log('Not UPI or cash: stayed on this screen.');
    pay(order, fare);
    noteOnScreen(`${t('heard')}: “${text}”. ${t('sayHowPaid')}`);
  };
  const voice = navigator.onLine && voiceButton(t('sayPaid'), () => listen({ onText: answer, back: () => pay(order, fare), keyterms: ['UPI', 'cash', 'GPay', 'PhonePe', 'nagadu', 'aaytu'] }));
  show(
    backBar(() => (order.pass ? passSale(order) : confirm(order, { silent: true, tapped: true }))),
    h('p', { class: 'small' }, t('stepPay')),
    h('h2', { class: 'mid' }, t('payHow')),
    amountLine(fare),
    h('div', { class: 'methods' },
      h('button', { class: 'method', type: 'button', onclick: () => payUpi(order, fare) }, svg(QR), h('b', {}, 'UPI'), h('span', { class: 'small' }, t('upiHint'))),
      h('button', { class: 'method', type: 'button', onclick: () => payCash(order, fare) }, svg('<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2" fill="#e4f3ea" stroke="#123c2e" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="none" stroke="#123c2e" stroke-width="1.6"/></svg>'), h('b', {}, t('cashWord')), h('span', { class: 'small' }, t('cashHint')))),
    h('div', { class: 'grow' }),
    voice,
    button(t('cancel'), home, '', 'cancel'),
  );
}

function payUpi(order, fare) {
  show(
    backBar(() => pay(order, fare)),
    h('p', { class: 'small' }, t('stepPay')),
    h('h2', { class: 'mid' }, t('pay')),
    svg(QR),
    h('div', { class: 'total center' }, `₹${fare.total}`),
    h('p', { class: 'note' }, t('notVerified')),
    h('div', { class: 'grow' }),
    button(`✓ ${t('upiReceived')}`, () => paid(order, fare, 'UPI'), 'go'),
    button(t('cancel'), home, '', 'cancel'),
  );
}

// Cash: the conductor picks what the passenger handed over and the machine works out the change.
function payCash(order, fare, given = fare.total) {
  const notes = [...new Set([fare.total, ...[10, 20, 50, 100, 200, 500].filter((n) => n > fare.total)])].slice(0, 6);
  const change = given - fare.total;
  show(
    backBar(() => pay(order, fare)),
    h('p', { class: 'small' }, t('stepPay')),
    h('h2', { class: 'mid' }, t('cashGiven')),
    h('div', { class: 'notes', role: 'group', 'aria-label': t('cashGiven') },
      notes.map((n) => h('button', { class: `chip note-chip${n === given ? ' on' : ''}`, type: 'button', 'aria-pressed': String(n === given), onclick: () => payCash(order, fare, n) },
        n === fare.total ? `${t('exact')} ₹${n}` : `₹${n}`))),
    amountLine(fare),
    h('div', { class: 'line' }, h('span', { class: 'mid' }, t('returnChange')), h('span', { class: `total change${change ? ' due' : ''}` }, `₹${change}`)),
    h('div', { class: 'grow' }),
    button(`✓ ${t('cashReceived')}`, () => paid(order, fare, 'cash', { given, change }), 'go'),
    button(t('cancel'), home, '', 'cancel'),
  );
}

// Payment confirmed: the ticket shows on the screen before it prints, and the conductor can still step back.
function paid(order, fare, paidBy, cash = null) {
  const draft = makeTicket(order, fare, paidBy, cash);
  show(
    backBar(() => (paidBy === 'UPI' ? payUpi(order, fare) : payCash(order, fare, cash.given))),
    h('p', { class: 'mid center printed' }, svg(TICK), t('paymentConfirmed')),
    cash?.change > 0 && h('p', { class: 'note' }, `${t('giveChange')} ₹${cash.change}`),
    h('div', { class: 'preview' }, ticketNode(draft)),
    h('div', { class: 'grow' }),
    button(t('issue'), () => issue(order, fare, paidBy, cash), 'go'),
  );
}

function makeTicket(order, fare, paidBy, cash = null) {
  const number = `${state.data.route.id}-${String(state.trip.length + 1).padStart(4, '0')}`;
  const pass = order.pass;
  const ticket = pass
    ? { number, kind: 'pass', passType: pass.type, count: pass.count, validTill: pass.validTill, from: boarding().id, total: fare.total, paidBy, byVoice: Boolean(order.transcript), time: new Date().toISOString() }
    : { number, from: boarding().id, to: order.stopId, via: order.via ?? null, lines: fare.lines, total: fare.total, paidBy, byVoice: Boolean(order.transcript), time: new Date().toISOString() };
  return cash ? { ...ticket, ...cash } : ticket;
}

function issue(order, fare, paidBy, cash = null) {
  const ticket = makeTicket(order, fare, paidBy, cash);
  state.trip = [...state.trip, ticket];
  store('bolo.trip', state.trip);
  printTicket(ticket);
}

function ticketNode(ticket, { copy = false } = {}) {
  const lang = state.settings.screenLang;
  return h('div', { class: 'paper' }, h('div', { class: 'ticket' },
    h('div', { class: 'tk-head' }, h('strong', {}, 'UNIFLOW · CITY BUS'), h('span', {}, copy ? 'DUPLICATE' : `No. ${ticket.number.slice(-4)}`)),
    h('div', {}, `Bus ${state.data.route.id}`),
    ticket.kind === 'pass'
      ? [h('div', { class: 'tk-big' }, `${ticket.count} × ${passName(lang, ticket.passType)}`), h('div', {}, `${t('validTill')} ${new Date(ticket.validTill).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`)]
      : [h('div', { class: 'tk-big' }, `${nameFor(stopById(ticket.from))} → ${nameFor(stopById(ticket.to))}`),
        ticket.via && h('div', { class: 'tk-via' }, `(near ${ticket.via})`),
        ticket.lines.map((line) => h('div', { class: 'tk-line' }, h('span', {}, `${line.count} × ${typeName(lang, line.type)}`), h('span', {}, `₹${line.amount}`)))],
    h('div', { class: 'tk-line tk-total' }, h('span', {}, `${t('total')} (${ticket.paidBy})`), h('span', {}, `₹${ticket.total}`)),
    h('div', { class: 'tk-foot' }, new Date(ticket.time).toLocaleString('en-IN'), h('br'), 'Demo ticket · no real fare charged')));
}

/* Printing: the ticket on the screen slides up into the machine, rises out of the printer slot on top,
   then lands on the printed-tickets pile to the right of the machine. */
const pile = document.getElementById('pile');
const pileList = document.getElementById('pileList');
const RISE_MS = 520, EMERGE_MS = 900, LAND_MS = 750;

async function printTicket(ticket, { copy = false } = {}) {
  // Show the ticket on screen first if this screen does not already (a voice payment, a reprint).
  let onScreen = screen.querySelector('.preview .paper');
  if (!onScreen) {
    show(h('div', { class: 'preview' }, ticketNode(ticket, { copy })), h('div', { class: 'grow' }));
    onScreen = screen.querySelector('.preview .paper');
    if (copy) onScreen.querySelector('.tk-head span').textContent = 'DUPLICATE';
  }
  const status = h('p', { class: 'mid center printed', role: 'status' }, h('span', { class: 'pulse small-pulse', 'aria-hidden': 'true' }), t('printing'));
  onScreen.closest('.preview').before(status);
  screen.querySelectorAll('.btn').forEach((b) => { b.disabled = true; });
  machine.classList.add('printing');

  const landed = h('li', {}, ticketNode(ticket, { copy }));
  // Printing must never hang on a visual: if the animation fails, or stalls because the page is in the
  // background, the ticket lands anyway after a few seconds.
  if (!calm()) {
    const giveUp = new Promise((resolve) => setTimeout(resolve, RISE_MS + EMERGE_MS + LAND_MS + 1500));
    await Promise.race([flyToPile(onScreen, landed), giveUp]).catch(() => {});
    document.querySelector('.flyer')?.remove();
    landed.style.visibility = '';
  }
  pileList.prepend(landed);
  [...pileList.children].slice(4).forEach((old) => old.remove());
  pile.hidden = false;
  machine.classList.remove('printing');

  show(
    h('div', { class: 'grow' }),
    h('p', { class: 'mid center printed' }, svg(TICK), t('printed')),
    h('p', { class: 'center' }, `${t('tearOff')}${ticket.change ? ` ${t('returnChange')} ₹${ticket.change}.` : ''}`),
    h('div', { class: 'card small' }, `${ticket.number} · ₹${ticket.total} · ${ticket.paidBy}`),
    h('div', { class: 'grow' }),
    button(t('nextPassenger'), home, 'go'),
    button(t('reprint'), () => printTicket(ticket, { copy: true })),
  );
}

async function flyToPile(onScreen, landed) {
  const slot = machine.querySelector('.printer .slot').getBoundingClientRect();
  const from = onScreen.getBoundingClientRect();
  const lcd = machine.querySelector('.lcd').getBoundingClientRect();

  // 1. Up into the machine: the screen clips it as it passes the top edge.
  await onScreen.animate([{ transform: 'none' }, { transform: `translateY(${-(from.bottom - lcd.top)}px)` }],
    { duration: RISE_MS, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished;

  // 2. Out of the printer slot: a copy rises from the slot, clipped below it, in printer-like steps.
  pile.hidden = false;
  pileList.prepend(landed);
  landed.style.visibility = 'hidden';
  const target = landed.getBoundingClientRect();
  const flyer = h('div', { class: 'flyer', 'aria-hidden': 'true' }, landed.firstElementChild.cloneNode(true));
  // Same width as on the pile, centred on the slot, so the paper does not change shape on the way.
  const width = target.width;
  const left = slot.left + (slot.width - width) / 2;
  Object.assign(flyer.style, { left: `${left}px`, top: `${slot.top}px`, width: `${width}px` });
  document.body.append(flyer);
  const height = flyer.getBoundingClientRect().height;
  const rise = Math.min(height * 0.7, Math.max(60, slot.top - 8));
  flyer.style.top = `${slot.top - height}px`;
  await flyer.animate([
    { transform: `translateY(${height}px)`, clipPath: `inset(0 0 ${height}px 0)` },
    { transform: `translateY(${height - rise}px)`, clipPath: `inset(0 0 ${height - rise}px 0)` },
  ], { duration: EMERGE_MS, easing: 'steps(12, end)', fill: 'forwards' }).finished;

  // 3. Torn off and set down on the pile to the right of the machine.
  const dx = target.left - left;
  const dy = target.top - (slot.top - height);
  const scale = target.width / width;
  await flyer.animate([
    { transform: `translateY(${height - rise}px)`, clipPath: `inset(0 0 ${height - rise}px 0)` },
    { transform: `translate(${dx * 0.5}px, ${height - rise - 40}px) rotate(4deg)`, clipPath: 'inset(0 0 0 0)', offset: 0.35 },
    { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(0deg)`, clipPath: 'inset(0 0 0 0)' },
  ], { duration: LAND_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'forwards' }).finished;
  flyer.remove();
  landed.style.visibility = '';
}

function tripLog() {
  const sums = {};
  for (const ticket of state.trip) sums[ticket.paidBy] = (sums[ticket.paidBy] || 0) + ticket.total;
  const voice = state.trip.filter((ticket) => ticket.byVoice).length;
  show(
    backBar(home),
    h('div', { class: 'mid' }, t('log')),
    h('div', { class: 'card' },
      Object.entries(sums).map(([paidBy, total]) => h('div', { class: 'line' }, paidBy, h('strong', {}, `₹${total}`))),
      h('div', { class: 'line' }, 'By voice', h('strong', {}, `${voice} / ${state.trip.length}`)),
      h('div', { class: 'line' }, 'Unclear requests logged', h('strong', {}, String(state.misheard.length)))),
    [...state.trip].reverse().map((ticket) => h('div', { class: 'card small' }, `${ticket.number.slice(-4)} · ${
      ticket.kind === 'check' ? t('passChecked')
        : ticket.kind === 'pass' ? `${ticket.count} × ${passName(state.settings.screenLang, ticket.passType)} · ₹${ticket.total} ${ticket.paidBy}`
          : `${nameFor(stopById(ticket.from))} → ${nameFor(stopById(ticket.to))} · ₹${ticket.total} ${ticket.paidBy}`}`)),
    h('div', { class: 'grow' }),
    h('div', { class: 'row' }, button('New trip', () => { pileList.replaceChildren(); pile.hidden = true; state.trip = []; state.misheard = []; store('bolo.trip', []); store('bolo.misheard', []); tripLog(); }), button(t('done'), home, 'go')),
  );
}

/* ---------- route strip: the bus moving along its line ---------- */

let strip = null;
function drawStrip(destination = state.order?.stopId ?? null) {
  const stops = state.data.stops;
  const last = stops.length - 1;
  if (!strip) {
    strip = h('div', { class: 'strip', 'aria-hidden': 'true' },
      h('div', { class: 'track' }, h('b', { class: 'done' }),
        stops.map((stop, i) => h('i', { style: `--x:${(i / last) * 100}%` })),
        h('span', { class: 'bus' }, svg('<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="4" y="2" width="16" height="17" rx="3" fill="currentColor"/><rect x="6.5" y="5" width="11" height="6" rx="1" fill="#ffc53d"/><circle cx="8" cy="15" r="1.3" fill="#ffc53d"/><circle cx="16" cy="15" r="1.3" fill="#ffc53d"/><rect x="6" y="18" width="3" height="4" rx="1" fill="currentColor"/><rect x="15" y="18" width="3" height="4" rx="1" fill="currentColor"/></svg>'))),
      h('div', { class: 'ends' }, h('span'), h('span')));
    document.querySelector('.bar').after(strip);
  }
  strip.querySelector('.track').style.setProperty('--p', `${(Math.min(state.progress, last) / last) * 100}%`);
  strip.querySelectorAll('.track i').forEach((dot, i) => {
    dot.classList.toggle('past', i <= state.progress);
    dot.classList.toggle('dest', stops[i].id === destination);
  });
  const ends = (state.data.route.name[state.settings.screenLang] || state.data.route.name.en).split(' - ');
  strip.querySelectorAll('.ends span').forEach((span, i) => { span.textContent = ends[i] ?? ''; });
}

/* ---------- how it decided ---------- */

// Mentors can see what our code did with each request, step by step, beside the machine.
// Every part of the demo panel folds away; which ones are open is remembered between visits.
// All closed at first: the conductor opens only the part they need.
const folds = { trace: false, gps: false, route: false, say: false, settings: false, data: false, ...stored('bolo.folds.v2', {}) };
const foldSummary = (title) => h('summary', {}, h('h2', {}, title));
function fold(id, title, ...body) {
  const node = h('details', { class: 'fold', id: `fold-${id}`, open: folds[id] }, foldSummary(title), h('div', { class: 'fold-body' }, ...body));
  node.addEventListener('toggle', () => { folds[id] = node.open; store('bolo.folds.v2', folds); });
  return node;
}
const traceSection = h('details', { class: 'fold trace', id: 'trace', open: folds.trace });
traceSection.addEventListener('toggle', () => { folds.trace = traceSection.open; store('bolo.folds.v2', folds); });
const ENGINES = { sarvam: 'Sarvam speech-to-text', browser: 'Browser speech recognition', typed: 'Typed or dictated (Wispr Flow)', flow: 'Typed or dictated (Wispr Flow)', sample: 'Sample phrase (no speech)' };
const LANGUAGE_FROM = { script: 'the script it was written in', words: 'the words used', recogniser: 'the speech recogniser', default: 'default' };
const REPLY_ROLES = { yes: 'yes', no: 'no', upi: 'UPI', cash: 'cash', other: 'not an answer' };
const WORD_ROLES = {
  place: () => 'place', number: (v) => `= ${v}`, type: (v) => typeName('en', v), ticket: () => 'ticket word', filler: () => 'filler',
  category: (v) => `kind of place: ${v}`, period: (v) => `${v} pass`, pass: () => 'pass', question: () => 'question', cancel: () => 'cancel',
  relative: (v) => `${v} stop`, companion: () => '+1 person', self: () => 'me', have: () => 'has', correction: () => 'correction', word: () => 'ignored',
};
const DECISIONS = {
  ok: (r, th) => `Confidence ${r.confidence} is at least ${th.confident} and no stop is close behind it, so a ticket is proposed. The conductor still confirms.`,
  choose: (r, th) => `Not sure enough (below ${th.confident}, or two stops too close), so it never guesses: the conductor picks.`,
  fare: () => 'A question with no count, so it answers the fare and issues nothing.',
  passed: () => 'That stop is behind the bus, so the passenger is told to get down at the next stop.',
  off_route: () => 'This route does not go there, so it is refused, with the nearest stop offered if one is close.',
  pass_sale: () => '"Pass" with a period (daily, weekly, monthly): sells a pass, no destination needed.',
  pass_check: () => '"Pass" without a period, or with "have": the passenger already has one, so the conductor checks it.',
  cancel: () => 'Cancel word and no place: back to the start.',
  no_match: () => 'No place found in the words.',
  empty: () => 'Nothing heard.',
};

function noteFare(stop, fare) {
  if (!state.trace) return;
  state.trace.fare = { from: boarding().name.en, to: stop.name.en, source: state.data.fare.table ? `BMTC fare table, route ${state.data.route.id}` : 'fare stages (demo route)', lines: fare.lines, total: fare.total };
  drawTrace();
}

function drawTrace() {
  const trace = state.trace;
  if (!trace) {
    traceSection.replaceChildren(foldSummary('How it decided'), h('p', { class: 'small' }, 'Say or tap a request to see each step our code takes.'));
    return;
  }
  const { result, meta } = trace;
  const th = result.trace.thresholds ?? { confident: 0.75 };
  let shown = 0; // steps are numbered as shown, so a request with no fare does not skip a number
  const step = (title, ...body) => h('li', {}, h('b', {}, `${++shown}. ${title}`), ...body);
  const candidates = result.trace.candidates ?? [];
  const events = [...meta.events];
  if (trace.ai) events.push(`Nothing matched, so the AI model was asked for suggestions (${trace.ai.ms} ms): ${trace.ai.stopIds.length ? trace.ai.stopIds.map((id) => stopById(id)?.name.en ?? id).join(', ') : 'none'}. The conductor still picks.`);
  if (result.corrected) events.push('The passenger corrected themselves: the last version was kept.');
  if (result.bigGroup) events.push('Large group: the conductor is asked to count.');
  traceSection.replaceChildren(
    foldSummary('How it decided'),
    h('ol', {},
      step('Heard',
        h('p', {}, `${ENGINES[meta.engine] ?? meta.engine}${meta.sttMs ? `, ${meta.sttMs} ms` : ''}`),
        h('p', { class: 'quote' }, `“${trace.transcript}”`),
        result.trace.language && h('p', { class: 'small' }, `Language: ${LANGUAGE_NAMES[result.trace.language.code]}, from ${LANGUAGE_FROM[result.trace.language.how]}`)),
      result.trace.words && step('Words',
        h('div', { class: 'words' }, result.trace.words.map((w) => h('span', { class: `w ${w.kind}` }, w.token, h('small', {}, (WORD_ROLES[w.kind] ?? (() => w.kind))(w.value)))))),
      result.trace.bus && step('Where the bus is',
        h('p', {}, `At ${stopById(result.trace.bus.at)?.name.en}. ${result.trace.bus.ahead} stops ahead; ${result.trace.bus.behind} behind are ruled out.`)),
      (candidates.length > 0 || result.options?.length > 0) && step('Places considered',
        candidates.length
          ? h('ul', { class: 'cands' }, candidates.map((c) => h('li', { class: c.stopId && c.stopId === result.stopId ? 'chosen' : '' },
            `“${c.heard}” → ${c.name} (${c.kind === 'offRoute' ? 'off this route' : c.kind}) · name match ${Math.round(c.text * 100)}%`,
            c.kind !== 'stop' && c.stopId ? ` · nearest stop ahead ${stopById(c.stopId)?.name.en}, ${c.distance} m` : '',
            ` · confidence ${c.confidence}${c.ahead ? '' : ' (not ahead)'}`)))
          : h('p', {}, `Options: ${result.options.map((o) => stopById(o.stopId)?.name.en).join(', ')}`)),
      step('Decision', h('p', {}, (DECISIONS[result.status] ?? (() => result.status))(result, th))),
      trace.fare && step('Fare',
        h('p', {}, `${trace.fare.source}: ${trace.fare.from} → ${trace.fare.to}`),
        h('p', {}, trace.fare.lines.map((l) => `${l.count} × ${typeName('en', l.type)} ₹${l.each}`).join(' + '), ` = ₹${trace.fare.total}`)),
      trace.replies?.length > 0 && step('Spoken replies and changes',
        h('ul', { class: 'cands' }, trace.replies.map((r) => h('li', {},
          `${r.where}: “${r.text}” (${ENGINES[r.engine] ?? r.engine}${r.sttMs ? `, ${r.sttMs} ms` : ''}) `,
          r.understood
            ? h('div', { class: 'words' }, r.understood.map((w) => h('span', { class: `w ${w.kind}` }, w.token, h('small', {}, (WORD_ROLES[w.kind] ?? (() => w.kind))(w.value)))))
            : h('div', { class: 'words' }, r.words.map((w) => h('span', { class: `w ${w.kind === 'other' ? 'word' : 'place'}` }, w.token, h('small', {}, REPLY_ROLES[w.kind])))),
          h('p', {}, r.outcome))))),
      step('Fallbacks and AI', h('p', {}, events.length ? events.join(' ') : 'None needed.'))),
    h('p', { class: 'small' }, 'Sarvam only turns speech into text and speaks the readback. Every step after hearing runs in Uniflow’s own code, in the browser. The AI model is asked only when nothing matched, and only to suggest.'),
  );
}

/* ---------- demo controls ---------- */

function setting(text, key, options) {
  return h('label', {}, text, h('select', { onchange: (event) => { state.settings[key] = event.target.value; store('bolo.settings', state.settings); drawPanel(); home(); } },
    Object.entries(options).map(([value, name]) => h('option', { value, selected: state.settings[key] === value }, name))));
}

function drawPanel() {
  const where = h('p', { class: 'small' });
  const last = state.data.stops.length - 1;
  const slider = h('input', { type: 'range', min: 0, max: last, step: 0.1, value: state.progress, 'aria-label': 'Bus position',
    oninput: (event) => { stopGps(); state.progress = Number(event.target.value); describe(); home(); } });
  const describe = () => {
    where.textContent = `At or after ${boarding().name.en}. ${stopsAhead().length} stops ahead.`;
    slider.style.setProperty('--pct', `${(state.progress / last) * 100}%`);
  };
  describe();
  drawStrip();
  const resting = state.sarvam && Date.now() <= (state.sarvamDownUntil || 0);
  const using = { sarvam: 'Sarvam speech with near-field gate', browser: resting ? 'browser speech (Sarvam unavailable, retrying in 2 minutes)' : 'browser speech recognition', flow: 'text box (Wispr Flow dictation or typing)' }[engine()];
  document.getElementById('engine').textContent = { sarvam: 'Sarvam voice live', browser: 'Browser speech live', flow: 'Text box mode' }[engine()];
  drawTrace();
  panel.replaceChildren(
    traceSection,
    fold('gps', 'Move the bus (GPS simulator)', slider, where,
      h('button', { class: 'chip', type: 'button', onclick: toggleGps }, state.gps === null ? 'Use this device’s GPS' : 'Stop using device GPS')),
    state.routes.length > 1 && fold('route', 'Bus route (real BMTC data)',
      h('label', {}, 'Route', h('select', { onchange: (event) => switchRoute(event.target.value) },
        state.routes.map((r) => h('option', { value: r.file, selected: r.file === state.settings.route }, `${r.id} · ${r.name} · ${r.kind}`))))),
    fold('say', 'No microphone? Tap what a passenger might say',
      h('div', { class: 'chips' }, [...routeSamples(), ...SAMPLES].map((text) => h('button', { class: 'chip', type: 'button', onclick: () => handle(text) }, text)))),
    fold('settings', t('settings'),
      h('p', { class: 'small' }, `Listening with: ${using}.`),
      !state.sarvam && h('p', { class: 'note' }, 'Sarvam key not set. Browser speech and the text box still work.'),
      setting('Conductor’s screen language', 'screenLang', { en: 'English', hi: 'हिन्दी', kn: 'ಕನ್ನಡ' }),
      setting('Voice input', 'engine', { auto: 'Automatic', browser: 'Browser speech', flow: 'Wispr Flow dictation', ...(state.sarvam && { sarvam: 'Sarvam' }) }),
      engine() === 'browser' && setting('Browser speech listens in', 'listenLang', { 'hi-IN': 'Hindi', 'kn-IN': 'Kannada', 'en-IN': 'English', 'ta-IN': 'Tamil', 'te-IN': 'Telugu' }),
      h('label', {}, h('input', { type: 'checkbox', checked: state.settings.mute, onchange: (event) => { state.settings.mute = event.target.checked; store('bolo.settings', state.settings); } }), ' Mute readback')),
    fold('data', 'About the route data', h('p', { class: 'small' }, state.data.note)),
  );
}

function stopGps() {
  if (state.gps !== null) navigator.geolocation.clearWatch(state.gps);
  state.gps = null;
}

function toggleGps() {
  if (state.gps !== null || !navigator.geolocation) { stopGps(); return drawPanel(); }
  state.gps = navigator.geolocation.watchPosition(({ coords }) => {
    const { progress, distance } = progressFromGps(state.data.stops, { lat: coords.latitude, lng: coords.longitude });
    if (distance > 2000) { stopGps(); drawPanel(); document.getElementById('fold-gps')?.querySelector('.fold-body').append(h('p', { class: 'note' }, 'This device is not near the demo route. Keeping the last known stop.')); return; }
    state.progress = progress;
    drawPanel();
    if (!state.order && !state.stopListening) home();
  }, () => { stopGps(); drawPanel(); panel.firstElementChild.append(h('p', { class: 'note' }, 'No GPS. Keeping the last known stop; move the slider to set it.')); });
  drawPanel();
}

// Phrases built from the route on screen, so the sample chips always name real stops ahead.
function routeSamples() {
  const ahead = stopsAhead();
  if (ahead.length < 3) return [];
  const say = (stop) => [...stop.aliases].filter((a) => a.length >= 4).sort((a, b) => a.length - b.length)[0] ?? stop.name.en;
  const title = (text) => text.replace(/\b\w/g, (c) => c.toUpperCase());
  const mid = ahead[Math.floor(ahead.length / 2)];
  const far = ahead[ahead.length - 1];
  const near = ahead[Math.min(2, ahead.length - 1)];
  return [`${title(say(mid))} ge eradu ticket`, `${title(say(far))}, do adult ek bachcha`, `${title(say(near))} ondu ladies ticket`];
}

async function loadRoute(file) {
  state.data = file ? await api(`data/routes/${file}`) : await api('data/route.json');
  state.progress = 0;
  state.order = null;
  document.getElementById('route').textContent = `Bus ${state.data.route.id}`;
  if (strip) { strip.remove(); strip = null; }
}

async function switchRoute(file) {
  stopGps();
  state.settings.route = file;
  store('bolo.settings', state.settings);
  await loadRoute(file);
  drawPanel();
  home();
}

async function start() {
  state.routes = await api('data/routes/index.json').catch(() => []);
  const saved = state.routes.find((r) => r.file === state.settings.route);
  state.settings.route = (saved ?? state.routes[0])?.file ?? null;
  await loadRoute(state.settings.route);
  state.sarvam = (await api('/api/config').catch(() => ({}))).sarvam === true;
  const clock = document.getElementById('clock');
  const tick = () => { const now = new Date(); clock.dateTime = now.toISOString(); clock.textContent = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }); };
  tick();
  setInterval(tick, 15000);
  addEventListener('online', () => { if (!state.order) home(); });
  addEventListener('offline', () => { if (!state.order) home(); });
  drawPanel();
  home();
}

/* ---------- the machine's own keys and the demo panel ---------- */

// OK takes the screen's main action, Cancel backs out, Talk asks by voice: the same as tapping the screen.
document.querySelector('.keys').addEventListener('click', (event) => {
  const key = event.target.closest('[data-hw]')?.dataset.hw;
  if (!key || !state.data) return;
  const find = (selector) => screen.querySelector(selector);
  if (key === 'ok') return (find('.btn.go:not(:disabled)') ?? find('.speak'))?.click();
  if (key === 'cancel') { const cancel = find('[data-key=cancel]'); return cancel ? cancel.click() : home(); }
  if (key === 'talk') {
    if (state.stopListening) return;
    const voice = find('.btn.voice') ?? find('.speak');
    return voice ? voice.click() : (stopsAhead().length && listen());
  }
  if (key === 'stops') return keypad();
  if (key === 'log') return tripLog();
});

// The screen's main action and Cancel live on the machine's keys, not on the screen. OK carries a label
// for what it will do ("Correct", "Print ticket") and dims while that action is not ready.
const okKey = document.querySelector('[data-hw=ok]');
const okHint = okKey.querySelector('.hint');
function syncKeys() {
  const go = screen.querySelector('.btn.go');
  const action = go ? go.textContent.replace(/^✓\s*/, '').trim() : screen.querySelector('.speak') ? t('speak') : '';
  const ready = Boolean(go ? !go.disabled : action);
  okHint.textContent = action;
  okKey.classList.toggle('idle', !ready);
  okKey.setAttribute('aria-label', action ? `OK: ${action}${ready ? '' : ' (not ready)'}` : 'OK');
}
new MutationObserver(syncKeys).observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });

const panelToggle = document.getElementById('panelToggle');
function setPanel(open) {
  panel.hidden = !open;
  panelToggle.setAttribute('aria-expanded', String(open));
  panelToggle.textContent = open ? 'Hide demo panel' : 'Show demo panel';
  state.settings.panel = open;
  store('bolo.settings', state.settings);
}
panelToggle.addEventListener('click', () => setPanel(panel.hidden));
setPanel(state.settings.panel !== false);

start().catch(() => { screen.textContent = 'Could not load the route. Reload the page.'; });
