import { soundKey } from './text.js';

// Every entry: language -> words. Languages also vote on what the passenger is speaking.
const NUMBERS = {
  1: { en: 'one', hi: 'ek', kn: 'ondu obbaru', ta: 'onnu ondru oru', te: 'okati oka okka' },
  2: { en: 'two', hi: 'do', kn: 'eradu erad erdu erd yeradu ibbaru', ta: 'rendu irandu', te: 'rendu iddaru' },
  3: { en: 'three', hi: 'teen', kn: 'mooru muvaru', ta: 'moonu moondru', te: 'moodu mugguru' },
  4: { en: 'four', hi: 'char chaar', kn: 'nalku naalku', ta: 'naalu naangu', te: 'naalugu' },
  5: { en: 'five', hi: 'paanch panch', kn: 'aidu', ta: 'anju ainthu', te: 'aidu' },
  6: { en: 'six', hi: 'chhe chhah', kn: 'aaru', ta: 'aaru', te: 'aaru' },
  7: { en: 'seven', hi: 'saat', kn: 'elu', ta: 'ezhu', te: 'edu' },
  8: { en: 'eight', hi: 'aath', kn: 'entu', ta: 'ettu', te: 'enimidi' },
  9: { en: 'nine', hi: 'nau', kn: 'ombattu', ta: 'onbathu', te: 'tommidi' },
  10: { en: 'ten', hi: 'das', kn: 'hattu', ta: 'pathu', te: 'padi' },
  11: { en: 'eleven', hi: 'gyarah', kn: 'hannondu' },
  12: { en: 'twelve', hi: 'barah', kn: 'hanneradu' },
  13: { en: 'thirteen', hi: 'terah', kn: 'hadimooru' },
  14: { en: 'fourteen', hi: 'chaudah', kn: 'hadinalku' },
  15: { en: 'fifteen', hi: 'pandrah', kn: 'hadinaidu' },
  16: { en: 'sixteen', hi: 'solah', kn: 'hadinaaru' },
  17: { en: 'seventeen', hi: 'satrah', kn: 'hadinelu' },
  18: { en: 'eighteen', hi: 'atharah', kn: 'hadinentu' },
  19: { en: 'nineteen', hi: 'unnis', kn: 'hattombattu' },
  20: { en: 'twenty', hi: 'bees', kn: 'ippattu' },
  30: { en: 'thirty', hi: 'tees', kn: 'moovattu' },
  40: { en: 'forty', hi: 'chalis', kn: 'nalavattu' },
};

// "twenty five": a tens word followed by a unit adds up instead of replacing it.
export const TENS = new Set([20, 30, 40]);

const TYPES = {
  adult: { en: 'adult adults full', hi: 'bada bade vayask', kn: 'dodda doddavaru vayaskaru', ta: 'periyavar periyavanga', te: 'pedda peddavaru' },
  child: { en: 'child children kid kids half', hi: 'bachcha bachche bachchi chota aadha adha', kn: 'magu makkalu makkala makkal paapu papu paapa chikka ardha', ta: 'kuzhandai kuzhanthai pillai arai', te: 'pilla pillalu chinnari sagam' },
  senior: { en: 'senior seniors elderly siniyar siiniyar seeniyar sinior siniar', hi: 'buzurg budha varishth', kn: 'hiriya hiriyaru hiriyara', ta: 'mudiyor muthiyor mootha', te: 'vruddhulu vruddha' },
  ladies_free: { en: 'ladies lady women woman ledis lediis ladis ladees ledies lediz', hi: 'mahila aurat', kn: 'mahile mahileyaru mahileyara shakti', ta: 'pengal magalir', te: 'mahilalu' },
};

const CATEGORIES = {
  hospital: 'hospital hospitalu aspatre aspatal asptal aaspatal maruthuvamanai aasupatri',
  temple: 'temple mandir devasthana kovil gudi',
  college: 'college kaleju vidyalaya',
  mall: 'mall',
  station: 'station',
};

const TICKET = 'ticket tickets tikit tikat seat seats';
const CORRECTION = 'no nahi nahin illa alla illai kaadu sorry wait';

// Words that change what the passenger wants, not where they are going.
const PERIODS = {
  daily: 'daily day dina dinada din roj rozana naal',
  weekly: 'weekly week vaara vaarada hafta saptah',
  monthly: 'monthly month tingalu tingala mahina mahine masik maasa',
};
const CANCEL = 'cancel beda bedaa bedi rehne chhodo venda vendam vaddu nevermind forget';
const QUESTION = 'much kitna kitne kitni eshtu yeshtu evvalavu evlo entha enta fare price cost charge rate';
const HAVE = 'have got ide ideyalla hai irukku iruku undi';
const NEXT = 'next agla agle mundina mundhina mundina adutha aduthu taruvata';
const LAST = 'last aakhri akhri antim kone koneya kadaisi chivari final';
// "me and my wife" is two people. Words passengers use to address the conductor (anna, akka, amma) are left out.
const COMPANIONS = 'husband friend friends colleague father dad pati dost papa bhai ganda snehita snehitaru thamma kanavan nanban bharta snehitudu';
// Companions who are women by the word itself ("my wife"): counted for the free ladies ticket, which the
// conductor still confirms with a tap. The speaker's own gender is never guessed.
const WOMEN_COMPANIONS = 'wife mother mom sister daughter biwi patni maa mummy behen beti hendathi hendti hendthi thangi magalu manaivi amma_ bharya bhaarya';
const SELF = 'me i my myself main mera meri mujhe hum naanu nanna nanu nanage nange naan en enakku nenu naaku';

// Function words that carry no destination but do tell us the language.
const FILLERS = {
  en: 'to for the a please give me want go going near stop bus and citizen citizens sitijan sitizan sitizen siitizan free',
  hi: 'ke ka ki ko se tak jaana jana hai dena dijiye mujhe humko bhaiya aur paas wala wale dedo mein kal tha yaar kya nahi',
  kn: 'galu gala galige kudi ge ige kke hogbeku hogabeku beku kodi kodu nanage naanu mattu hatra hattira anna',
  ta: 'ku venum vendum kudunga kodunga poganum enakku matrum pakkathula',
  te: 'ki kavali kaavali ivvandi vellali naaku mariyu daggara',
};

function index(target, words, value) {
  for (const word of words.split(' ')) {
    const key = soundKey(word);
    if (!target.has(key)) target.set(key, value);
  }
}

const numbers = new Map();
const types = new Map();
const categories = new Map();
const tickets = new Map();
const corrections = new Map();
const languages = new Map(); // sound key -> set of languages using that word

function noteLanguage(words, lang) {
  for (const word of words.split(' ')) {
    const key = soundKey(word);
    if (!languages.has(key)) languages.set(key, new Set());
    languages.get(key).add(lang);
  }
}

for (const [value, byLang] of Object.entries(NUMBERS)) {
  for (const [lang, words] of Object.entries(byLang)) { index(numbers, words, Number(value)); noteLanguage(words, lang); }
}
for (const [type, byLang] of Object.entries(TYPES)) {
  for (const [lang, words] of Object.entries(byLang)) { index(types, words, type); noteLanguage(words, lang); }
}
for (const [category, words] of Object.entries(CATEGORIES)) index(categories, words, category);
for (const [lang, words] of Object.entries(FILLERS)) noteLanguage(words, lang);
index(tickets, TICKET, true);
index(corrections, CORRECTION, true);

noteLanguage('ide ideyalla beda bedaa eshtu yeshtu tingalu tingala vaara vaarada dina dinada hendathi ganda', 'kn');
noteLanguage('irukku iruku venda vendam evvalavu evlo', 'ta');
noteLanguage('undi vaddu entha enta', 'te');
noteLanguage('hai rehne chhodo kitna kitne kitni mahina hafta din roj biwi', 'hi');

const periods = new Map();
for (const [period, words] of Object.entries(PERIODS)) index(periods, words, period);
const wordSet = (words) => new Set(words.split(' ').map(soundKey));
const cancels = wordSet(CANCEL);
const questions = wordSet(QUESTION);
const haves = wordSet(HAVE);
const nexts = wordSet(NEXT);
const lasts = wordSet(LAST);
const companions = wordSet(COMPANIONS);
const womenCompanions = wordSet(WOMEN_COMPANIONS.replace(' amma_', ''));
const selves = wordSet(SELF);

const fillers = new Map();
for (const words of Object.values(FILLERS)) index(fillers, words, true);

export function classify(token) {
  if (/^\d{1,2}$/.test(token)) return { kind: 'number', value: Number(token) };
  // "pass" and Hindi "paas" (near) sound alike, so only the spelling "pass" counts.
  if (token === 'pass' || token === 'passes') return { kind: 'pass' };
  const key = soundKey(token);
  if (numbers.has(key)) return { kind: 'number', value: numbers.get(key) };
  if (types.has(key)) return { kind: 'type', value: types.get(key) };
  if (tickets.has(key)) return { kind: 'ticket' };
  if (corrections.has(key)) return { kind: 'correction' };
  if (categories.has(key)) return { kind: 'category', value: categories.get(key) };
  // None of these name a place, so none may be fuzzy-matched to one ("daily" is not "Dairy Circle").
  if (periods.has(key)) return { kind: 'period', value: periods.get(key) };
  if (cancels.has(key)) return { kind: 'cancel' };
  if (questions.has(key)) return { kind: 'question' };
  if (nexts.has(key)) return { kind: 'relative', value: 'next' };
  if (lasts.has(key)) return { kind: 'relative', value: 'last' };
  if (womenCompanions.has(key)) return { kind: 'companion', value: 'ladies_free' };
  if (companions.has(key)) return { kind: 'companion', value: 'adult' };
  if (selves.has(key)) return { kind: 'self' };
  if (haves.has(key)) return { kind: 'have' };
  if (fillers.has(key)) return { kind: 'filler' };
  // "ladiesge", "makkalige", "seniorku": "for" glued onto a passenger or ticket word.
  // "hendathige" may be "hendathi" + "ge" or "hendath" + "ige": try each ending that fits.
  for (const ending of GLUED_ENDINGS) {
    if (!token.endsWith(ending) || token.length - ending.length < 3) continue;
    const bareKey = soundKey(token.slice(0, -ending.length));
    if (types.has(bareKey)) return { kind: 'type', value: types.get(bareKey) };
    if (tickets.has(bareKey)) return { kind: 'ticket' };
    if (womenCompanions.has(bareKey)) return { kind: 'companion', value: 'ladies_free' };
    if (companions.has(bareKey)) return { kind: 'companion', value: 'adult' };
  }
  return { kind: 'word' };
}
const GLUED_ENDINGS = ['ige', 'ge', 'ikke', 'kke', 'ukku', 'kku', 'ku', 'ki', 'ke'];

// English ticket words appear in every Indian language, so an Indian-language word outvotes them.
export function wordLanguage(tokens) {
  const votes = {};
  for (const token of tokens) {
    if (token === 'pass' || token === 'passes') continue; // sounds like Hindi "paas" but is said in every language
    const langs = languages.get(soundKey(token));
    if (!langs) continue;
    for (const lang of langs) votes[lang] = (votes[lang] || 0) + (lang === 'en' ? 0.4 : 1 / langs.size);
  }
  const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}
