// Real BMTC routes from the community GTFS feed (tools/gtfs_extract.py builds public/data/routes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { understand } from '../public/lib/understand.js';
import { fareFor } from '../public/lib/route.js';

const load = (file) => JSON.parse(readFileSync(new URL(`../public/data/routes/${file}`, import.meta.url)));
const index = load('index.json');
const routes = Object.fromEntries(index.map((r) => [r.id, load(r.file)]));
const stop = (data, id) => data.stops.find((s) => s.id === id);
const pick = (data, said, progress = 0) => understand(said, data, progress);

test('every listed route loads with stops, Kannada names and a full fare table', () => {
  assert.deepEqual(index.map((r) => r.id), ['KBS-3E', '500-D', 'V-500D', 'KBS-1K']);
  for (const [id, data] of Object.entries(routes)) {
    assert.ok(data.stops.length >= 30, id);
    const kannada = data.stops.filter((s) => s.name.kn).length;
    assert.ok(kannada >= data.stops.length - 2, `${id}: ${kannada} Kannada names`);
    const n = data.stops.length;
    let missing = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (data.fare.table[i][j] == null) missing++;
    assert.equal(missing, 0, `${id} fare pairs missing`);
  }
});

test('fares are BMTC’s, from the table, with concessions on top', () => {
  const kbs = routes['KBS-3E'];
  const from = kbs.stops[0];
  assert.equal(fareFor(kbs, from, stop(kbs, 'corporation'), [{ type: 'adult', count: 1 }]).total, 18);
  assert.equal(fareFor(kbs, from, stop(kbs, 'madivala'), [{ type: 'adult', count: 1 }]).total, 35);
  assert.equal(fareFor(kbs, from, stop(kbs, 'kudlu_gate'), [{ type: 'adult', count: 2 }, { type: 'child', count: 1 }]).total, 38 * 2 + 19);
});

test('the Vajra AC bus costs more and has no free travel for women', () => {
  const ordinary = routes['500-D'];
  const vajra = routes['V-500D'];
  const end = (data) => data.fare.table[0][data.stops.length - 1];
  assert.ok(end(vajra) > end(ordinary), `${end(vajra)} vs ${end(ordinary)}`);
  assert.equal(vajra.fare.womenFree, null);
  assert.equal(ordinary.fare.womenFree, 'Shakti');
});

const phrases = [
  ['KBS-3E', 'Madiwala ondu senior citizen, ondu child', 'madivala'],
  ['KBS-3E', 'ಮಡಿವಾಳ ಎರಡು ಟಿಕೆಟ್', 'madivala'],
  ['KBS-3E', 'Kudlu Gate ondu ladies ticket', 'kudlu_gate'],
  ['KBS-3E', 'NIMHANS ek ticket', 'nimhans_hospital'],
  ['KBS-3E', 'Dairy Circle', 'bengaluru_dairy_circle'],
  ['KBS-3E', 'Bommanahalli', 'bommanahalli_hosur_road'],
  ['KBS-3E', 'Shanthinagar', 'shanthinagara_bus_stand'],
  ['KBS-3E', 'Koramangala', 'water_tank_koramangala'],
  ['KBS-3E', 'Infosys ondu ticket', 'infosys_parking_lot'],
  ['KBS-3E', 'Electronic City, do adult ek bachcha', 'electronic_city_wipro_main_gate'],
  ['500-D', 'Silk Board ge eradu ticket', 'central_silk_board'],
  ['500-D', 'KR Puram', 'kr_pura_railway_station'],
  ['500-D', 'Marathahalli', 'kalamandira_marathahalli_bridge'],
  ['500-D', 'Bellandur', 'bellanduru_city_light_appartment'],
  ['500-D', 'Intel', 'eco_space'],
  ['KBS-1K', 'Whitefield', 'white_field_post_office'],
  ['KBS-1K', 'Domlur', 'domlur'],
  ['KBS-1K', 'Majestic ge ondu ticket', 'majestic'],
];

for (const [route, said, stopId] of phrases) {
  test(`${route}: "${said}"`, () => {
    const r = pick(routes[route], said);
    assert.equal(r.status, 'ok', JSON.stringify(r));
    assert.equal(r.stopId, stopId);
  });
}

test('Silk Board is not a KBS-3E stop, so it maps to the stop beside the junction', () => {
  const r = pick(routes['KBS-3E'], 'Silk Board ge eradu ticket');
  assert.equal(r.stopId, 'madivala');
  assert.equal(r.via, 'Central Silk Board');
});

test('places a route does not serve are refused there but served on the right route', () => {
  assert.equal(pick(routes['KBS-3E'], 'Marathahalli').status, 'off_route');
  assert.equal(pick(routes['500-D'], 'Christ University').status, 'off_route');
  assert.equal(pick(routes['500-D'], 'Electronic City').status, 'off_route');
});

test('a name the route shares with an off-route landmark offers the route’s stop', () => {
  const r = pick(routes['KBS-1K'], 'Forum mall');
  assert.equal(r.status, 'choose');
  assert.equal(r.options[0].stopId, 'forum_mall_white_field');
});

test('a stop the bus has passed sends the passenger to the next one', () => {
  const r = pick(routes['KBS-3E'], 'Corporation', 8);
  assert.equal(r.status, 'passed');
  assert.equal(r.suggestion, routes['KBS-3E'].stops[9].id);
});

test('the area on the destination board means the last stop; earlier stops there keep their own names', () => {
  const route = routes['KBS-3E'];
  const last = route.stops.at(-1).id;
  for (const said of ['Electronic City', 'Electronic City ondu ticket', 'E City ge eradu', 'ecity']) {
    const r = pick(route, said);
    assert.equal(r.status, 'ok', said);
    assert.equal(r.stopId, last, said);
  }
  assert.equal(pick(route, 'PESCE College').stopId, 'pesce_college_electronic_city');
  assert.equal(pick(route, 'illa, PESCE College').stopId, 'pesce_college_electronic_city');
  // "e city" inside the full name "BHEL E City" is that stop, not the terminus.
  assert.equal(pick(route, 'BHEL E City ondu').stopId, 'bhel_e_city');
});

test('a landmark request names its nearest stop, on screen and out loud', async () => {
  const { readback, nearest } = await import('../public/lib/i18n.js');
  const route = routes['KBS-3E'];
  const r = pick(route, 'Silk Board ge eradu ticket');
  assert.equal(r.stopId, 'madivala');
  assert.equal(r.via, 'Central Silk Board');
  assert.equal(r.options[0].distance, 517);
  const stop = route.stops.find((s) => s.id === 'madivala');
  assert.match(readback('en', stop, r.passengers, 70, r.via), /^Nearest stop to Central Silk Board: Madivala, 2 adult, 70 rupees\.$/);
  assert.match(readback('kn', stop, r.passengers, 70, r.via), /^Central Silk Board ಗೆ ಹತ್ತಿರದ ನಿಲ್ದಾಣ: /);
  assert.equal(nearest('en').show('Central Silk Board', 'Madivala', 517), 'Central Silk Board is not a stop on this route. Nearest stop: Madivala, 517 m away.');
  // A stop asked for by name has no landmark, so nothing extra is said.
  assert.equal(pick(route, 'Madiwala ondu').via, null);
});

test('Wispr Flow Kannada: "erad" is two, and "ಲೇಡೀಸ್ಗೆ" (ladies + "for") is a free ladies ticket', () => {
  const route = routes['500-D'];
  const r = pick(route, 'ಇದು ವೀರಣ್ಣ ಪಲ್ಲೆ ಎರಡು ಕಡೆ ಲೇಡೀಸ್ಗೆ');
  assert.equal(r.stopId, 'veeranapalya');
  assert.deepEqual(r.passengers, [{ type: 'ladies_free', count: 2 }]);
  assert.deepEqual(pick(route, 'Veeranapalya erad ticket').passengers, [{ type: 'adult', count: 2 }]);
  assert.deepEqual(pick(route, 'Veeranapalya ondu ledis ticket').passengers, [{ type: 'ladies_free', count: 1 }]);
  assert.deepEqual(pick(route, 'Veeranapalya ondu makkalige').passengers, [{ type: 'child', count: 1 }]);
  // A place name that happens to end in "ge" or "ki" is not cut down to a passenger word.
  assert.equal(pick(route, 'Hebbala ondu ticket').passengers[0].type, 'adult');
});

test('"two tickets, for ladies" is two ladies, not two men and a lady', () => {
  const route = routes['KBS-3E'];
  const said = (text) => pick(route, text).passengers;
  assert.deepEqual(said('ಆಡರ್. ಇದು ಸಿಲ್ಕ್ ಬೋರ್ಡ್ಗೆ ಎರಡ್ ಟಿಕೆಟ್ ಕೊಡಿ, ಲೇಡೀಸ್ಗೆ'), [{ type: 'ladies_free', count: 2 }]);
  assert.deepEqual(said('Silk Board ge ladies ge eradu ticket'), [{ type: 'ladies_free', count: 2 }]);
  assert.deepEqual(said('Madiwala do ticket senior'), [{ type: 'senior', count: 2 }]);
  // Each type with its own number keeps it.
  assert.deepEqual(said('Madiwala eradu ticket ondu child'), [{ type: 'child', count: 1 }, { type: 'adult', count: 2 }]);
  assert.deepEqual(said('Madiwala ondu senior citizen, ondu child'), [{ type: 'senior', count: 1 }, { type: 'child', count: 1 }]);
});

test('"PES University" is the PESCE stop on KBS-3E, never Christ University', () => {
  const r = pick(routes['KBS-3E'], 'ಇದು ಎರಡು PES University tickets ಕೊಡಿ.');
  assert.equal(r.stopId, 'pesce_college_electronic_city');
  assert.equal(r.via, null);
  assert.deepEqual(r.passengers, [{ type: 'adult', count: 2 }]);
  assert.equal(pick(routes['KBS-3E'], 'Christ University ondu ticket').via, 'Christ University');
  // A shared generic word alone is not a match.
  const other = pick(routes['500-D'], 'PES University ondu ticket');
  assert.notEqual(other.status, 'ok');
  assert.ok(!(other.options || []).some((o) => /christ/i.test(o.via || '')));
});

test('Wispr Flow Kannada "ಸೀನಿಯರ್ ಸಿಟಿಜನ್‌ಗಳು" and "ಸೀನಿಯರ್‌ಗೆ" are senior tickets', () => {
  const route = routes['KBS-3E'];
  const a = pick(route, 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ ಸಿಟಿಗೆ ಇಬ್ಬರು ಸೀನಿಯರ್ ಸಿಟಿಜನ್‌ಗಳು ಕುಡಿ.', 29);
  assert.equal(a.stopId, 'electronic_city_wipro_main_gate');
  assert.deepEqual(a.passengers, [{ type: 'senior', count: 2 }]);
  const b = pick(route, 'ಇದು ಅಹ್ ಕೊನ್ನಪ್ಪನ ಅಗ್ರಹಾರ ಎರಡು ಟಿಕೆಟ್ ಕೊಡಿ, ಸೀನಿಯರ್‌ಗೆ.');
  assert.equal(b.stopId, 'konappana_agarhara');
  assert.deepEqual(b.passengers, [{ type: 'senior', count: 2 }]);
});

test('a stop said on its own is marked as having no passenger count of its own', () => {
  const route = routes['KBS-3E'];
  assert.equal(pick(route, 'Kudlu Gate').passengersSaid, false);
  assert.equal(pick(route, 'Kudlu Gate ondu child').passengersSaid, true);
});

test('"Erd ticket kodi nanage, nanna paapuge": me and my child is one adult and one child', () => {
  const route = routes['KBS-3E'];
  const said = (text) => pick(route, text).passengers;
  const r = pick(route, 'ಎರ್ಡ್ ಟಿಕೆಟ್ ಕೊಡಿ ನನಗೆ, ನನ್ನ ಪಾಪುಗೆ ಮಡಿವಾಳಗೆ.');
  assert.equal(r.stopId, 'madivala');
  assert.deepEqual(r.passengers, [{ type: 'child', count: 1 }, { type: 'adult', count: 1 }]);
  assert.deepEqual(said('Madiwala ondu paapu'), [{ type: 'child', count: 1 }]);
  assert.deepEqual(said('Madiwala nanage mattu nanna paapuge'), [{ type: 'child', count: 1 }, { type: 'adult', count: 1 }]);
  // Without "me", a bare count still belongs to the one kind named.
  assert.deepEqual(said('Madiwala eradu ticket ladies ge'), [{ type: 'ladies_free', count: 2 }]);
  assert.deepEqual(said('Madiwala mujhe do ticket'), [{ type: 'adult', count: 2 }]);
});

test('"me and my wife": the wife is a woman by the word, the speaker stays an adult', () => {
  const route = routes['KBS-3E'];
  const said = (text) => pick(route, text).passengers;
  assert.deepEqual(said('Madiwala nanu mattu nanna hendathi'), [{ type: 'adult', count: 1 }, { type: 'ladies_free', count: 1 }]);
  assert.deepEqual(said('Madiwala eradu ticket nanage mattu nanna hendathige'), [{ type: 'ladies_free', count: 1 }, { type: 'adult', count: 1 }]);
  assert.deepEqual(said('Madiwala me my wife and my father'), [{ type: 'adult', count: 2 }, { type: 'ladies_free', count: 1 }]);
  assert.deepEqual(said('Madiwala me and my friend'), [{ type: 'adult', count: 2 }]);
});

test('OpenStreetMap places near the route lead to the nearest stop ahead', () => {
  const said = (route, text) => { const r = pick(routes[route], text); return [r.status, r.stopId, r.via]; };
  assert.deepEqual(said('KBS-3E', 'Jyoti Nivas college'), ['ok', 'hosur_road_junction', "Jyoti Nivas Women's College"]);
  assert.deepEqual(said('KBS-3E', 'Kauvery hospital ge eradu ticket').slice(0, 2), ['ok', 'konappana_agarhara']);
  assert.deepEqual(said('500-D', 'Bharath Electronics').slice(0, 2), ['ok', 'veeranapalya']);
  // The Kannada name from OpenStreetMap is heard too.
  assert.equal(pick(routes['KBS-3E'], 'ಜ್ಯೋತಿ ನಿವಾಸ ಕಾಲೇಜು').stopId, 'hosur_road_junction');
  // Its old name: Columbia Asia hospitals became Manipal.
  const renamed = pick(routes['500-D'], 'Columbia Asia hospital');
  assert.equal(renamed.via || renamed.place, 'Manipal Hospital');
});

test('OpenStreetMap places never crowd out a place the bus does not go, or a bare word', () => {
  assert.equal(pick(routes['500-D'], 'Banashankari').status, 'off_route');
  assert.equal(pick(routes['500-D'], 'Jayanagar').status, 'off_route');
  assert.equal(pick(routes['KBS-1K'], 'Central Silk Board').status, 'off_route');
  assert.equal(pick(routes['KBS-1K'], 'metro').status, 'no_match');
  assert.equal(pick(routes['500-D'], 'park').status, 'no_match');
  for (const data of Object.values(routes)) {
    const osm = data.landmarks.filter((m) => m.source === 'osm');
    assert.ok(osm.length > 300, `${data.route.id} has OpenStreetMap landmarks`);
    assert.ok(osm.every((m) => m.aliases.length && !/bengaluru urban/i.test(m.name)));
  }
});

test('a sentence is still understood quickly with every landmark loaded', () => {
  const start = performance.now();
  for (const text of ['PES University two tickets', 'Electronic City senior citizen', 'Madivala ticket kodi', 'Jyoti Nivas college']) pick(routes['KBS-3E'], text);
  assert.ok(performance.now() - start < 1500);
});

test('"mujhe 2 ticket chahiye, senior citizen wala": the type says which ticket, so both are senior', () => {
  const said = (text) => pick(routes['KBS-3E'], text, 29).passengers;
  assert.deepEqual(said('भैया, मुझे ना 2 ticket चाहिए, senior citizen वाला, कुल्लू gate के लिए।'), [{ type: 'senior', count: 2 }]);
  assert.deepEqual(said('mujhe do ticket chahiye senior wala Konappana Agrahara'), [{ type: 'senior', count: 2 }]);
  assert.deepEqual(said('nanage eradu senior ticket Konappana Agrahara'), [{ type: 'senior', count: 2 }]);
  assert.deepEqual(said('mujhe ek senior ticket Konappana Agrahara'), [{ type: 'senior', count: 1 }]);
  // Someone else named as "my ..." still splits the count.
  assert.deepEqual(said('mujhe 2 ticket chahiye, meri beti ke liye bhi, Konappana Agrahara'), [{ type: 'ladies_free', count: 1 }, { type: 'adult', count: 1 }]);
});
