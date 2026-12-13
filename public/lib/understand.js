import { tokenize, similarity, scriptLanguage, soundKey } from './text.js';
import { classify, wordLanguage, TENS } from './lexicon.js';
import { nearestStop, boardingIndex } from './route.js';

export const CONFIDENT = 0.75;
const OSM_FLOOR = 0.85;
const PLACE_FLOOR = 0.62; // below this a phrase is treated as background chatter
const TOO_CLOSE = 0.08; // two stops scoring within this are a tie the conductor must break
const NEAR_M = 500;
const FAR_M = 1500;
const WORTH_SUGGESTING_M = 3000; // an off-route place further than this gets no "nearest stop"
const CASE_ENDING = /(ige|ikke|kke|akke|ge|ku|ki)$/; // "Madiwalakke", "Majesticge": "to" glued onto the name
const PARTIAL = 0.7; // "silk" for "Silk Board": offered to the conductor, never issued on its own
const MAX_GROUP = 50;
// Words in many stop names that say nothing about which stop is meant.
const GENERIC = new Set(['circle', 'junction', 'layout', 'cross', 'nagar', 'nagara', 'bridge', 'signal', 'colony', 'station', 'hospital', 'college', 'metro', 'stand', 'office', 'apartment', 'appartment', 'parking', 'temple', 'church', 'school', 'market', 'flyover', 'police', 'division', 'university', 'mall', 'road', 'main', 'gate', 'bus']);
export const BIG_GROUP = 10; // above this the conductor is asked to check the count

const gazetteers = new WeakMap();
function gazetteer(data) {
  if (gazetteers.has(data)) return gazetteers.get(data);
  const entries = [];
  for (const stop of data.stops) for (const alias of stop.aliases) entries.push({ alias, kind: 'stop', place: stop });
  for (const mark of data.landmarks) for (const alias of mark.aliases) entries.push({ alias, kind: 'landmark', place: mark });
  for (const other of data.offRoute) for (const alias of other.aliases) entries.push({ alias, kind: 'offRoute', place: other });
  for (const entry of entries) { entry.target = entry.alias.replace(/ /g, ''); entry.keyLength = soundKey(entry.target).length; }
  gazetteers.set(data, entries);
  return entries;
}

// Best text match per place over every 1-4 word window of the utterance.
function findPlaces(tokens, data) {
  const entries = gazetteer(data);
  const found = new Map();
  for (let start = 0; start < tokens.length; start++) {
    for (let size = 1; size <= 4 && start + size <= tokens.length; size++) {
      const words = tokens.slice(start, start + size);
      // "cancer aspatre" should meet the alias "cancer hospital": compare kinds of place by one name.
      const phrase = words.map((word) => { const c = classify(word); return c.kind === 'category' ? c.value : word; }).join('');
      if (phrase.length < 3) continue;
      // "hospital" or "do ticket" alone names nothing, however close it looks to "St John's hospital".
      if (!words.some((word) => classify(word).kind === 'word')) continue;
      const forms = [phrase];
      if (CASE_ENDING.test(phrase) && phrase.replace(CASE_ENDING, '').length >= 4) forms.push(phrase.replace(CASE_ENDING, ''));
      const formLengths = forms.map((form) => soundKey(form).length);
      for (const entry of entries) {
        // An OpenStreetMap name too much longer or shorter cannot reach its floor: skip the costly comparison.
        if (entry.place.source === 'osm' && formLengths.every((n) => 1 - Math.abs(n - entry.keyLength) / Math.max(n, entry.keyLength) < OSM_FLOOR)) continue;
        const target = entry.target;
        let text = Math.max(...forms.map((form) => similarity(form, target)));
        // "PES University" is not "Christ University": a shared generic word must not carry the match,
        // so the distinctive words have to sound alike too.
        const ownWords = (list) => list.filter((word) => !GENERIC.has(word)).join('');
        const aliasWords = entry.alias.split(' ');
        const mine = ownWords(words.map((word) => { const c = classify(word); return c.kind === 'category' ? c.value : word; }));
        const theirs = ownWords(aliasWords);
        if (text >= PLACE_FLOOR && mine && theirs && mine.length < phrase.length && theirs.length < target.length) {
          text = Math.min(text, Math.max(similarity(mine, theirs), similarity(phrase, target) >= 0.95 ? 1 : 0));
        }
        // One distinctive word of a longer name ("silk", "koramangala" in "Water Tank Koramangala") is a partial hit.
        // Not for OpenStreetMap places: among hundreds of names, one word ("city") half-matches too many.
        if (size === 1 && entry.alias.includes(' ') && entry.place.source !== 'osm') {
          const words = entry.alias.split(' ');
          const partial = words.some((word, i) => (i === 0 ? word.length >= 4 : word.length >= 6 && !GENERIC.has(word)) && similarity(phrase, word) >= 0.85);
          if (partial) text = Math.max(text, PARTIAL);
        }
        // Short names collide easily, so they need a near-exact hit.
        if (target.length <= 4 && text < 1) continue;
        if (text < PLACE_FLOOR) continue;
        // Hundreds of OpenStreetMap names sit near the route: one must sound nearly the same, or "Banashankari"
        // half-matches "Banasawadi Hospital" and wins over "this bus does not go to Banashankari".
        if (entry.place.source === 'osm' && text < OSM_FLOOR) continue;
        const key = entry.kind + ':' + (entry.place.id || entry.place.name);
        const previous = found.get(key);
        const better = !previous || text > previous.text || (text === previous.text && target.length > previous.length);
        if (better) found.set(key, { ...entry, text, length: target.length, start, end: start + size, heard: words.join(' ') });
      }
    }
  }
  return [...found.values()];
}

function distanceScore(distance) {
  if (distance <= NEAR_M) return 1;
  if (distance >= FAR_M) return 0.2;
  return 1 - (0.8 * (distance - NEAR_M)) / (FAR_M - NEAR_M);
}

function scorePlace(match, data, boarded) {
  const ahead = data.stops.slice(boarded + 1);
  if (match.kind === 'stop') {
    const position = data.stops.indexOf(match.place);
    return { ...match, stop: match.place, isAhead: position > boarded, confidence: position > boarded ? match.text : 0, distance: 0, via: null };
  }
  const overall = nearestStop(data.stops, match.place);
  const upcoming = ahead.length ? nearestStop(ahead, match.place) : null;
  // A landmark nowhere near this route is somewhere the bus does not go, not somewhere it has passed.
  if (match.kind === 'landmark' && overall.distance > FAR_M) match = { ...match, kind: 'offRoute' };
  if (match.kind === 'offRoute') return { ...match, stop: upcoming?.stop, isAhead: false, confidence: 0, distance: upcoming?.distance, via: match.place.name };
  const isAhead = Boolean(upcoming) && upcoming.distance < FAR_M && data.stops.indexOf(overall.stop) > boarded;
  return {
    ...match,
    stop: upcoming?.stop,
    isAhead,
    confidence: isAhead ? match.text * (0.6 + 0.4 * distanceScore(upcoming.distance)) : 0,
    distance: upcoming?.distance,
    via: match.place.name,
  };
}

// "My" in the languages heard: it names a companion ("nanna paapu", "meri beti"), not the speaker's own ticket.
const MINE = new Set(['my', 'mera', 'meri', 'mere', 'apna', 'apni', 'apne', 'nanna', 'enna', 'en']);

function countPassengers(tokens, used) {
  const counts = {};
  let pending = null;
  let bareTickets = 0;
  let lastKind = null;
  let companions = 0;
  let women = 0; // companions who are women by the word: "wife", "behen", "hendathi"
  let selfSaid = false; // "nanage", "me", "mujhe": the speaker is one of the passengers
  let mineSaid = false; // "my", "nanna", "meri": someone else is named, as in "me and my child"
  const unnumbered = []; // types named without a number of their own: "ladies" in "eradu ticket, ladies"
  tokens.forEach((token, i) => {
    if (used.has(i)) return;
    let { kind, value } = classify(token);
    // Hindi "do" means both "two" and "give": "do ticket" counts, "ticket do" asks.
    if (token === 'do' && (lastKind === 'ticket' || lastKind === 'type')) {
      const next = tokens[i + 1] && classify(tokens[i + 1]).kind;
      if (next !== 'ticket' && next !== 'type') kind = 'filler';
    }
    if (kind === 'companion') { companions++; if (value === 'ladies_free') women++; return; }
    if (kind === 'self') selfSaid = true;
    if (MINE.has(token)) mineSaid = true;
    if (kind === 'number' && lastKind === 'number' && TENS.has(pending) && value < 10) pending += value;
    else if (kind === 'number') pending = value;
    else if (kind === 'type') {
      if (pending === null) unnumbered.push(value);
      counts[value] = (counts[value] || 0) + (pending ?? 1);
      pending = null;
    } else if (kind === 'ticket') {
      // "ondu senior ticket": the ticket word repeats the type, it is not another passenger.
      if (pending !== null) bareTickets += pending;
      pending = null;
    } else if (kind === 'word') return;
    lastKind = kind;
  });
  if (pending !== null) bareTickets += pending;
  // "Eradu ticket kodi, ladies ge": one type named with no number, and a bare count, are the same
  // passengers. Two tickets for ladies, not two men and one lady.
  const named = Object.keys(counts);
  // "Erd ticket kodi nanage, nanna paapuge": two tickets, for me and my child. The child named once is one,
  // and the speaker is the rest, as adults.
  // Only when another person is named as "my ...": "mujhe 2 ticket chahiye, senior citizen wala" is two
  // senior tickets, the type says which kind of ticket, not who else is travelling.
  if (selfSaid && mineSaid && bareTickets && unnumbered.length) {
    const namedOnce = unnumbered.reduce((sum, type) => sum + (type === 'adult' ? 0 : 1), 0);
    counts.adult = (counts.adult || 0) + Math.max(1, bareTickets - namedOnce);
    bareTickets = 0;
  } else if (selfSaid && mineSaid && !bareTickets && unnumbered.length && !counts.adult && named.every((type) => type !== 'adult')) {
    counts.adult = 1; // "nanage mattu nanna paapuge": me and my child, no number said
  }
  if (bareTickets && named.length === 1 && unnumbered.length === 1 && unnumbered[0] === named[0]) {
    counts[named[0]] = bareTickets;
    bareTickets = 0;
  }
  // "Eradu ticket, nanage mattu nanna hendathige": of the count, the wife is a woman and the rest adults.
  if (bareTickets && women && !Object.keys(counts).length) {
    counts.ladies_free = Math.min(women, bareTickets - 1) || 0;
    bareTickets -= counts.ladies_free;
  }
  if (bareTickets) counts.adult = (counts.adult || 0) + bareTickets;
  // "Me and my wife" names no number: the speaker (an adult) plus each person they mention.
  if (!Object.keys(counts).length && companions) {
    counts.adult = companions - women + 1;
    if (women) counts.ladies_free = women;
  }
  return Object.entries(counts).filter(([, count]) => count > 0).map(([type, count]) => ({ type, count: Math.min(count, MAX_GROUP) }));
}

function readSegment(tokens, data, boarded) {
  const places = findPlaces(tokens, data).map((match) => scorePlace(match, data, boarded));
  const strongest = [...places].sort((a, b) => b.text - a.text || b.length - a.length)[0];
  const used = new Set();
  if (strongest) for (let i = strongest.start; i < strongest.end; i++) used.add(i);
  const category = tokens.map((token, i) => (used.has(i) ? null : classify(token))).find((c) => c?.kind === 'category')?.value;
  return { places, strongest, category, passengers: countPassengers(tokens, used) };
}

function options(scored) {
  const byStop = new Map();
  for (const item of scored) {
    if (!item.isAhead || !item.stop) continue;
    const previous = byStop.get(item.stop.id);
    if (!previous || item.confidence > previous.confidence) byStop.set(item.stop.id, item);
  }
  return [...byStop.values()]
    .sort((a, b) => b.confidence - a.confidence)
    .map(({ stop, confidence, distance, via }) => ({ stopId: stop.id, confidence: Number(confidence.toFixed(2)), distance: Math.round(distance || 0), via }));
}

/**
 * Reads one spoken request against the live position of the bus.
 * status: ok | choose | fare | passed | off_route | no_match | empty | cancel | pass_sale | pass_check
 * trace: what was weighed on the way, for the "How it decided" panel.
 */
export function understand(transcript, data, progress, heardLanguage) {
  const trace = {};
  return { ...interpret(transcript, data, progress, heardLanguage, trace), trace };
}

function placeName(place) {
  return typeof place.name === 'string' ? place.name : place.name.en;
}

function interpret(transcript, data, progress, heardLanguage, trace) {
  const tokens = tokenize(transcript);
  const fromScript = scriptLanguage(transcript);
  const fromWords = !fromScript && wordLanguage(tokens);
  const language = fromScript || fromWords || heardLanguage || 'en';
  trace.language = { code: language, how: fromScript ? 'script' : fromWords ? 'words' : heardLanguage ? 'recogniser' : 'default' };
  if (!tokens.length) return { status: 'empty', language, passengers: [], options: [], corrected: false };

  const boarded = boardingIndex(progress);
  const kinds = tokens.map((token) => classify(token));
  const has = (kind) => kinds.some((c) => c.kind === kind);
  const whole = readSegment(tokens, data, boarded);
  const named = whole.strongest && whole.strongest.text >= CONFIDENT;
  const inPlace = (i) => whole.strongest && i >= whole.strongest.start && i < whole.strongest.end;
  trace.words = tokens.map((token, i) => ({ token, kind: inPlace(i) ? 'place' : kinds[i].kind, value: kinds[i].value ?? null }));
  trace.bus = { at: data.stops[Math.min(boarded, data.stops.length - 1)].id, ahead: data.stops.length - 1 - boarded, behind: boarded };
  trace.thresholds = { confident: CONFIDENT, partial: PARTIAL, floor: PLACE_FLOOR };
  trace.candidates = [...whole.places]
    .sort((a, b) => b.confidence - a.confidence || b.text - a.text)
    .slice(0, 4)
    .map((c) => ({ heard: c.heard, alias: c.alias, kind: c.kind, name: placeName(c.place), text: Number(c.text.toFixed(2)), stopId: c.stop?.id ?? null, distance: Math.round(c.distance || 0), ahead: c.isAhead, confidence: Number(c.confidence.toFixed(2)) }));

  // "Cancel" or "beda" with no place in it means the passenger changed their mind.
  if (has('cancel') && !named) return { status: 'cancel', language, passengers: [], options: [], corrected: false };

  // A pass is either bought ("ondu daily pass") or shown ("pass ide"): neither needs a destination.
  if (has('pass')) {
    const period = kinds.find((c) => c.kind === 'period')?.value;
    const count = Math.min(kinds.find((c) => c.kind === 'number')?.value ?? 1, MAX_GROUP);
    const status = period && !has('have') ? 'pass_sale' : 'pass_check';
    return { status, passType: period ?? null, count, language, passengers: [], options: [], corrected: false };
  }

  // "two adults, no, one adult one child": whatever follows the last correction word wins.
  const protectedSpan = whole.strongest;
  let cut = -1;
  tokens.forEach((token, i) => {
    const inPlace = protectedSpan && i >= protectedSpan.start && i < protectedSpan.end;
    if (!inPlace && i > 0 && classify(token).kind === 'correction') cut = i;
  });
  let spoken = whole;
  let corrected = false;
  if (cut > 0 && cut < tokens.length - 1) {
    const before = readSegment(tokens.slice(0, cut), data, boarded);
    const after = readSegment(tokens.slice(cut + 1), data, boarded);
    const newPlace = after.strongest || after.category;
    if (newPlace || after.passengers.length) {
      corrected = true;
      spoken = { ...(newPlace ? after : before), passengers: after.passengers.length ? after.passengers : before.passengers };
    }
  }

  const passengers = spoken.passengers.length ? spoken.passengers : [{ type: 'adult', count: 1 }];
  const people = passengers.reduce((sum, p) => sum + p.count, 0);
  // passengersSaid: false when the count is the default of one, so a caller can keep counts it already has.
  const base = { language, passengers, passengersSaid: spoken.passengers.length > 0, corrected, bigGroup: people > BIG_GROUP };
  const strongest = spoken.strongest;
  // "How much to Silk Board?" asks the fare. With a count in it, it is an order that also asks the price.
  const asking = has('question') && !spoken.passengers.length;
  const answer = (result) => (asking && result.status === 'ok' ? { ...result, status: 'fare' } : result);

  // "Next stop" and "last stop" are names too, relative to where the bus is now.
  const relative = kinds.find((c) => c.kind === 'relative')?.value;
  if (relative && !(strongest && strongest.text >= CONFIDENT)) {
    const ahead = data.stops.slice(boarded + 1);
    const stop = relative === 'next' ? ahead[0] : ahead[ahead.length - 1];
    if (stop) return answer({ ...base, status: 'ok', stopId: stop.id, confidence: 1, via: null, options: [] });
  }

  // A bare "hospital" names a kind of place: offer every one that is still ahead.
  if ((!strongest || strongest.text < CONFIDENT) && spoken.category) {
    const ofKind = (list, kind) => list
      .filter((place) => place.category === spoken.category)
      .map((place) => scorePlace({ kind, place, text: 1 }, data, boarded));
    const sameKind = [...ofKind(data.stops, 'stop'), ...ofKind(data.landmarks, 'landmark')];
    const choices = options(sameKind);
    if (choices.length === 1) return answer({ ...base, status: 'ok', stopId: choices[0].stopId, confidence: choices[0].confidence, via: choices[0].via, options: choices });
    if (choices.length > 1) return { ...base, status: 'choose', options: choices.slice(0, 3) };
    if (sameKind.length) return { ...base, status: 'passed', place: spoken.category, suggestion: data.stops[boarded + 1]?.id, options: [] };
  }

  if (!strongest) return { ...base, status: 'no_match', options: [] };

  // A name heard inside a longer name that matched in full is part of it, not a rival:
  // "e city" in "BHEL E City" is not the Electronic City terminus.
  const inside = (p, q) => q !== p && q.kind !== 'offRoute' && q.text >= CONFIDENT && q.start <= p.start && q.end >= p.end && q.end - q.start > p.end - p.start;
  const choices = options(spoken.places.filter((p) => !spoken.places.some((q) => inside(p, q))));
  const best = choices[0];
  // Somewhere this bus goes beats somewhere it doesn't: "Forum mall" on the Whitefield route is the Whitefield Forum.
  // A merely similar-sounding stop ("Bommanahalli" for "Marathahalli") is not enough.
  if (strongest.kind === 'offRoute' && best && best.confidence >= PARTIAL) return { ...base, status: 'choose', options: choices.slice(0, 3) };
  if (strongest.text >= CONFIDENT && !strongest.isAhead && (!best || best.confidence < strongest.text)) {
    const place = strongest.kind === 'stop' ? strongest.place.name.en : strongest.place.name;
    const status = strongest.kind === 'offRoute' ? 'off_route' : 'passed';
    const walkable = strongest.distance < WORTH_SUGGESTING_M ? strongest.stop?.id : undefined;
    const suggestion = status === 'off_route' ? walkable : data.stops[boarded + 1]?.id;
    const placeStopId = strongest.kind === 'stop' ? strongest.place.id : undefined;
    return { ...base, status, place, placeStopId, suggestion, options: [] };
  }
  if (!best) return { ...base, status: 'no_match', options: [] };

  const tie = choices[1] && best.confidence - choices[1].confidence < TOO_CLOSE;
  if (best.confidence < CONFIDENT || tie) return { ...base, status: 'choose', options: choices.slice(0, 3) };
  return answer({ ...base, status: 'ok', stopId: best.stopId, confidence: best.confidence, via: best.via, options: choices.slice(0, 3) });
}

// Names worth biasing the recogniser towards: only places the bus can still reach.
export function keytermsAhead(data, progress) {
  const ahead = data.stops.slice(boardingIndex(progress) + 1);
  const marks = data.landmarks.filter((mark) => ahead.length && nearestStop(ahead, mark).distance < FAR_M);
  return [...ahead.flatMap((stop) => [stop.name.en, stop.aliases[0]]), ...marks.map((mark) => mark.name)].slice(0, 50);
}
