#!/usr/bin/env node
/*
 * Adds named places from OpenStreetMap (ODbL 1.0, © OpenStreetMap contributors) to each route's landmarks,
 * so "PES University", "Nexus mall" or "Kidwai" resolve to the nearest stop ahead without a live map lookup.
 *
 *   node tools/osm_landmarks.mjs            # query Overpass (cached in tools/osm-cache/) and rewrite the route files
 *   node tools/osm_landmarks.mjs --cached   # rebuild from the cache only, no network
 *
 * Only kinds of place passengers name are kept (hospitals, colleges, temples, malls, stations, tech parks, parks,
 * offices...), only within walking distance of a stop, and never a name that is already a stop or is shared by
 * two far-apart places. Hand-made landmarks stay and win over OSM ones. Re-running replaces the OSM set.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize, similarity } from '../public/lib/text.js';
import { metres } from '../public/lib/route.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const routesDir = join(root, 'public', 'data', 'routes');
const cacheDir = join(root, 'tools', 'osm-cache');
const cachedOnly = process.argv.includes('--cached');
// The main public server, then a mirror of it, for when the first is busy.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];

const NEAR_M = 700; // a passenger walks this far from a stop
const NEAR_BIG_M = 1000; // campuses, hospitals, malls and stations are big and well known
const SAME_NAME_APART_M = 800; // two places with one name further apart than this: the name is ambiguous
const MAX_PER_ROUTE = 1000;

// What OSM calls a place, and how much a passenger is likely to name it (higher first).
function kindOf(tags) {
  const a = tags.amenity, s = tags.shop, l = tags.leisure;
  if (a === 'hospital' || tags.healthcare === 'hospital') return ['hospital', 9, true];
  if (a === 'university' || a === 'college') return ['college', 9, true];
  if (s === 'mall' || s === 'department_store') return ['mall', 9, true];
  if (tags.railway === 'station' || tags.public_transport === 'station' || a === 'bus_station') return ['station', 8, true];
  if (a === 'place_of_worship') return ['temple', 7, false];
  if (tags.landuse === 'commercial' || tags.office === 'it' || tags.office === 'company') return ['office', 6, false];
  if (l === 'stadium' || l === 'park' || l === 'sports_centre') return ['park', 6, l !== 'sports_centre'];
  if (['townhall', 'police', 'courthouse', 'fire_station', 'post_office', 'library', 'community_centre'].includes(a) || tags.office === 'government') return ['office', 5, false];
  if (['cinema', 'theatre', 'arts_centre', 'marketplace'].includes(a) || tags.tourism === 'attraction' || tags.historic) return ['place', 5, false];
  if (a === 'school') return ['school', 4, false];
  return null;
}

const QUERY = (b) => `[out:json][timeout:180];
(
  nwr["name"]["amenity"~"^(hospital|college|university|place_of_worship|bus_station|marketplace|townhall|police|courthouse|library|cinema|theatre|community_centre|arts_centre|fire_station|post_office)$"](${b});
  way["name"]["amenity"="school"](${b});
  nwr["name"]["healthcare"="hospital"](${b});
  nwr["name"]["shop"~"^(mall|department_store)$"](${b});
  nwr["name"]["leisure"~"^(park|stadium|sports_centre)$"](${b});
  nwr["name"]["railway"="station"](${b});
  nwr["name"]["public_transport"="station"](${b});
  nwr["name"]["office"~"^(government|company|it)$"](${b});
  nwr["name"]["landuse"="commercial"](${b});
  nwr["name"]["tourism"="attraction"](${b});
  nwr["name"]["historic"](${b});
);
out center tags;`;

async function overpass(routeId, stops) {
  const file = join(cacheDir, `${routeId.toLowerCase()}.json`);
  if (cachedOnly || existsSync(file) && process.argv.includes('--reuse')) return JSON.parse(readFileSync(file, 'utf8'));
  const pad = 0.01;
  const lats = stops.map((s) => s.lat), lngs = stops.map((s) => s.lng);
  const bbox = [Math.min(...lats) - pad, Math.min(...lngs) - pad, Math.max(...lats) + pad, Math.max(...lngs) + pad].map((n) => n.toFixed(5)).join(',');
  let response;
  for (let attempt = 1; ; attempt++) {
    const server = OVERPASS[(attempt - 1) % OVERPASS.length];
    response = await fetch(server, { method: 'POST', headers: { 'user-agent': 'uniflow-ticketing-demo (build-time extract)' }, body: new URLSearchParams({ data: QUERY(bbox) }) });
    // The public server allows a few queries at a time: wait and try again rather than hammer it.
    if ([429, 502, 503, 504].includes(response.status) && attempt < 6) { console.log(`${new URL(server).host} busy (${response.status}), trying again in ${10 * attempt} s`); await new Promise((r) => setTimeout(r, 10000 * attempt)); continue; }
    break;
  }
  if (!response.ok) throw new Error(`Overpass ${response.status} for ${routeId}`);
  const data = await response.json();
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(file, JSON.stringify(data));
  return data;
}

const GENERIC_TAIL = /\s(hospital|hospitals|college|school|temple|church|mosque|masjid|park|mall|station|office|clinic|layout)$/;
const clean = (text) => text.toLowerCase().replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

function aliasesFor(tags) {
  const out = new Set();
  for (const key of ['name:en', 'name', 'alt_name', 'short_name', 'official_name', 'old_name']) {
    for (const value of (tags[key] || '').split(';')) {
      const a = clean(value);
      if (a.length < 5 || !/[a-z]/.test(a)) continue;
      out.add(a.replace(/^the /, ''));
      // "Ayyappa Swamy Temple" is also asked for as "Ayyappa Swamy"; a single short word is too loose.
      const bare = a.replace(GENERIC_TAIL, '');
      if (bare !== a && bare.includes(' ')) out.add(bare);
      // People say the start of a long name: "Bharath Electronics Limited" -> "bharath electronics",
      // "Jyoti Nivas Women's College" -> "jyoti nivas college" and "jyoti nivas".
      const plain = a.replace(/ (limited|ltd|pvt|private|llp|inc)\b/g, '');
      if (plain !== a && plain.length >= 5) out.add(plain);
      const words = plain.split(' ');
      if (words.length >= 3) {
        const two = words.slice(0, 2);
        const tail = words[words.length - 1];
        if (two.every((w) => !COMMON.has(w)) && two.join('').length >= 8) out.add(two.join(' '));
        if (GENERIC_TAIL.test(' ' + tail)) out.add([...two, tail].join(' '));
      }
    }
  }
  // Drop the trailing district OSM sometimes adds ("Phoenix Hospital, Bengaluru Urban").
  for (const a of [...out]) { const cut = a.replace(/ (bengaluru|bangalore)( urban| rural)?$/, ''); if (cut !== a) { out.delete(a); out.add(cut); } }
  // A Kannada name, read the way the app reads Kannada speech: "ಕಿದ್ವಾಯಿ" -> "kidvaayi".
  if (tags['name:kn']) {
    const latin = tokenize(tags['name:kn']).join(' ');
    if (latin.length >= 5) out.add(latin);
  }
  // A name made only of common words ("Metro", "Park 2", "Central", "Shell") names nothing in particular.
  return [...out].filter((a) => !a.split(' ').every((w) => COMMON.has(w) || /^\d+$/.test(w)));
}
const COMMON = new Set(['metro', 'park', 'central', 'city', 'shell', 'new', 'old', 'main', 'road', 'cross', 'temple', 'church', 'mosque', 'masjid', 'school', 'college', 'hospital', 'clinic', 'mall', 'station', 'office', 'bank', 'police', 'post', 'market', 'bus', 'stop', 'stand', 'garden', 'ground', 'playground', 'public', 'government', 'high', 'primary', 'international', 'english', 'block', 'gate', 'tower', 'command', 'company', 'india', 'indian', 'bengaluru', 'bangalore', 'sri', 'shri', 'sree', 'the', 'and', 'of']);

for (const { file, id } of JSON.parse(readFileSync(join(routesDir, 'index.json'), 'utf8'))) {
  const path = join(routesDir, file);
  const route = JSON.parse(readFileSync(path, 'utf8'));
  const raw = await overpass(id, route.stops);

  const handMade = route.landmarks.filter((m) => m.source !== 'osm');
  const taken = new Set([...route.stops.flatMap((s) => s.aliases), ...handMade.flatMap((m) => m.aliases), ...route.offRoute.flatMap((p) => p.aliases)].map(clean));

  // Multi-word stop and area names, longest first, as whole words with an optional plural "s".
  const takenList = [...taken];
  const stopNames = [...taken].filter((a) => a.includes(' ')).sort((a, b) => b.length - a.length)
    .map((a) => new RegExp(`(^| )${a.split(' ').map((w) => `${w}s?`).join(' ')}( |$)`));
  const stripStopNames = (alias) => stopNames.reduce((text, name) => text.replace(name, ' '), alias).replace(/\s+/g, ' ').trim();
  const found = [];
  for (const el of raw.elements) {
    const tags = el.tags || {};
    const kind = kindOf(tags);
    if (!kind) continue;
    const [category, weight, big] = kind;
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (lat == null) continue;
    const nearest = Math.min(...route.stops.map((s) => metres({ lat, lng }, s)));
    if (nearest > (big ? NEAR_BIG_M : NEAR_M)) continue;
    // A company office drawn as a single point is a shop-front ("Shell"); a campus drawn as an area is a landmark.
    if (tags.office === 'company' && el.type === 'node') continue;
    const own = aliasesFor(tags);
    // OSM's "Electronic City" is the terminus by another name, and "Ayyapa Swamy Temple" is the hand-made
    // "Ayyappa swamy temple" spelled differently: the stop or landmark already answers to it.
    if (own.some((a) => taken.has(a) || takenList.some((t) => t.length >= 8 && similarity(a.replace(/ /g, ''), t.replace(/ /g, '')) >= 0.9))) continue;
    // "NTTF Electronics City" holds a stop's name; "Electronic City" alone must not half-match it. Keep "nttf".
    const aliases = [...new Set(own.map((a) => stripStopNames(a)).filter((a) => a && a.length >= 4 && !taken.has(a)))];
    if (!aliases.length) continue;
    found.push({ el, name: (tags['name:en'] || tags.name).replace(/,?\s*(Bengaluru|Bangalore)( Urban| Rural)?$/i, '').trim(), category, weight: weight + (el.type === 'node' ? 0 : 1), lat, lng, nearest, aliases });
  }

  // A name used by two places far apart ("Ganesha Temple") cannot say which one is meant: drop it everywhere.
  const byAlias = new Map();
  for (const place of found) for (const a of place.aliases) (byAlias.get(a) ?? byAlias.set(a, []).get(a)).push(place);
  const ambiguous = new Set([...byAlias].filter(([, places]) => places.some((p) => places.some((q) => metres(p, q) > SAME_NAME_APART_M))).map(([a]) => a));

  // One entry per name: buildings of one campus ("Christ University Block 2") collapse into the best-known one.
  const kept = new Map();
  for (const place of found.sort((a, b) => b.weight - a.weight || a.nearest - b.nearest)) {
    const aliases = place.aliases.filter((a) => !ambiguous.has(a) && !kept.has(a));
    if (!aliases.length) continue;
    const entry = { id: `osm_${place.el.type[0]}${place.el.id}`, name: place.name, category: `osm:${place.category}`, lat: +place.lat.toFixed(5), lng: +place.lng.toFixed(5), aliases, source: 'osm' };
    for (const a of aliases) kept.set(a, entry);
  }
  const all = [...new Set(kept.values())];
  const osm = all.slice(0, MAX_PER_ROUTE);

  route.landmarks = [...handMade, ...osm];
  if (!/OpenStreetMap/.test(route.note)) route.note += ' Landmarks near the route from OpenStreetMap (ODbL 1.0, © OpenStreetMap contributors).';
  writeFileSync(path, JSON.stringify(route));
  console.log(`${id.padEnd(8)} OSM places ${String(raw.elements.length).padStart(5)}  kept ${String(osm.length).padStart(4)} of ${all.length}  ambiguous names dropped ${ambiguous.size}  hand-made ${handMade.length}`);
}
