// Turns speech written in any of our scripts into comparable Latin tokens.

// Devanagari, Tamil, Telugu and Kannada share one block layout, so one offset table covers all four.
const BLOCKS = [
  { start: 0x0900, lang: 'hi' },
  { start: 0x0b80, lang: 'ta' },
  { start: 0x0c00, lang: 'te' },
  { start: 0x0c80, lang: 'kn' },
];

const CONSONANTS = 'k kh g gh n ch chh j jh n t th d dh n t th d dh n n p ph b bh m y r r l l l v sh sh s h'.split(' ');
const VOWELS = { 0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ii', 0x09: 'u', 0x0a: 'uu', 0x0b: 'ri', 0x0d: 'e', 0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au' };
const SIGNS = { 0x3e: 'aa', 0x3f: 'i', 0x40: 'ii', 0x41: 'u', 0x42: 'uu', 0x43: 'ri', 0x45: 'e', 0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au' };
const NUKTA_LETTERS = ['q', 'kh', 'g', 'z', 'd', 'dh', 'f', 'y'];
const VIRAMA = 0x4d;

function blockOf(code) {
  return BLOCKS.find((b) => code >= b.start && code < b.start + 0x80);
}

export function scriptLanguage(text) {
  const votes = {};
  for (const ch of text) {
    const block = blockOf(ch.codePointAt(0));
    if (block) votes[block.lang] = (votes[block.lang] || 0) + 1;
  }
  const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}

function wordToLatin(word) {
  let out = '';
  let pendingA = false; // a consonant carries an "a" unless a vowel sign or virama follows
  let lang = null;
  for (const ch of word) {
    const code = ch.codePointAt(0);
    const block = blockOf(code);
    if (!block) {
      if (pendingA) out += 'a';
      pendingA = false;
      out += ch;
      continue;
    }
    lang = block.lang;
    const offset = code - block.start;
    if (offset >= 0x15 && offset <= 0x39) {
      if (pendingA) out += 'a';
      out += CONSONANTS[offset - 0x15];
      pendingA = true;
    } else if (lang === 'hi' && offset >= 0x58 && offset <= 0x5f) {
      if (pendingA) out += 'a';
      out += NUKTA_LETTERS[offset - 0x58];
      pendingA = true;
    } else if (SIGNS[offset]) {
      out += SIGNS[offset];
      pendingA = false;
    } else if (offset === VIRAMA) {
      pendingA = false;
    } else if (VOWELS[offset]) {
      if (pendingA) out += 'a';
      out += VOWELS[offset];
      pendingA = false;
    } else if (offset === 0x01 || offset === 0x02) {
      if (pendingA) out += 'a';
      out += 'n';
      pendingA = false;
    } else if (offset >= 0x66 && offset <= 0x6f) {
      out += String(offset - 0x66);
    }
  }
  // Hindi drops the final inherent vowel when spoken; the southern languages keep it.
  if (pendingA && lang !== 'hi') out += 'a';
  return out;
}

export function toLatin(text) {
  return text.split(/(\s+)/).map(wordToLatin).join('');
}

export function tokenize(text) {
  return toLatin(text)
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

// Collapses spelling differences that sound alike: "shanthi"/"shanti", "wala"/"vala", "mooru"/"muru".
const soundKeys = new Map(); // place names are compared thousands of times per sentence
export function soundKey(word) {
  const known = soundKeys.get(word);
  if (known !== undefined) return known;
  if (soundKeys.size > 20000) soundKeys.clear();
  const key = word
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/chh?/g, 'C')
    .replace(/ck|q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/C/g, 'c')
    .replace(/x/g, 'ks')
    .replace(/ph/g, 'f')
    .replace(/([kgtdbjs])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/ee|ii|ea/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/y$/, 'i')
    .replace(/(.)\1+/g, '$1');
  soundKeys.set(word, key);
  return key;
}

// Pairs an accent or a Tamil transcript often swaps cost half an edit.
const NEAR = new Set(['kg', 'gk', 'td', 'dt', 'pb', 'bp', 'cj', 'jc', 'sc', 'cs', 'vb', 'bv', 'ae', 'ea', 'ie', 'ei', 'ou', 'uo', 'ao', 'oa', 'sj', 'js']);

export function similarity(a, b) {
  const x = soundKey(a);
  const y = soundKey(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const row = [i];
    for (let j = 1; j <= y.length; j++) {
      const same = x[i - 1] === y[j - 1];
      const swap = same ? 0 : NEAR.has(x[i - 1] + y[j - 1]) ? 0.5 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + swap);
    }
    prev = row;
  }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}
